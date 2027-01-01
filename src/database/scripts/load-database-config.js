/**
 * Loads the app's Sequelize settings for the migration scripts, wherever they
 * run (the same approach as pb-api):
 *
 * - In the repo (dev container, tests, PR checks): from the TypeScript source,
 *   through ts-node.
 * - In the production image: the image has no `src/config` and no ts-node, so
 *   it loads the compiled `dist/config/database.config.js` the app itself runs.
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '../../..');

function loadDatabaseConfig() {
  require('dotenv').config({ path: path.join(root, '.env'), quiet: true });
  const source = path.join(root, 'src/config/database.config');
  if (fs.existsSync(`${source}.ts`)) {
    require('ts-node').register({
      project: path.join(root, 'tsconfig.json'),
      transpileOnly: true,
      compilerOptions: { rootDir: root },
    });
    return require(source);
  }
  return require(path.join(root, 'dist/config/database.config.js'));
}

module.exports = { loadDatabaseConfig };
