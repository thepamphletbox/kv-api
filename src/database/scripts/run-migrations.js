#!/usr/bin/env node
/** pnpm migration:run: applies every pending migration, in file order. */
const { Sequelize } = require('sequelize');
const { applied, files, load, withDatabase } = require('./migrations');

withDatabase('Migration', async (sequelize) => {
  // The lock is held by this transaction until the end, so two releases never migrate at once
  await sequelize.transaction(async (lock) => {
    await sequelize.query(`SELECT pg_advisory_xact_lock(hashtext('whistleup:migrations'))`, { transaction: lock });
    await sequelize.query('CREATE TABLE IF NOT EXISTS "SequelizeMeta" (name varchar(255) NOT NULL PRIMARY KEY)');
    const done = new Set(await applied(sequelize));
    const pending = files().filter((f) => !done.has(f));
    if (!pending.length) return console.log('No pending migrations');
    for (const file of pending) {
      console.log(`Applying ${file}`);
      await load(file).up(sequelize.getQueryInterface(), Sequelize);
      await sequelize.query('INSERT INTO "SequelizeMeta" (name) VALUES ($1)', { bind: [file] });
    }
    console.log(`Applied ${pending.length} migration(s)`);
  });
});
