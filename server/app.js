import fs from 'node:fs';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import express from 'express';
import bcrypt from 'bcryptjs';
import { Server } from 'socket.io';
import { openDb } from './db.js';
import { setup } from './seed.js';
import { makeAuth, loadSecret, publicUser, HttpError } from './auth.js';
import { makeServices } from './services.js';
import { customerRoutes } from './routes/customer.js';
import { pharmacyRoutes } from './routes/pharmacy.js';
import { stopOcr } from './lib/ocr.js';

// `now` (minutes after midnight, India) can be fixed by tests.
export async function createServer({ dataDir, secretDir, holdMinutes = 30, now } = {}) {
  const db = await openDb({ dataDir });
  await setup(db);

  const app = express();
  const server = http.createServer(app);
  const io = new Server(server);
  const auth = makeAuth(db, loadSecret(secretDir));
  const services = makeServices(db, io, { holdMinutes, now });

  io.use(async (socket, next) => {
    const user = await auth.userFromToken(socket.handshake.auth?.token);
    if (!user) return next(new Error('unauthorised'));
    socket.join(`user:${user.id}`);
    if (user.role === 'pharmacy') socket.join(`store:${user.store_id}`);
    next();
  });

  app.disable('x-powered-by');
  app.use(express.json({ limit: '50kb' }));
  app.use((req, res, next) => { req.body ??= {}; res.set('X-Content-Type-Options', 'nosniff'); next(); });

  // slow down password guessing
  const attempts = new Map();
  const limit = (req) => {
    const key = `${req.ip}:${String(req.body.login).toLowerCase()}`;
    const a = attempts.get(key);
    if (a && a.count >= 8 && Date.now() - a.first < 5 * 60000) throw new HttpError(429, 'Too many attempts. Try again in a few minutes.');
    return {
      fail: () => attempts.set(key, a && Date.now() - a.first < 5 * 60000 ? { ...a, count: a.count + 1 } : { count: 1, first: Date.now() }),
      ok: () => attempts.delete(key),
    };
  };

  app.post('/api/auth/login', async (req, res) => {
    const login = String(req.body.login || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    const guard = limit(req);
    const [u] = await db.query('SELECT * FROM users WHERE login=$1', [login]);
    if (!u || u.role !== req.body.role || !bcrypt.compareSync(password, u.password_hash)) {
      guard.fail();
      throw new HttpError(401, 'Wrong login or password.');
    }
    guard.ok();
    res.json({ token: auth.sign(u), user: publicUser(u) });
  });

  app.post('/api/auth/register', async (req, res) => {
    const name = String(req.body.name || '').trim(), login = String(req.body.login || '').trim().toLowerCase();
    const password = String(req.body.password || ''), phone = String(req.body.phone || '').trim();
    if (!name || name.length > 60) throw new HttpError(400, 'Enter your name.');
    if (!/^[^\s@]+@[^\s@]+$/.test(login) || login.length > 120) throw new HttpError(400, 'Enter a valid email address or user ID.');
    if (password.length < 6 || password.length > 72) throw new HttpError(400, 'Password must be 6 to 72 characters.');
    const [u] = await db.query(
      "INSERT INTO users (name,login,phone,password_hash,role) VALUES ($1,$2,$3,$4,'user') ON CONFLICT (login) DO NOTHING RETURNING *",
      [name, login, phone.slice(0, 20) || null, bcrypt.hashSync(password, 10)]);
    if (!u) throw new HttpError(409, 'An account with this email already exists.');
    res.status(201).json({ token: auth.sign(u), user: publicUser(u) });
  });

  app.get('/api/me', auth.requireRole(), (req, res) => res.json(publicUser(req.user)));
  app.patch('/api/me', auth.requireRole(), async (req, res) => {
    const { name, phone, notificationsOn } = req.body;
    if (name !== undefined && (!String(name).trim() || String(name).length > 60)) throw new HttpError(400, 'Enter your name.');
    const [u] = await db.query('UPDATE users SET name=COALESCE($2,name), phone=COALESCE($3,phone), notifications_on=COALESCE($4,notifications_on) WHERE id=$1 RETURNING *',
      [req.user.id, name === undefined ? null : String(name).trim(), phone === undefined ? null : String(phone).slice(0, 20), typeof notificationsOn === 'boolean' ? notificationsOn : null]);
    res.json(publicUser(u));
  });

  app.use('/api/pharmacy', pharmacyRoutes({ db, io, auth, services }));
  app.use('/api', customerRoutes({ db, auth, services, now }));
  app.use('/api', () => { throw new HttpError(404, 'Not found.'); });

  const dist = fileURLToPath(new URL('../client/dist', import.meta.url));
  if (fs.existsSync(dist)) app.use(express.static(dist));

  app.use((err, req, res, next) => {
    const status = err.status || err.statusCode || (err.code === 'LIMIT_FILE_SIZE' ? 413 : 500);
    if (status === 500) console.error(err);
    res.status(status).json({ error: status === 500 ? 'Something went wrong on the server.' : status === 413 ? 'That file is too large (8 MB maximum).' : err.message });
  });

  const sweep = setInterval(() => services.expireOld().catch(console.error), 10000);
  sweep.unref();

  return {
    server, db, services,
    async close() { clearInterval(sweep); await new Promise((done) => io.close(done)); await stopOcr(); await db.close(); },
  };
}
