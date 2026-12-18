import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { pool } from './pool';

export function resolveMigrationsDir(): string {
  const candidates = [
    path.resolve(process.cwd(), 'database', 'migrations'),
    path.resolve(process.cwd(), '..', 'database', 'migrations'),
    path.resolve(__dirname, '..', '..', '..', 'database', 'migrations'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(dir)) return dir;
  }
  throw new Error('Could not locate database/migrations directory');
}

export async function runMigrations(): Promise<string[]> {
  const migrationsDir = resolveMigrationsDir();
  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  const client = await pool.connect();
  const applied: string[] = [];

  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        id SERIAL PRIMARY KEY,
        filename VARCHAR(255) NOT NULL UNIQUE,
        checksum VARCHAR(64) NOT NULL,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    const existingRes = await client.query<{ filename: string; checksum: string }>(
      'SELECT filename, checksum FROM schema_migrations'
    );
    const existingMap = new Map(existingRes.rows.map((r) => [r.filename, r.checksum]));

    for (const file of files) {
      const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
      const checksum = crypto.createHash('sha256').update(sql).digest('hex');

      const prevChecksum = existingMap.get(file);
      if (prevChecksum) {
        if (prevChecksum !== checksum) {
          throw new Error(
            `Migration checksum mismatch for ${file}. Never modify applied migrations.`
          );
        }
        continue;
      }

      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query(
          'INSERT INTO schema_migrations (filename, checksum) VALUES ($1, $2)',
          [file, checksum]
        );
        await client.query('COMMIT');
        applied.push(file);
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      }
    }

    return applied;
  } finally {
    client.release();
  }
}

if (require.main === module) {
  runMigrations()
    .then((applied) => {
      console.log(
        applied.length > 0
          ? `Applied migrations: ${applied.join(', ')}`
          : 'Database schema is up to date.'
      );
      return pool.end();
    })
    .catch(async (err) => {
      console.error('Migration failed:', err);
      await pool.end();
      process.exit(1);
    });
}
