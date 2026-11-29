// Load .env into process.env (no extra packages needed)
import { readFileSync } from 'node:fs';
try {
  for (const line of readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n')) {
    const eq = line.indexOf('=');
    if (eq > 0 && !line.startsWith('#')) {
      const k = line.slice(0, eq).trim();
      const v = line.slice(eq + 1).trim();
      if (k) process.env[k] ??= v;
    }
  }
} catch { /* .env is optional */ }

import { fileURLToPath } from 'node:url';
import { createServer } from './app.js';

const dataRoot = fileURLToPath(new URL('../.data', import.meta.url));
const port = Number(process.env.PORT) || 4000;
const host = process.env.HOST || '127.0.0.1'; // set HOST=0.0.0.0 to open it to your network
const app = await createServer({ dataDir: `${dataRoot}/db`, secretDir: dataRoot, holdMinutes: Number(process.env.HOLD_MINUTES) || 30 });
app.server.listen(port, host, () => console.log(`MediFinder is running at http://localhost:${port}`));

for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, async () => { await app.close(); process.exit(0); });
