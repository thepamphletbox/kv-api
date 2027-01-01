import 'reflect-metadata';
import { seedReference } from './lib/ref';
import { AppConfigEntry, Badge, City, Sport, SportSkill } from '../src/models';
import { createSequelize } from '../src/config/database.config';

// Demo data never talks to real providers (SMS, WhatsApp, push, payments) unless asked to
process.env.ADAPTER_MODE ??= 'mock';

async function main() {
  const sequelize = createSequelize();
  try {
    await seedReference();
    const [s, k, b, c, cfg] = await Promise.all([
      Sport.count(),
      SportSkill.count(),
      Badge.count(),
      City.count(),
      AppConfigEntry.count(),
    ]);
    console.log(`seed:ref done: ${s} sports, ${k} skills, ${b} badges, ${c} cities, ${cfg} config keys`);
  } finally {
    await sequelize.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
