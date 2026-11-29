import express from 'express';
import { HttpError } from '../auth.js';
import { stockStatus } from '../lib/stores.js';
import { ACTIVE, code } from '../services.js';

const whole = (v) => Number.isInteger(v) && v >= 0 && v <= 100000;
const money = (v) => typeof v === 'number' && v >= 0 && v <= 1000000;

export function pharmacyRoutes({ db, io, auth, services }) {
  const r = express.Router();
  r.use(auth.requireRole('pharmacy'));

  const inventory = async (storeId) => (await db.query(
    `SELECT v.*, m.name, m.dosage_form, m.category FROM inventory v JOIN medicines m ON m.id=v.medicine_id
     WHERE v.store_id=$1 ORDER BY m.name`, [storeId]))
    .map((v) => ({ medicineId: v.medicine_id, name: v.name, form: v.dosage_form, category: v.category, price: Number(v.price), stock: v.stock, status: stockStatus(v.stock), updatedAt: v.updated_at }));

  async function restocked(storeId, medicineId) {
    const alerts = await db.query(
      `DELETE FROM stock_alerts a USING medicines m, stores s WHERE a.store_id=$1 AND a.medicine_id=$2 AND m.id=a.medicine_id AND s.id=a.store_id
       RETURNING a.user_id, m.name AS medicine, s.name AS store`, [storeId, medicineId]);
    for (const a of alerts) await services.notify(a.user_id, 'Back in stock', `${a.medicine} is now available at ${a.store}.`);
  }

  r.get('/inventory', async (req, res) => res.json(await inventory(req.user.store_id)));

  // Add a catalogue medicine, or create a new one, with price and stock
  r.post('/inventory', async (req, res) => {
    const { price, stock, medicine } = req.body;
    let { medicineId } = req.body;
    if (!money(price) || !whole(stock)) throw new HttpError(400, 'Enter a valid price and a whole-number stock.');
    await db.tx(async (t) => {
      if (!medicineId) {
        const name = String(medicine?.name || '').trim(), generic = String(medicine?.genericName || '').trim(), form = String(medicine?.form || '').trim();
        if (!name || !generic || !form || name.length > 100) throw new HttpError(400, 'Name, generic name and form are required.');
        const [dupe] = await t.query('SELECT id FROM medicines WHERE lower(name)=lower($1)', [name]);
        if (dupe) throw new HttpError(409, 'That medicine is already in the catalogue. Pick it from the list.');
        const [m] = await t.query('INSERT INTO medicines (name,generic_name,dosage_form,strength,category,prescription_type) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id',
          [name, generic, form, String(medicine.strength || '').trim() || null, String(medicine.category || '').trim() || 'Other', medicine.prescriptionType === 'OTC' ? 'OTC' : 'Prescription']);
        medicineId = m.id;
      }
      const [m] = await t.query('SELECT id FROM medicines WHERE id=$1', [Number(medicineId) || 0]);
      if (!m) throw new HttpError(404, 'Medicine not found.');
      const added = await t.query('INSERT INTO inventory (store_id,medicine_id,price,stock) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING medicine_id', [req.user.store_id, m.id, price, stock]);
      if (!added.length) throw new HttpError(409, 'This medicine is already in your inventory.');
    });
    if (stock > 0) await restocked(req.user.store_id, medicineId);
    io.emit('inventory', { storeId: req.user.store_id });
    res.status(201).json({ ok: true });
  });

  r.patch('/inventory/:id', async (req, res) => {
    const { price, stock } = req.body;
    const id = Number(req.params.id) || 0;
    if ((price !== undefined && !money(price)) || (stock !== undefined && !whole(stock))) throw new HttpError(400, 'Enter a valid price and a whole-number stock.');
    const [before] = await db.query('SELECT stock FROM inventory WHERE store_id=$1 AND medicine_id=$2', [req.user.store_id, id]);
    if (!before) throw new HttpError(404, 'Not in your inventory.');
    await db.query('UPDATE inventory SET price=COALESCE($3,price), stock=COALESCE($4,stock), updated_at=now() WHERE store_id=$1 AND medicine_id=$2',
      [req.user.store_id, id, price ?? null, stock ?? null]);
    if (before.stock === 0 && stock > 0) await restocked(req.user.store_id, id);
    io.emit('inventory', { storeId: req.user.store_id });
    res.json({ ok: true });
  });

  r.delete('/inventory/:id', async (req, res) => {
    const id = Number(req.params.id) || 0;
    const [held] = await db.query(
      `SELECT 1 FROM reservations r JOIN reservation_items i ON i.reservation_id=r.id
       WHERE r.store_id=$1 AND i.medicine_id=$2 AND r.status = ANY($3) LIMIT 1`, [req.user.store_id, id, ACTIVE]);
    if (held) throw new HttpError(409, 'This medicine is part of an active reservation.');
    await db.query('DELETE FROM inventory WHERE store_id=$1 AND medicine_id=$2', [req.user.store_id, id]);
    io.emit('inventory', { storeId: req.user.store_id });
    res.json({ ok: true });
  });

  r.get('/reservations', async (req, res) => {
    await services.expireOld();
    res.json(await services.list('r.store_id=$1', [req.user.store_id]));
  });

  const ACTIONS = {
    confirm: { from: ['Pending'], to: 'Confirmed', text: 'was confirmed by the pharmacy.' },
    ready: { from: ['Confirmed'], to: 'Ready', text: 'is ready for pickup.' },
    complete: { from: ['Ready'], to: 'Completed', text: 'was marked as picked up.' },
    reject: { from: ['Pending'], to: 'Rejected', text: 'was rejected by the pharmacy.' },
  };
  r.post('/reservations/:id/:action', async (req, res) => {
    const a = Object.hasOwn(ACTIONS, req.params.action) ? ACTIONS[req.params.action] : null;
    if (!a) throw new HttpError(404, 'Unknown action.');
    const row = await services.move(Number(req.params.id) || 0, a.from, a.to, { store_id: req.user.store_id });
    await services.notify(row.user_id, `Reservation ${a.to.toLowerCase()}`, `${code(row.id)} ${a.text}`);
    res.json({ ok: true });
  });

  r.get('/summary', async (req, res) => {
    await services.expireOld();
    const id = req.user.store_id;
    const inv = await inventory(id);
    const searched = await db.query(
      `SELECT m.name, count(*)::int AS value FROM search_log l JOIN medicines m ON m.id=l.medicine_id
       GROUP BY m.name ORDER BY value DESC, m.name LIMIT 5`);
    const reserved = await db.query(
      `SELECT m.name, sum(i.quantity)::int AS value FROM reservation_items i JOIN reservations r ON r.id=i.reservation_id
       JOIN medicines m ON m.id=i.medicine_id WHERE r.store_id=$1 AND r.status NOT IN ('Rejected','Cancelled','Expired')
       GROUP BY m.name ORDER BY value DESC, m.name LIMIT 5`, [id]);
    const [active] = await db.query('SELECT count(*)::int AS n FROM reservations WHERE store_id=$1 AND status = ANY($2)', [id, ACTIVE]);
    res.json({
      medicines: inv.length, activeReservations: active.n,
      low: inv.filter((i) => i.status === 'low'), out: inv.filter((i) => i.status === 'out'),
      stockValue: Math.round(inv.reduce((s, i) => s + i.price * i.stock, 0)), searched, reserved,
    });
  });

  r.get('/profile', async (req, res) => {
    const [s] = await db.query('SELECT * FROM stores WHERE id=$1', [req.user.store_id]);
    res.json({ name: s.name, area: s.area, city: s.city, pincode: s.pincode, phone: s.phone, opens: s.opens, closes: s.closes, autoAccept: s.auto_accept });
  });
  r.patch('/profile', async (req, res) => {
    const { phone, opens, closes, autoAccept } = req.body;
    const time = (v) => v === undefined || (Number.isInteger(v) && v >= 0 && v <= 1440);
    if (!time(opens) || !time(closes)) throw new HttpError(400, 'Enter valid opening hours.');
    if (phone !== undefined && !/^[+\d][\d\s-]{6,19}$/.test(phone)) throw new HttpError(400, 'Enter a valid phone number.');
    await db.query('UPDATE stores SET phone=COALESCE($2,phone), opens=COALESCE($3,opens), closes=COALESCE($4,closes), auto_accept=COALESCE($5,auto_accept) WHERE id=$1',
      [req.user.store_id, phone ?? null, opens ?? null, closes ?? null, typeof autoAccept === 'boolean' ? autoAccept : null]);
    io.emit('inventory', { storeId: req.user.store_id });
    res.json({ ok: true });
  });

  return r;
}
