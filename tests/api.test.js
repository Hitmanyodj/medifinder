import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createServer } from '../server/app.js';
import { searchMedicines } from '../server/lib/search.js';
import { extractMedicines } from '../server/lib/prescription.js';
import { isOpen } from '../server/lib/stores.js';

let app, base, user, shop, meds, clock = 720; // fixed at 12:00 India time

async function call(path, { token, method = 'GET', body, form } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body) headers['Content-Type'] = 'application/json';
  const res = await fetch(base + path, { method, headers, body: form || (body && JSON.stringify(body)) });
  return { status: res.status, data: await res.json() };
}
const login = async (name, password, role) => (await call('/api/auth/login', { method: 'POST', body: { login: name, password, role } })).data.token;
const stock = async (store, med) => (await call(`/api/stores/${store}`, { token: user })).data.inventory.find((i) => i.medicineId === med)?.stock;
const reserve = (storeId, items, token = user) => call('/api/reservations', { token, method: 'POST', body: { storeId, items } });
const id = (name) => meds.find((m) => m.name === name).id;

before(async () => {
  app = await createServer({ now: () => clock });
  await new Promise((r) => app.server.listen(0, r));
  base = `http://localhost:${app.server.address().port}`;
  user = await login('user@medifinder.demo', '123456', 'user');
  shop = await login('pharmacy1', 'pharmacy123', 'pharmacy');
  meds = (await call('/api/medicines', { token: user })).data;
});
after(() => app.close());

test('CSV data is loaded', async () => {
  assert.equal(meds.length, 62);
  assert.equal((await call('/api/stores', { token: user })).data.length, 6);
  const [{ n }] = await app.db.query('SELECT count(*)::int AS n FROM inventory');
  assert.equal(n, 249);
});

test('wrong passwords and wrong portals are refused', async () => {
  for (const body of [
    { login: 'abc', password: 'wrong', role: 'user' },
    { login: 'user@medifinder.demo', password: 'wrong', role: 'user' },
    { login: 'user@medifinder.demo', password: '123456', role: 'pharmacy' },
  ]) assert.equal((await call('/api/auth/login', { method: 'POST', body })).status, 401);
});

test('registration validates and starts with no reservations', async () => {
  const body = { name: 'New Person', login: 'new@x.in', password: 'secret1' };
  const made = await call('/api/auth/register', { method: 'POST', body });
  assert.equal(made.status, 201);
  assert.deepEqual((await call('/api/reservations', { token: made.data.token })).data, []);
  assert.equal((await call('/api/auth/register', { method: 'POST', body })).status, 409);
  assert.equal((await call('/api/auth/register', { method: 'POST', body: { ...body, login: 'bad' } })).status, 400);
});

test('roles cannot use each other’s areas', async () => {
  assert.equal((await call('/api/reservations', { token: shop })).status, 403);
  assert.equal((await call('/api/stores', { token: shop })).status, 403);
  assert.equal((await call('/api/pharmacy/inventory', { token: user })).status, 403);
  assert.equal((await call('/api/pharmacy/inventory')).status, 401);
});

test('search never swaps medicines or strengths', () => {
  const list = meds.map((m) => ({ ...m, generic_name: m.genericName }));
  const names = (q) => searchMedicines(list, q).map((m) => m.name);
  assert.deepEqual(names('Vitamin C'), ['Vitamin C 500 mg']);
  assert.deepEqual(names('Cough Drops'), []);
  assert.deepEqual(names('Paracetamol 650mg'), []);
  assert.deepEqual(names('Paracetamol 500mg'), ['Paracetamol 500 mg']);
  assert.deepEqual(names('a'), []);
  assert.ok(!names('Amlodipine 50').length);
  assert.ok(names('amox').includes('Amoxicillin 500 mg'));
});

test('prescription parsing flags unsafe readings', () => {
  const list = meds.map((m) => ({ id: m.id, name: m.name, generic_name: m.genericName, dosage_form: m.form, strength: m.strength, prescription_type: m.prescriptionType }));
  const one = (text) => extractMedicines([{ text, confidence: 95 }], list)[0];
  assert.equal(one('Paracetamol 500 mg').selected, id('Paracetamol 500 mg'));
  assert.equal(one('Paracetamol 650 mg').selected, null);
  assert.equal(one('Paracetamol 650 mg').candidates[0].strength, 'different');
  assert.equal(one('Amoxicillin + Clavulanic acid 500 mg').selected, null);
  assert.equal(one('Metformin SR 500 mg').selected, null);
  assert.equal(one('Cetirizine').selected, null);
  assert.equal(one('Dr. Kumar, General Physician'), undefined);
});

test('opening hours', () => {
  const s = { opens: 480, closes: 1320 };
  assert.equal(isOpen(s, 479), false);
  assert.equal(isOpen(s, 480), true);
  assert.equal(isOpen(s, 1320), false);
  assert.equal(isOpen({ opens: 1200, closes: 360 }, 100), true);
});

test('match counts equal real stock and ranking is ordered', async () => {
  const ids = [id('Paracetamol 500 mg'), id('Cetirizine 10 mg'), id('Pantoprazole 40 mg')];
  const { data } = await call('/api/match', { token: user, method: 'POST', body: { medicineIds: ids, lat: 12.97, lng: 77.59 } });
  assert.equal(data.length, 6);
  for (const s of data) {
    const rows = await app.db.query('SELECT 1 FROM inventory WHERE store_id=$1 AND medicine_id = ANY($2::int[]) AND stock>0', [s.id, ids]);
    assert.equal(s.available, rows.length);
  }
  for (let i = 1; i < data.length; i++) assert.ok(data[i - 1].available >= data[i].available);
});

test('closed pharmacy, no stock and bad quantities are rejected without side effects', async () => {
  clock = 120; // 02:00: store 2 is closed
  assert.match((await reserve(2, [{ medicineId: 1 }])).data.error, /closed/);
  clock = 720;
  const before1 = await stock(1, 2);
  const out = await reserve(1, [{ medicineId: 2 }, { medicineId: 10 }]); // 10 is out of stock at store 1
  assert.equal(out.status, 409);
  assert.equal(await stock(1, 2), before1, 'all or nothing');
  for (const quantity of [0, -1, 1.5, 11]) assert.equal((await reserve(1, [{ medicineId: 9, quantity }])).status, 400);
  assert.equal((await reserve(1, [{ medicineId: 9 }, { medicineId: 9 }])).status, 400);
});

test('the last unit cannot be reserved twice', async () => {
  assert.equal(await stock(1, 2), 1);
  const results = await Promise.all([reserve(1, [{ medicineId: 2 }]), reserve(1, [{ medicineId: 2 }])]);
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
  assert.equal(await stock(1, 2), 0);
  const ok = results.find((r) => r.status === 201).data;
  assert.equal((await call(`/api/reservations/${ok.id}/cancel`, { token: user, method: 'POST' })).status, 200);
  assert.equal(await stock(1, 2), 1);
  assert.equal((await call(`/api/reservations/${ok.id}/cancel`, { token: user, method: 'POST' })).status, 409);
  assert.equal(await stock(1, 2), 1, 'stock is returned only once');
});

test('reservations are kept separately and follow the pharmacy flow', async () => {
  const start = await stock(1, 9);
  const a = (await reserve(1, [{ medicineId: 9, quantity: 2 }])).data;
  const b = (await reserve(1, [{ medicineId: 14 }])).data;
  const mine = (await call('/api/reservations', { token: user })).data.map((r) => r.id);
  assert.ok(mine.includes(a.id) && mine.includes(b.id));
  assert.equal(await stock(1, 9), start - 2);

  const act = (rid, action, token = shop) => call(`/api/pharmacy/reservations/${rid}/${action}`, { token, method: 'POST' });
  const other = await login('pharmacy2', 'pharmacy123', 'pharmacy');
  assert.equal((await act(a.id, 'confirm', other)).status, 404, 'another pharmacy cannot touch it');
  assert.equal((await act(a.id, 'ready')).status, 409, 'cannot skip confirm');
  for (const step of ['confirm', 'ready', 'complete']) assert.equal((await act(a.id, step)).status, 200);
  assert.equal(await stock(1, 9), start - 2);
  const before14 = await stock(1, 14);
  assert.equal((await act(b.id, 'reject')).status, 200);
  assert.equal(await stock(1, 14), before14 + 1);
  assert.equal((await act(b.id, 'constructor')).status, 404);

  const notes = (await call('/api/notifications', { token: user })).data.map((n) => n.title);
  assert.ok(['Reservation confirmed', 'Reservation ready', 'Reservation rejected'].every((t) => notes.includes(t)));
});

test('expired holds return stock', async () => {
  const start = await stock(1, 9);
  const r = (await reserve(1, [{ medicineId: 9 }])).data;
  await app.db.query("UPDATE reservations SET expires_at = now() - interval '1 minute' WHERE id=$1", [r.id]);
  await app.services.expireOld();
  await app.services.expireOld();
  assert.equal(await stock(1, 9), start);
  assert.equal((await call('/api/reservations', { token: user })).data.find((x) => x.id === r.id).status, 'Expired');
});

test('inventory changes persist, alert waiting users and validate input', async () => {
  const patch = (med, body) => call(`/api/pharmacy/inventory/${med}`, { token: shop, method: 'PATCH', body });
  await call('/api/alerts', { token: user, method: 'POST', body: { storeId: 1, medicineId: 10 } });
  assert.equal((await patch(10, { stock: -1 })).status, 400);
  assert.equal((await patch(10, { stock: 30, price: 33 })).status, 200);
  assert.equal(await stock(1, 10), 30);
  assert.ok((await call('/api/notifications', { token: user })).data.some((n) => n.title === 'Back in stock'));

  const add = (body) => call('/api/pharmacy/inventory', { token: shop, method: 'POST', body });
  const made = { price: 50, stock: 7, medicine: { name: 'Test Tablet 5 mg', genericName: 'Testium', form: 'Tablet', strength: '5 mg' } };
  assert.equal((await add(made)).status, 201);
  assert.equal((await add(made)).status, 409);
  assert.equal((await add({ medicineId: 10, price: 1, stock: 1 })).status, 409);

  const r = (await reserve(1, [{ medicineId: 10 }])).data;
  assert.equal((await call('/api/pharmacy/inventory/10', { token: shop, method: 'DELETE' })).status, 409);
  await call(`/api/reservations/${r.id}/cancel`, { token: user, method: 'POST' });
  assert.equal((await call('/api/pharmacy/inventory/10', { token: shop, method: 'DELETE' })).status, 200);
});

test('analytics come from real records', async () => {
  await call('/api/match', { token: user, method: 'POST', body: { medicineIds: [1], log: true } });
  const { data } = await call('/api/pharmacy/summary', { token: shop });
  assert.ok(data.searched.some((s) => s.name === 'Paracetamol 500 mg'));
  assert.ok(data.reserved.some((s) => s.name === 'Antacid Chewable'));
});

test('OCR reads a printed prescription', async () => {
  const form = new FormData();
  form.append('image', new Blob([fs.readFileSync(new URL('./fixtures/rx.png', import.meta.url))], { type: 'image/png' }), 'rx.png');
  const { status, data } = await call('/api/prescription', { token: user, method: 'POST', form });
  assert.equal(status, 200);
  const picked = data.detected.map((d) => d.selected).filter(Boolean);
  for (const name of ['Paracetamol 500 mg', 'Cetirizine 10 mg', 'Amoxicillin 500 mg']) assert.ok(picked.includes(id(name)), name);
  assert.ok(data.detected.some((d) => d.line.includes('650') && d.selected === null));

  const bad = new FormData();
  bad.append('image', new Blob(['not an image']), 'x.png');
  assert.equal((await call('/api/prescription', { token: user, method: 'POST', form: bad })).status, 400);
});

test('live updates reach the customer', async () => {
  const { io } = await import('socket.io-client');
  const socket = io(base, { auth: { token: user }, transports: ['websocket'] });
  await new Promise((r) => socket.on('connect', r));
  const got = new Promise((r) => socket.once('notification', r));
  const r = (await reserve(1, [{ medicineId: 9 }])).data;
  await call(`/api/pharmacy/reservations/${r.id}/confirm`, { token: shop, method: 'POST' });
  assert.equal((await got).title, 'Reservation confirmed');
  socket.close();
});
