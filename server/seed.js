// Loads schema + the project's CSV files into an empty database.
import fs from 'node:fs';
import bcrypt from 'bcryptjs';

const read = (name) => fs.readFileSync(new URL(name, import.meta.url), 'utf8');

function parseCsv(text) {
  const rows = text.trim().split(/\r?\n/).map((line) => {
    const cells = []; let cur = '', quoted = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') { if (quoted && line[i + 1] === '"') { cur += '"'; i++; } else quoted = !quoted; }
      else if (ch === ',' && !quoted) { cells.push(cur); cur = ''; }
      else cur += ch;
    }
    cells.push(cur);
    return cells;
  });
  const [head, ...body] = rows;
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]])));
}

// The CSV has no coordinates or opening hours. These are APPROXIMATE area
// centres and DEMO hours; replace them with real values for real pharmacies.
const EXTRA = {
  1: [12.9784, 77.6408, 0, 1440],
  2: [12.9250, 77.5938, 480, 1320],
  3: [12.9698, 77.7500, 540, 1260],
  4: [12.9352, 77.6245, 0, 1440],
  5: [13.0031, 77.5643, 480, 1380],
  6: [12.9116, 77.6389, 540, 1320],
  7: [12.9165, 77.6101, 480, 1380],
  8: [12.9977, 77.5529, 0, 1440],
  9: [12.8458, 77.6680, 540, 1260],
  10: [12.9077, 77.5825, 480, 1320],
};

export async function setup(db) {
  await db.exec(read('./schema.sql'));
  const [{ n }] = await db.query('SELECT count(*)::int AS n FROM stores');
  if (n > 0) return;

  const userHash = bcrypt.hashSync('user@123', 10);
  const pharmacyHash = bcrypt.hashSync('pharmacy@123', 10);

  await db.tx(async (t) => {
    for (const s of parseCsv(read('./data/stores.csv'))) {
      await t.query('INSERT INTO stores (id,name,area,city,state,pincode,phone,lat,lng,opens,closes) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',
        [+s.store_id, s.store_name, s.area, s.city, s.state, s.pincode, s.phone, ...EXTRA[s.store_id]]);
      await t.query("INSERT INTO users (name,login,password_hash,role,store_id) VALUES ($1,$2,$3,'pharmacy',$4)",
        [s.store_name, s.store_name.toLowerCase().replace(/\s+/g, ''), pharmacyHash, +s.store_id]);
    }
    for (const m of parseCsv(read('./data/medicines.csv'))) {
      // "0. nasal" is a broken value in the source CSV. A strength must not be guessed.
      const strength = m.strength === '0. nasal' ? null : m.strength;
      await t.query('INSERT INTO medicines (id,name,generic_name,dosage_form,strength,category,prescription_type) VALUES ($1,$2,$3,$4,$5,$6,$7)',
        [+m.medicine_id, m.medicine_name, m.generic_name, m.dosage_form, strength, m.category, m.prescription_type]);
    }
    await t.query("SELECT setval(pg_get_serial_sequence('medicines','id'), (SELECT max(id) FROM medicines))");
    for (const i of parseCsv(read('./data/inventory.csv'))) {
      await t.query('INSERT INTO inventory (store_id,medicine_id,price,stock,updated_at) VALUES ($1,$2,$3,$4,$5)',
        [+i.store_id, +i.medicine_id, +i.price_inr, +i.stock_quantity, `${i.last_updated}T09:00:00+05:30`]);
    }
    for (const [name, login] of [['User 1', 'user@1'], ['User 2', 'user@2'], ['User 3', 'user@3']]) {
      await t.query("INSERT INTO users (name,login,password_hash,role) VALUES ($1,$2,$3,'user')", [name, login, userHash]);
    }
  });
}
