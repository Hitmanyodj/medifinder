// Generates inventory.csv for 10 stores × 200 medicines
// Each store stocks a realistic random subset with varied prices and stock

const NUM_STORES = 10;
const NUM_MEDICINES = 200;

// Realistic base prices (INR) by medicine ID range
function basePrice(id) {
  if (id <= 15) return 20 + Math.random() * 100;   // OTC basics: cheap
  if (id <= 30) return 50 + Math.random() * 200;   // Prescription basics
  if (id <= 50) return 30 + Math.random() * 150;   // First aid / vitamins
  if (id <= 80) return 60 + Math.random() * 250;   // Antibiotics / newer OTCs
  if (id <= 110) return 80 + Math.random() * 300;  // Chronic disease meds
  if (id <= 140) return 50 + Math.random() * 200;  // Topicals / hormones
  if (id <= 170) return 60 + Math.random() * 280;  // Speciality
  return 40 + Math.random() * 350;                  // Other
}

// Probability a store stocks a given medicine
function stockProb(id) {
  if (id <= 30) return 0.90;   // Every pharmacy carries basics
  if (id <= 62) return 0.75;
  if (id <= 100) return 0.65;
  if (id <= 150) return 0.55;
  return 0.45;
}

// Random stock quantity with realistic distribution
function stockQty() {
  const r = Math.random();
  if (r < 0.10) return 0;          // 10% out of stock
  if (r < 0.25) return Math.ceil(Math.random() * 3);   // 15% low stock (1-3)
  if (r < 0.55) return 4 + Math.ceil(Math.random() * 16); // 30% medium (5-20)
  return 20 + Math.ceil(Math.random() * 80);            // 45% well stocked (21-100)
}

const dates = ['2026-11-05','2026-11-08','2026-11-10','2026-11-13','2026-11-15',
               '2026-11-18','2026-11-20','2026-11-22','2026-11-25','2026-11-28'];

// Use seeded-ish randomness by fixing medicine prices per medicine (not per store)
const medicinePrices = {};
for (let m = 1; m <= NUM_MEDICINES; m++) {
  medicinePrices[m] = basePrice(m);
}

let rows = ['inventory_id,store_id,medicine_id,price_inr,stock_quantity,availability,last_updated'];
let id = 1;

for (let s = 1; s <= NUM_STORES; s++) {
  for (let m = 1; m <= NUM_MEDICINES; m++) {
    if (Math.random() > stockProb(m)) continue; // store doesn't carry this medicine

    const price = (medicinePrices[m] * (0.88 + Math.random() * 0.24)).toFixed(2); // ±12% per store
    const qty = stockQty();
    const avail = qty === 0 ? 'Out of Stock' : qty <= 3 ? 'Low Stock' : 'In Stock';
    const date = dates[Math.floor(Math.random() * dates.length)];
    rows.push(`${id},${s},${m},${price},${qty},${avail},${date}`);
    id++;
  }
}

import { writeFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
const __dir = dirname(fileURLToPath(import.meta.url));
writeFileSync(join(__dir, '../server/data/inventory.csv'), rows.join('\n'));
console.log(`Generated ${rows.length - 1} inventory entries across ${NUM_STORES} stores.`);
