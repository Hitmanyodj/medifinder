// PostgreSQL access. Uses a real server when DATABASE_URL is set, otherwise
// PGlite (PostgreSQL compiled to run inside Node, so nothing needs installing).
import fs from 'node:fs';
import path from 'node:path';

export async function openDb({ dataDir, url = process.env.DATABASE_URL } = {}) {
  if (url) {
    const { default: pg } = await import('pg');
    const pool = new pg.Pool({ connectionString: url });
    const wrap = (c) => ({ query: async (sql, p = []) => (await c.query(sql, p)).rows });
    return {
      ...wrap(pool),
      exec: (sql) => pool.query(sql),
      async tx(fn) {
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          const out = await fn(wrap(client));
          await client.query('COMMIT');
          return out;
        } catch (e) { await client.query('ROLLBACK'); throw e; }
        finally { client.release(); }
      },
      close: () => pool.end(),
    };
  }
  const { PGlite } = await import('@electric-sql/pglite');
  if (dataDir) fs.mkdirSync(path.dirname(dataDir), { recursive: true });
  const lite = new PGlite(dataDir); // undefined = in-memory (used by tests)
  await lite.waitReady;
  const wrap = (c) => ({ query: async (sql, p = []) => (await c.query(sql, p)).rows });
  return {
    ...wrap(lite),
    exec: (sql) => lite.exec(sql),
    tx: (fn) => lite.transaction((t) => fn(wrap(t))),
    close: () => lite.close(),
  };
}
