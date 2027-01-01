#!/usr/bin/env node
/** pnpm migration:status: lists applied and pending migrations. */
const { applied, files, withDatabase } = require('./migrations');

withDatabase('Status', async (sequelize) => {
  const done = new Set(await applied(sequelize));
  for (const f of files()) console.log(`${done.has(f) ? 'applied' : 'pending'}  ${f}`);
});
