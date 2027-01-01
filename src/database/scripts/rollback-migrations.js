#!/usr/bin/env node
/** pnpm migration:revert [steps]: undoes the latest migration (or the latest few). Local databases only. */
const { Sequelize } = require('sequelize');
const { applied, load, withDatabase } = require('./migrations');

withDatabase('Rollback', async (sequelize) => {
  if (process.env.NODE_ENV === 'production') throw new Error('not allowed in production: write a new migration instead');
  const steps = process.argv[2] ?? '1';
  if (!/^[1-9]\d*$/.test(steps)) throw new Error('usage: pnpm migration:revert [steps]');
  const undo = (await applied(sequelize)).reverse().slice(0, Number(steps));
  if (!undo.length) return console.log('No migrations to roll back');
  for (const file of undo) {
    console.log(`Rolling back ${file}`);
    await load(file).down(sequelize.getQueryInterface(), Sequelize);
    await sequelize.query('DELETE FROM "SequelizeMeta" WHERE name = $1', { bind: [file] });
  }
});
