'use strict';

const fs = require('fs');
const path = require('path');

/** The full schema (20261231120000-initial-schema.sql), as it stood when kv-api moved from Prisma to Sequelize. */
module.exports = {
  async up(queryInterface) {
    const sql = fs.readFileSync(path.join(__dirname, '20261231120000-initial-schema.sql'), 'utf8');
    // One multi-statement query is one transaction: a failure leaves nothing behind
    await queryInterface.sequelize.query(sql, { raw: true });
  },

  async down() {
    throw new Error('the starting migration has no rollback: recreate the database instead');
  },
};
