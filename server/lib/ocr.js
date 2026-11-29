// OCR via Google Cloud Vision API. The image stays in memory and is never saved.
const GCV_ENDPOINT = 'https://vision.googleapis.com/v1/images:annotate';

async function readLinesVision(buffer) {
  const key = process.env.GOOGLE_VISION_API_KEY;
  if (!key) throw new Error('GOOGLE_VISION_API_KEY is not set in your .env file');

  const base64 = buffer.toString('base64');

  const res = await fetch(`${GCV_ENDPOINT}?key=${key}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      requests: [{
        image: { content: base64 },
        features: [{ type: 'DOCUMENT_TEXT_DETECTION' }],
      }],
    }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    console.error('[VISION FULL ERROR]', JSON.stringify(err, null, 2));
    throw new Error(`Vision API error ${res.status}: ${err?.error?.message ?? res.statusText}`);
  }

  const json = await res.json();
  const annotation = json.responses?.[0]?.fullTextAnnotation;
  if (!annotation) return [];

  const lines = [];
  for (const page of annotation.pages ?? []) {
    for (const block of page.blocks ?? []) {
      for (const para of block.paragraphs ?? []) {
        const text = para.words
          .map((w) => w.symbols.map((s) => s.text + (s.property?.detectedBreak ? ' ' : '')).join(''))
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim();
        const confidence = Math.round((para.confidence ?? 1) * 100);
        if (text) lines.push({ text, confidence });
      }
    }
  }
  return lines;
}

export async function readLines(buffer) {
  return readLinesVision(buffer);
}

// No persistent worker to clean up — kept for compatibility with app.js
export async function stopOcr() {}
