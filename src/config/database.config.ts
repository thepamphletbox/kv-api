import type { SequelizeModuleOptions } from '@nestjs/sequelize';
import { readFileSync } from 'fs';
import type { Options } from 'sequelize';
import { Sequelize } from 'sequelize-typescript';
import { env } from '../common/env';
import { contextLogger } from '../common/logger';
import { stripSqlLiterals } from '../common/sql-redact';
import { registerColumnParsers } from '../database/column-types';
import { models } from '../models';

const log = contextLogger('Database');

/**
 * TLS follows the connection string, as libpq does: `sslmode=require` or
 * stricter turns it on. The server certificate is then always verified,
 * against `DB_SSL_CA` (a PEM bundle path) when set, else Node's trusted CAs.
 */
function sslOptions(url: URL): { rejectUnauthorized: true; ca?: string } | false {
  if (!['require', 'verify-ca', 'verify-full'].includes(url.searchParams.get('sslmode') ?? '')) return false;
  const ca = process.env.DB_SSL_CA ? readFileSync(process.env.DB_SSL_CA, 'utf8') : undefined;
  return { rejectUnauthorized: true, ...(ca ? { ca } : {}) };
}

/** Sequelize settings from `DATABASE_URL`, shared by the app, the seeds and the migration scripts. */
export function databaseOptions(databaseUrl = env.databaseUrl): Options & { models: typeof models } {
  registerColumnParsers();
  if (!databaseUrl) throw new Error('DATABASE_URL is not set');
  const url = new URL(databaseUrl);
  // TLS comes from the connection string (sslOptions above). The rule accepts only a literal `ssl`
  // setting, which would also force TLS on the local and CI Postgres.
  // nosemgrep: javascript.sequelize.security.audit.sequelize-enforce-tls.sequelize-enforce-tls
  return {
    dialect: 'postgres',
    host: url.hostname,
    port: Number(url.port || 5432),
    username: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: decodeURIComponent(url.pathname.slice(1)),
    models,
    hooks: {
      // Sequelize hands `rejectOnEmpty` down to the `separate: true` includes, so a found row
      // without children would throw too. Keep it for the row that was asked for (findOne).
      beforeFind: (options) => {
        if (!(options as { plain?: boolean }).plain) (options as { rejectOnEmpty?: boolean }).rejectOnEmpty = false;
      },
    },
    dialectOptions: { ssl: sslOptions(url) },
    // SQL only at LOG_LEVEL=debug, and never with its values: they hold phone numbers and names
    logging: (sql) => log.debug(stripSqlLiterals(sql)),
    pool: {
      max: Number(process.env.DB_POOL_MAX || 10),
      min: Number(process.env.DB_POOL_MIN || 0),
      acquire: Number(process.env.DB_POOL_ACQUIRE || 30_000),
      idle: Number(process.env.DB_POOL_IDLE || 10_000),
    },
  };
}

/** For Nest: the schema comes from the migrations, never from `sync`. */
export const sequelizeConfig = (): SequelizeModuleOptions => ({
  ...databaseOptions(),
  autoLoadModels: false,
  synchronize: false,
});

/** A connection outside Nest: seeds, migration scripts and tests. The caller closes it. */
export const createSequelize = (databaseUrl?: string): Sequelize => new Sequelize(databaseOptions(databaseUrl));
