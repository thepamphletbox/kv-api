#!/usr/bin/env node
/**
 * pnpm migration:create <short-name>
 *
 * Creates src/database/migrations/<timestamp>-<short-name>.js, with an `up`
 * and a `down` to fill in (src/database/README.md, "Adding a schema change").
 */
const fs = require('fs');
const path = require('path');

const name = process.argv[2];
if (!name || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name)) {
  console.error('Usage: pnpm migration:create <short-name>   (lower-kebab-case, e.g. coach-bio-length)');
  process.exit(1);
}

const stamp = new Date().toISOString().replace(/\D/g, '').slice(0, 14);
const file = path.join('src', 'database', 'migrations', `${stamp}-${name}.js`);
fs.writeFileSync(
  path.join(__dirname, '..', file),
  `'use strict';

/** <ticket> / <decision ids>: what this changes and why. Additive where possible; backfill in this file. */
module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.sequelize.query(\`\`, { transaction });
    });
  },

  async down(queryInterface) {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.sequelize.query(\`\`, { transaction });
    });
  },
};
`,
  { flag: 'wx' },
);
console.log(`Created ${file}`);
console.log('Next: write the SQL, pnpm migration:run, update the model in src/models/, pnpm test.');
