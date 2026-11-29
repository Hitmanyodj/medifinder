// Turns OCR lines into *suggestions*. The user always confirms before searching.
import { tokens } from './search.js';

const STRENGTH = /^\d+(\.\d+)?(mg|mcg|g|ml|iu|%)$/;
const NOT_NAMES = new Set(['medical device', 'medical dressing', 'blend']);
const MODIFIERS = new Set(['sr', 'xr', 'er', 'cr', 'xl', 'forte', 'plus', 'ds']);

function distance(a, b) {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0]; row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return row[b.length];
}

// Name without its strength, e.g. "Paracetamol 500 mg" -> "paracetamol"
function keysFor(m) {
  const strip = (s) => tokens(s).filter((t) => !STRENGTH.test(t) && t !== '1000').join(' ');
  const keys = [strip(m.name)];
  if (!NOT_NAMES.has(m.generic_name.toLowerCase())) keys.push(strip(m.generic_name));
  return [...new Set(keys.filter((k) => k.length >= 3))];
}

function similarity(words, key) {
  const size = key.split(' ').length;
  let best = 0;
  for (let i = 0; i + size <= words.length; i++) {
    const part = words.slice(i, i + size).join(' ');
    const sim = 1 - distance(part, key) / Math.max(part.length, key.length);
    // short words must match exactly
    if (sim > best && (key.length >= 6 || sim === 1)) best = sim;
  }
  return best;
}

const strengthsOf = (s) => tokens(s).filter((t) => STRENGTH.test(t));

// Many prescriptions cram multiple medicines into one OCR paragraph, separated
// by *, bullets, numbers, or long dot/dash fillers. Split them into sub-lines
// so each medicine gets its own matching pass.
function splitLine(line) {
  // Normalise: replace any Unicode bullet/asterisk-like char with plain *
  const normalised = line.text
    .replace(/[\u2022\u2023\u2043\u204C\u204D\u2219\u25CF\u25E6\u2731\u2732\u2733\u29BF\u30FB\uFF0A]/g, '*')
    .replace(/\*+/g, '*');

  // Split on * bullets (most common separator in printed prescriptions)
  let parts = normalised.split(/\*/).map((s) => s.trim()).filter((s) => s.length > 2);
  if (parts.length > 1) return parts.map((text) => ({ text, confidence: line.confidence }));

  // Split on numbered items like "1. Paracetamol ... 2. Pantoprazole"
  parts = normalised.split(/(?=\b\d+\.\s+[A-Z])/).map((s) => s.trim()).filter((s) => s.length > 2);
  if (parts.length > 1) return parts.map((text) => ({ text, confidence: line.confidence }));

  // Split on long filler sequences (-----, ......) that separate dose from next medicine
  // e.g. "Paracetamol 500mg ------- Pantoprazole 40mg"
  parts = normalised.split(/[-_.]{5,}/).map((s) => s.trim()).filter((s) => s.length > 2);
  if (parts.length > 1) return parts.map((text) => ({ text, confidence: line.confidence }));

  return [line];
}

export function extractMedicines(lines, medicines) {
  const out = [];

  for (const line of lines.flatMap(splitLine)) {
    const words = tokens(line.text);
    if (!words.length) continue;

    // --- Step 1: collect all medicines scoring >= 80% on this line ---
    let best = 0, hits = [];
    for (const m of medicines) {
      for (const key of keysFor(m)) {
        const sim = similarity(words, key);
        if (sim < 0.8) continue;
        if (sim > best + 0.02) { best = sim; hits = [m]; }
        else if (sim >= best - 0.02 && !hits.includes(m)) hits.push(m);
      }
    }
    if (!hits.length) continue;

    // --- Step 2: group hits by primary drug family ---
    // e.g. all Paracetamol variants → one group, all Pantoprazole → another group
    // This handles the case where OCR puts two medicines on the same line
    const groups = new Map();
    for (const m of hits) {
      const familyKey = tokens(m.generic_name)[0] || tokens(m.name)[0] || 'other';
      if (!groups.has(familyKey)) groups.set(familyKey, []);
      groups.get(familyKey).push(m);
    }

    // --- Step 3: emit one detected entry per distinct drug family ---
    const wanted = strengthsOf(line.text);
    const bare = words.filter((w) => /^\d{2,4}$/.test(w));
    const confidence = Math.round(best * (line.confidence ?? 100));

    for (const groupMeds of groups.values()) {
      const candidates = groupMeds.map((m) => {
        const have = strengthsOf(`${m.strength || ''} ${m.name}`);
        let strength = 'unknown';
        if (wanted.length) strength = wanted.some((w) => have.includes(w)) ? 'match' : 'different';
        else if (bare.length) strength = bare.some((n) => have.some((h) => parseFloat(h) === +n)) ? 'match' : 'different';
        return { medicineId: m.id, name: m.name, form: m.dosage_form, prescriptionType: m.prescription_type, strength };
      });

      const warnings = [];
      if (candidates.every((c) => c.strength === 'different')) warnings.push('The strength written is not in our catalogue. Do not substitute without asking your doctor or pharmacist.');
      else if (candidates.every((c) => c.strength === 'unknown')) warnings.push('No strength was read from this line. Check your prescription.');
      if (/[a-z]\s*\+\s*[a-z]/i.test(line.text) && !groupMeds.some((m) => /\+/.test(m.generic_name))) warnings.push('This looks like a combination medicine. The suggestion may be only one of its ingredients.');
      if (words.some((w) => MODIFIERS.has(w))) warnings.push('This line has a release or variant label (such as SR, XR or Forte) that the catalogue does not cover.');

      // Auto-select the best candidate: strength match wins, then unknown, then first option.
      // User can always change the pre-selection.
      const autoSelect =
        candidates.find((c) => c.strength === 'match') ??
        (candidates.length === 1 ? candidates[0] : null);

      out.push({
        line: line.text.trim(),
        confidence,
        warnings,
        candidates,
        selected: confidence >= 60 ? (autoSelect?.medicineId ?? null) : null,
      });
    }
  }
  return out;
}
