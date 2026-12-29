import { config } from 'dotenv';
import { resolve } from 'path';

/** Loaded by jest (setupFiles + globalSetup): .env, then force test isolation (own DB, own Redis prefix). */
config({ path: resolve(__dirname, '../../.env'), quiet: true });
export const TEST_DB = 'whistleup_test';
export function testDatabaseUrl(): string {
  const u = new URL(process.env.DATABASE_URL ?? 'postgresql://whistleup:whistleup@localhost:5544/whistleup');
  u.pathname = `/${TEST_DB}`;
  return u.toString();
}
export function adminDatabaseUrl(): string {
  const u = new URL(process.env.DATABASE_URL ?? 'postgresql://whistleup:whistleup@localhost:5544/whistleup');
  u.pathname = '/postgres';
  return u.toString();
}
process.env.NODE_ENV = 'test';
process.env.ADAPTER_MODE = 'mock';
process.env.REDIS_PREFIX = 'whistleuptest:';
process.env.DATABASE_URL = testDatabaseUrl();
process.env.AUTH_IP_LIMIT_MULTIPLIER = '1000';
