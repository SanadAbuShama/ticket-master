import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

export default async function setup() {
  if (existsSync('.env.test')) {
    Object.assign(process.env, parseEnv(readFileSync('.env.test', 'utf8')));
  }

  const url = process.env.DATABASE_URL ?? '';
  if (!url.endsWith('_test')) {
    throw new Error(`Refusing to run tests against a non-test database: ${url}`);
  }

  const pool = new Pool({ connectionString: url });
  await migrate(drizzle({ client: pool }), { migrationsFolder: './drizzle' });
  await pool.end();
}
