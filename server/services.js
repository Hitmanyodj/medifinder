// Reservation rules and notifications, shared by the customer and pharmacy routes.
import { HttpError } from './auth.js';
import { isOpen } from './lib/stores.js';

export const ACTIVE = ['Pending', 'Confirmed', 'Ready'];
export const code = (id) => `#MF${String(id).padStart(5, '0')}`;

export function makeServices(db, io, { holdMinutes, now }) {
  async function notify(userId, title, body) {
    const [u] = await db.query('SELECT notifications_on FROM users WHERE id=$1', [userId]);
    if (!u?.notifications_on) return;
    await db.query('INSERT INTO notifications (user_id,title,body) VALUES ($1,$2,$3)', [userId, title, body]);
    io.to(`user:${userId}`).emit('notification', { title, body });
  }
  async function notifyStore(storeId, title, body) {
    for (const u of await db.query('SELECT id FROM users WHERE store_id=$1', [storeId])) await notify(u.id, title, body);
  }
  function changed(reservation) {
    io.to(`user:${reservation.user_id}`).to(`store:${reservation.store_id}`).emit('reservations');
    io.emit('inventory', { storeId: reservation.store_id });
  }

  async function list(where, params) {
    const rows = await db.query(
      `SELECT r.*, s.name AS store_name, u.name AS customer_name, u.phone AS customer_phone
       FROM reservations r JOIN stores s ON s.id=r.store_id JOIN users u ON u.id=r.user_id
       WHERE ${where} ORDER BY r.id DESC`, params);
    if (!rows.length) return [];
    const items = await db.query(
      `SELECT i.*, m.name, m.prescription_type FROM reservation_items i JOIN medicines m ON m.id=i.medicine_id
       WHERE i.reservation_id = ANY($1::int[]) ORDER BY m.name`, [rows.map((r) => r.id)]);
    return rows.map((r) => {
      const mine = items.filter((i) => i.reservation_id === r.id)
        .map((i) => ({ medicineId: i.medicine_id, name: i.name, quantity: i.quantity, price: Number(i.price), prescriptionType: i.prescription_type }));
      return {
        id: r.id, code: code(r.id), status: r.status, storeId: r.store_id, storeName: r.store_name,
        customerName: r.customer_name, customerPhone: r.customer_phone,
        createdAt: r.created_at, expiresAt: r.expires_at, items: mine,
        total: Math.round(mine.reduce((s, i) => s + i.price * i.quantity, 0) * 100) / 100,
      };
    });
  }

  async function releaseStock(t, id, storeId) {
    await t.query(
      `UPDATE inventory v SET stock = v.stock + i.quantity, updated_at = now() FROM reservation_items i
       WHERE i.reservation_id=$1 AND v.store_id=$2 AND v.medicine_id=i.medicine_id`, [id, storeId]);
  }

  // Moves a reservation to `to` only if it is currently in one of `from`.
  async function move(id, from, to, extraWhere = {}) {
    const row = await db.tx(async (t) => {
      const [r] = await t.query('SELECT * FROM reservations WHERE id=$1 FOR UPDATE', [id]);
      if (!r || Object.entries(extraWhere).some(([k, v]) => r[k] !== v)) throw new HttpError(404, 'Reservation not found.');
      if (!from.includes(r.status)) throw new HttpError(409, `This reservation is already ${r.status.toLowerCase()}.`);
      if (new Date(r.expires_at) <= new Date() && to !== 'Expired') throw new HttpError(409, 'This reservation has expired.');
      // Ready for pickup restarts the hold timer
      if (to === 'Ready') await t.query('UPDATE reservations SET status=$2, expires_at=$3 WHERE id=$1', [id, to, new Date(Date.now() + holdMinutes * 60000)]);
      else await t.query('UPDATE reservations SET status=$2 WHERE id=$1', [id, to]);
      if (['Rejected', 'Cancelled', 'Expired'].includes(to)) await releaseStock(t, id, r.store_id);
      return { ...r, status: to };
    });
    changed(row);
    return row;
  }

  async function expireOld() {
    const old = await db.query('SELECT id,user_id,store_id FROM reservations WHERE status = ANY($1) AND expires_at <= $2', [ACTIVE, new Date()]);
    for (const r of old) {
      try { await move(r.id, ACTIVE, 'Expired'); }
      catch (e) { if (e.status === 409) continue; throw e; }
      await notify(r.user_id, 'Reservation expired', `${code(r.id)} was not collected in time. The stock has been released.`);
      await notifyStore(r.store_id, 'Reservation expired', `${code(r.id)} expired and its stock was returned.`);
    }
  }

  async function reserve(user, storeId, items) {
    if (!Array.isArray(items) || !items.length || items.length > 20) throw new HttpError(400, 'Choose between 1 and 20 medicines.');
    const wanted = new Map();
    for (const it of items) {
      const id = Number(it?.medicineId), q = Number(it?.quantity ?? 1);
      if (!Number.isInteger(id) || !Number.isInteger(q) || q < 1 || q > 10 || wanted.has(id)) throw new HttpError(400, 'Each medicine needs a quantity from 1 to 10, listed once.');
      wanted.set(id, q);
    }
    await expireOld();
    const id = await db.tx(async (t) => {
      const [store] = await t.query('SELECT * FROM stores WHERE id=$1', [Number(storeId) || 0]);
      if (!store) throw new HttpError(404, 'Pharmacy not found.');
      if (!isOpen(store, now?.())) throw new HttpError(409, `${store.name} is closed right now. Choose an open pharmacy.`);
      const [r] = await t.query('INSERT INTO reservations (user_id,store_id,status,expires_at) VALUES ($1,$2,$3,$4) RETURNING id',
        [user.id, store.id, store.auto_accept ? 'Confirmed' : 'Pending', new Date(Date.now() + holdMinutes * 60000)]);
      for (const [medicineId, qty] of [...wanted].sort((a, b) => a[0] - b[0])) {
        const [row] = await t.query(
          `SELECT v.stock, v.price, m.name FROM inventory v JOIN medicines m ON m.id=v.medicine_id
           WHERE v.store_id=$1 AND v.medicine_id=$2 FOR UPDATE OF v`, [store.id, medicineId]);
        if (!row) throw new HttpError(409, 'One of these medicines is not sold at this pharmacy.');
        if (row.stock < qty) throw new HttpError(409, row.stock === 0 ? `${row.name} is out of stock.` : `Only ${row.stock} of ${row.name} left.`);
        await t.query('UPDATE inventory SET stock=stock-$3, updated_at=now() WHERE store_id=$1 AND medicine_id=$2', [store.id, medicineId, qty]);
        await t.query('INSERT INTO reservation_items (reservation_id,medicine_id,quantity,price) VALUES ($1,$2,$3,$4)', [r.id, medicineId, qty, row.price]);
      }
      return r.id;
    });
    const [full] = await list('r.id=$1', [id]);
    changed({ user_id: user.id, store_id: full.storeId });
    await notifyStore(full.storeId, 'New reservation', `${full.code} from ${full.customerName}: ${full.items.map((i) => i.name).join(', ')}`);
    return full;
  }

  return { notify, notifyStore, list, move, expireOld, reserve };
}
