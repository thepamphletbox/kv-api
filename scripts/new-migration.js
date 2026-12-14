#!/usr/bin/env node
/**
 * pnpm migration:create <short_name>
 *
 * Creates the next numbered SQL migration, prisma/migrations/00NN_<short_name>/migration.sql,
 * with a header to fill in (prisma/README.md, "Adding a schema change"). The pb-api
 * equivalent is `migration:create`; kv-api writes plain SQL for Prisma instead of
 * Sequelize JS files, and migrations are forward-only.
 */
const fs = require('fs');
const path = require('path');

const name = process.argv[2];
if (!name || !/^[a-z0-9]+(_[a-z0-9]+)*$/.test(name)) {
  console.error('Usage: pnpm migration:create <short_name>   (lower_snake_case, e.g. coach_bio_length)');
  process.exit(1);
}

const dir = path.join(__dirname, '..', 'prisma', 'migrations');
const numbers = fs
  .readdirSync(dir)
  .map((d) => /^(\d{4})_/.exec(d))
  .filter(Boolean)
  .map((m) => Number(m[1]));
const next = String((numbers.length ? Math.max(...numbers) : 0) + 1).padStart(4, '0');
const folder = path.join(dir, `${next}_${name}`);

fs.mkdirSync(folder);
fs.writeFileSync(
  path.join(folder, 'migration.sql'),
  `-- <ticket> / <decision ids>: what this changes and why. Additive where possible; backfill in this file.\n\n`,
);
console.log(`Created prisma/migrations/${next}_${name}/migration.sql`);
console.log('Next: write the SQL, pnpm migration:run, update schema.prisma, pnpm prisma:generate, pnpm test.');
