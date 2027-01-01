/**
 * What the migration commands share: the connection, the list of migration
 * files and the applied ones, recorded in "SequelizeMeta" as sequelize-cli does.
 */
const fs = require('fs');
const path = require('path');
const { loadDatabaseConfig } = require('./load-database-config');

const migrationsPath = path.join(__dirname, '../migrations');

/**
 * A database made by the old Prisma migrations already holds these tables, so
 * the starting migration can't run on it. None held data worth keeping when
 * the tools changed, so there is no conversion: recreate it.
 */
async function refusePrismaDatabase(sequelize) {
  const [[row]] = await sequelize.query(`SELECT to_regclass('_prisma_migrations') IS NOT NULL AS found`);
  if (row.found) {
    throw new Error(
      `database "${sequelize.config.database}" was made by the old Prisma migrations and can't be upgraded. ` +
        'Nothing was changed. Recreate it, then run the migrations and seeds (src/database/README.md).',
    );
  }
}

async function applied(sequelize) {
  const [[row]] = await sequelize.query(`SELECT to_regclass('"SequelizeMeta"') IS NOT NULL AS found`);
  if (!row.found) return [];
  const [rows] = await sequelize.query('SELECT name FROM "SequelizeMeta" ORDER BY name');
  return rows.map((r) => r.name);
}

const files = () =>
  fs
    .readdirSync(migrationsPath)
    .filter((f) => f.endsWith('.js'))
    .sort();

/** Loads a migration by name, and only one that is in the migrations folder: names also come from "SequelizeMeta". */
function load(file) {
  if (!files().includes(file)) throw new Error(`no migration file named ${file}`);
  // nosemgrep: javascript.lang.security.audit.path-traversal.path-join-resolve-traversal.path-join-resolve-traversal
  return require(path.join(migrationsPath, file));
}

/** Runs `work` on its own connection, closes it, and exits 1 with the reason if it fails. */
async function withDatabase(title, work) {
  let sequelize;
  try {
    const { createSequelize } = loadDatabaseConfig();
    // migration:run holds its lock on one connection and works on another
    process.env.DB_POOL_MAX = String(Math.max(2, Number(process.env.DB_POOL_MAX || 2)));
    sequelize = createSequelize();
    await refusePrismaDatabase(sequelize);
    await work(sequelize);
  } catch (error) {
    console.error(`${title} failed: ${error.message}`);
    process.exitCode = 1;
  } finally {
    await sequelize?.close();
  }
}

module.exports = { applied, files, load, withDatabase };
