import { execSync } from 'child_process';
import { Client } from 'pg';
import './env';
import { adminDatabaseUrl, TEST_DB } from './env';

export default async function globalSetup() {
  const admin = new Client({ connectionString: adminDatabaseUrl() });
  await admin.connect();
  const r = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [TEST_DB]);
  if (!r.rowCount) await admin.query(`CREATE DATABASE ${TEST_DB}`);
  await admin.end();
  execSync('node src/database/scripts/run-migrations.js', {
    stdio: ['ignore', 'pipe', 'inherit'], // shows why a migration failed
    env: process.env,
    cwd: process.cwd(),
  });
  const { createSequelize } = await import('../../src/config/database.config');
  const { seedReference } = await import('../../seed/lib/ref');
  const sequelize = createSequelize();
  await seedReference();
  await sequelize.close();
}
