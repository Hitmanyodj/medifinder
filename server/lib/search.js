// Strict medicine search: never silently swaps one medicine or strength for another.
const UNITS = 'mg|mcg|g|ml|iu|%';

export function tokens(text) {
  return String(text || '')
    .toLowerCase()
    .replace(new RegExp(`(\\d)\\s+(${UNITS})(?![a-z])`, 'g'), '$1$2')
    .split(/[^a-z0-9.%]+/)
    .map((t) => t.replace(/^\.+|\.+$/g, ''))
    .filter(Boolean);
}

export function searchMedicines(list, query) {
  const q = tokens(query);
  if (!q.length || q.join('').length < 2) return [];
  const scored = [];
  for (const m of list) {
    const hay = tokens(`${m.name} ${m.generic_name} ${m.strength || ''}`);
    const ok = q.every((t) => {
      if (/^\d/.test(t)) {
        // numbers must be exact: "500" matches "500mg" but never "50mg" or "5000"
        return hay.some((h) => h === t || h.replace(new RegExp(`(${UNITS})$`), '') === t);
      }
      return t.length === 1 ? hay.includes(t) : hay.some((h) => h.startsWith(t));
    });
    if (ok) scored.push({ m, score: tokens(m.name)[0].startsWith(q[0]) ? 0 : 1 });
  }
  return scored.sort((a, b) => a.score - b.score || a.m.name.localeCompare(b.m.name)).map((s) => s.m);
}
