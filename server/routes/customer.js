import express from 'express';
import multer from 'multer';
import { HttpError } from '../auth.js';
import { publicStore, locationFrom, rankMatches, stockStatus } from '../lib/stores.js';
import { searchMedicines } from '../lib/search.js';
import { extractMedicines } from '../lib/prescription.js';
import { readLines } from '../lib/ocr.js';
import { ACTIVE, code } from '../services.js';

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024, files: 1 } });
const isImage = (b) => (b[0] === 0xff && b[1] === 0xd8) || b.subarray(1, 4).toString() === 'PNG' || b.subarray(8, 12).toString() === 'WEBP';

const medicineOut = (m) => ({ id: m.id, name: m.name, genericName: m.generic_name, form: m.dosage_form, strength: m.strength, category: m.category, prescriptionType: m.prescription_type });
const itemOut = (v) => ({ medicineId: v.medicine_id, name: v.name, form: v.dosage_form, category: v.category, prescriptionType: v.prescription_type, price: Number(v.price), stock: v.stock, status: stockStatus(v.stock), updatedAt: v.updated_at });
const INVENTORY = 'SELECT v.*, m.name, m.dosage_form, m.category, m.prescription_type FROM inventory v JOIN medicines m ON m.id=v.medicine_id';

export function customerRoutes({ db, auth, services, now }) {
  const r = express.Router();
  const any = auth.requireRole();
  const user = auth.requireRole('user');
  const allMedicines = () => db.query('SELECT * FROM medicines ORDER BY name');

  r.get('/medicines', any, async (req, res) => {
    let list = await allMedicines();
    if (req.query.q) list = searchMedicines(list, req.query.q);
    res.json(list.map(medicineOut));
  });

  r.get('/stores', user, async (req, res) => {
    const from = locationFrom(req.query);
    const stores = await db.query('SELECT * FROM stores');
    const counts = await db.query('SELECT store_id, count(*) FILTER (WHERE stock>0)::int AS n FROM inventory GROUP BY store_id');
    res.json(stores.map((s) => ({ ...publicStore(s, from, now?.()), inStockCount: counts.find((c) => c.store_id === s.id)?.n || 0 }))
      .sort((a, b) => a.distanceKm - b.distanceKm));
  });

  r.get('/stores/:id', user, async (req, res) => {
    const [s] = await db.query('SELECT * FROM stores WHERE id=$1', [Number(req.params.id) || 0]);
    if (!s) throw new HttpError(404, 'Pharmacy not found.');
    const inv = await db.query(`${INVENTORY} WHERE v.store_id=$1 ORDER BY m.name`, [s.id]);
    res.json({ ...publicStore(s, locationFrom(req.query), now?.()), inventory: inv.map(itemOut) });
  });

  // Rank every pharmacy for a list of medicines
  r.post('/match', user, async (req, res) => {
    const ids = [...new Set((req.body.medicineIds || []).map(Number).filter(Number.isInteger))].slice(0, 20);
    if (!ids.length) return res.json([]);
    const meds = await db.query('SELECT * FROM medicines WHERE id = ANY($1::int[])', [ids]);
    if (req.body.log) for (const m of meds) await db.query('INSERT INTO search_log (medicine_id) VALUES ($1)', [m.id]);
    const from = locationFrom(req.body);
    const stores = await db.query('SELECT * FROM stores');
    const inv = await db.query(`${INVENTORY} WHERE v.medicine_id = ANY($1::int[])`, [ids]);
    res.json(rankMatches(stores.map((s) => {
      const items = ids.filter((id) => meds.some((m) => m.id === id)).map((id) => {
        const v = inv.find((x) => x.store_id === s.id && x.medicine_id === id);
        const m = meds.find((x) => x.id === id);
        return v ? itemOut(v) : { medicineId: id, name: m.name, status: 'none', stock: 0, price: null, prescriptionType: m.prescription_type };
      });
      return { ...publicStore(s, from, now?.()), items, available: items.filter((i) => i.stock > 0).length, requested: items.length };
    })));
  });

  r.post('/prescription', user, upload.single('image'), async (req, res) => {
    if (!req.file) throw new HttpError(400, 'Choose a photo of the prescription.');
    if (!isImage(req.file.buffer)) throw new HttpError(400, 'Only JPG, PNG or WEBP images can be read.');
    let lines;
    try { lines = await readLines(req.file.buffer); }
    catch (e) { console.error('[OCR ERROR]', e.message); throw new HttpError(422, 'The image could not be read. Try a clearer photo.'); }
    res.json({ text: lines.map((l) => l.text.trim()).filter(Boolean).join('\n'), detected: extractMedicines(lines, await allMedicines()) });
  });

  r.get('/saved', user, async (req, res) => {
    const rows = await db.query('SELECT m.* FROM saved_medicines s JOIN medicines m ON m.id=s.medicine_id WHERE s.user_id=$1 ORDER BY m.name', [req.user.id]);
    res.json(rows.map(medicineOut));
  });
  r.put('/saved/:id', user, async (req, res) => {
    const [m] = await db.query('SELECT id FROM medicines WHERE id=$1', [Number(req.params.id) || 0]);
    if (!m) throw new HttpError(404, 'Medicine not found.');
    await db.query('INSERT INTO saved_medicines VALUES ($1,$2) ON CONFLICT DO NOTHING', [req.user.id, m.id]);
    res.json({ ok: true });
  });
  r.delete('/saved/:id', user, async (req, res) => {
    await db.query('DELETE FROM saved_medicines WHERE user_id=$1 AND medicine_id=$2', [req.user.id, Number(req.params.id) || 0]);
    res.json({ ok: true });
  });

  // "Notify me when back in stock"
  r.post('/alerts', user, async (req, res) => {
    const [v] = await db.query('SELECT stock FROM inventory WHERE store_id=$1 AND medicine_id=$2', [Number(req.body.storeId) || 0, Number(req.body.medicineId) || 0]);
    if (!v) throw new HttpError(404, 'This pharmacy does not sell that medicine.');
    await db.query('INSERT INTO stock_alerts VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [req.user.id, +req.body.medicineId, +req.body.storeId]);
    res.json({ ok: true });
  });

  r.get('/reservations', user, async (req, res) => {
    await services.expireOld();
    res.json(await services.list('r.user_id=$1', [req.user.id]));
  });
  r.post('/reservations', user, async (req, res) => res.status(201).json(await services.reserve(req.user, req.body.storeId, req.body.items)));
  r.post('/reservations/:id/cancel', user, async (req, res) => {
    const row = await services.move(Number(req.params.id) || 0, ACTIVE, 'Cancelled', { user_id: req.user.id });
    await services.notifyStore(row.store_id, 'Reservation cancelled', `${code(row.id)} was cancelled by the customer.`);
    res.json({ ok: true });
  });

  r.get('/notifications', any, async (req, res) => {
    await services.expireOld();
    const rows = await db.query('SELECT * FROM notifications WHERE user_id=$1 ORDER BY id DESC LIMIT 50', [req.user.id]);
    res.json(rows.map((n) => ({ id: n.id, title: n.title, body: n.body, read: n.is_read, createdAt: n.created_at })));
  });
  r.post('/notifications/read', any, async (req, res) => {
    await db.query('UPDATE notifications SET is_read=TRUE WHERE user_id=$1', [req.user.id]);
    res.json({ ok: true });
  });

  return r;
}
