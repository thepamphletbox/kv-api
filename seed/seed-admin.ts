import 'reflect-metadata';
import { PrismaClient } from '@prisma/client';
import { ADMIN_PHONE, seedAdmin } from './lib/admin';

// Demo data never talks to real providers (SMS, WhatsApp, push, payments) unless asked to
process.env.ADAPTER_MODE ??= 'mock';

async function main() {
  const prisma = new PrismaClient();
  try {
    const id = await seedAdmin(prisma);
    console.log(`seed:admin done: PLATFORM_ADMIN ${ADMIN_PHONE} (user ${id}); OTP 123456 in mock mode`);
  } finally {
    await prisma.$disconnect();
  }
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
