import pg from 'pg';
import { loadConfig } from '../src/config.ts';
import { migrate } from '../src/storage/migrate.ts';

/** Opens an empty `activity_test` database beside the development one. */
export async function openTestDatabase(): Promise<pg.Pool> {
  const url = new URL(loadConfig().databaseUrl);
  const admin = new pg.Client({ connectionString: url.href });
  await admin.connect();
  const { rowCount } = await admin.query(`SELECT 1 FROM pg_database WHERE datname = 'activity_test'`);
  if (rowCount === 0) await admin.query('CREATE DATABASE activity_test');
  await admin.end();

  url.pathname = '/activity_test';
  const pool = new pg.Pool({ connectionString: url.href });
  await migrate(pool);
  await pool.query('TRUNCATE place CASCADE');
  return pool;
}
