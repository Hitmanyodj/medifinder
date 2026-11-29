import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';

export function loadSecret(dir) {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  if (!dir) return crypto.randomBytes(32).toString('hex');
  const file = path.join(dir, 'jwt-secret');
  fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(file)) fs.writeFileSync(file, crypto.randomBytes(32).toString('hex'), { mode: 0o600 });
  return fs.readFileSync(file, 'utf8');
}

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export function makeAuth(db, secret) {
  const sign = (user) => jwt.sign({ id: user.id }, secret, { expiresIn: '7d' });
  const userFromToken = async (token) => {
    try {
      const { id } = jwt.verify(token, secret);
      const [u] = await db.query('SELECT id,name,login,phone,role,store_id,notifications_on FROM users WHERE id=$1', [id]);
      return u || null;
    } catch { return null; }
  };
  const requireRole = (role) => async (req, res, next) => {
    const user = await userFromToken((req.headers.authorization || '').replace(/^Bearer /, ''));
    if (!user) throw new HttpError(401, 'Please log in again.');
    if (role && user.role !== role) throw new HttpError(403, role === 'pharmacy' ? 'This area is for pharmacy accounts only.' : 'This area is for customer accounts only.');
    req.user = user;
    next();
  };
  return { sign, userFromToken, requireRole };
}

export const publicUser = (u) => ({ id: u.id, name: u.name, login: u.login, phone: u.phone, role: u.role, storeId: u.store_id, notificationsOn: u.notifications_on });
