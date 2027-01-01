import 'reflect-metadata';
import { ADMIN_PHONE, seedAdmin } from './lib/admin';
import { createSequelize } from '../src/config/database.config';

// Demo data never talks to real providers (SMS, WhatsApp, push, payments) unless asked to
process.env.ADAPTER_MODE ??= 'mock';

async function main() {
  const sequelize = createSequelize();
  try {
    const id = await seedAdmin();
    console.log(`seed:admin done: PLATFORM_ADMIN ${ADMIN_PHONE} (user ${id}); OTP 123456 in mock mode`);
  } finally {
    await sequelize.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
