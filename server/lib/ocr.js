// OCR via Google Gemini. The image stays in memory and is never saved.
const BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';
let activeModel = process.env.GEMINI_MODEL || 'gemini-3-flash-preview';

function detectMime(buffer) {
  if (buffer[0] === 0xff && buffer[1] === 0xd8) return 'image/jpeg';
  if (buffer.subarray(1, 4).toString() === 'PNG') return 'image/png';
  return 'image/webp';
}

async function discoverFlashModel(key) {
  const res = await fetch(`${BASE_URL}/models`, { headers: { 'x-goog-api-key': key } });
  if (!res.ok) return null;
  const { models = [] } = await res.json();
  const flash = models.find((m) =>
    m.name?.includes('flash') &&
    m.supportedGenerationMethods?.includes('generateContent') &&
    !m.name.includes('2.5')
  ) || models.find((m) =>
    m.name?.includes('flash') &&
    m.supportedGenerationMethods?.includes('generateContent')
  );
  return flash ? flash.name.replace(/^models\//, '') : null;
}

async function callGemini(model, key, body) {
  return fetch(`${BASE_URL}/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body,
  });
}

export async function readLines(buffer) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error('GEMINI_API_KEY is not set');

  const prompt = [
    'Read all medicines written or printed in this prescription image (including handwritten ones).',
    'Return ONLY a JSON array of objects, one medicine per object, in this exact format:',
    '[{"text": "Paracetamol 650 mg", "confidence": 95}]',
    'Rules:',
    '- Put each medicine on its own item with its generic/brand name and strength (e.g. "Azithromycin 500 mg").',
    '- Do not include doctor names, dates, clinic headers, or dosage instructions like "1 tab OD" unless part of the name.',
    '- confidence must be an integer from 0 to 100 reflecting how clearly readable the medicine name is.',
    '- If no medicines are visible, return [].',
  ].join('\n');

  const body = JSON.stringify({
    contents: [{
      parts: [
        { text: prompt },
        { inline_data: { mime_type: detectMime(buffer), data: buffer.toString('base64') } },
      ],
    }],
    generationConfig: {
      temperature: 0.1,
      responseMimeType: 'application/json',
    },
  });

  let res = await callGemini(activeModel, key, body);
  if (res.status === 404) {
    const discovered = await discoverFlashModel(key);
    if (discovered && discovered !== activeModel) {
      activeModel = discovered;
      res = await callGemini(activeModel, key, body);
    }
  }

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    console.error('[GEMINI ERROR]', JSON.stringify(err, null, 2));
    throw new Error(`Gemini API error ${res.status}: ${err?.error?.message ?? res.statusText}`);
  }

  const json = await res.json();
  const raw = json.candidates?.[0]?.content?.parts?.[0]?.text || '[]';

  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed
        .map((item) => ({
          text: String(item?.text || '').trim(),
          confidence: Math.min(100, Math.max(0, Number(item?.confidence) || 85)),
        }))
        .filter((item) => item.text);
    }
  } catch {
    // Fallback if plain text is returned
  }

  return raw
    .split(/\r?\n/)
    .map((text) => ({ text: text.trim(), confidence: 85 }))
    .filter((item) => item.text);
}

export async function stopOcr() {}
