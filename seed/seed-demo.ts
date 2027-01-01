import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { DEMO_LOGINS, seedDemo } from './lib/demo';
import { AppModule } from '../src/app.module';
import { LeaderboardsService } from '../src/modules/scores/leaderboards.service';

// Demo data never talks to real providers (SMS, WhatsApp, push, payments) unless asked to
process.env.ADAPTER_MODE ??= 'mock';

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  try {
    const r = await seedDemo((m) => console.log(m));
    // fresh leaderboard snapshots so rank boards match the demo cities
    const snaps = await app.get(LeaderboardsService).snapshotAll();
    console.log(`leaderboard snapshots: ${snaps}`);
    console.log(JSON.stringify(r));
    console.log(
      `demo logins (OTP 123456 in mock mode): student ${DEMO_LOGINS.student}, parent ${DEMO_LOGINS.parent} (2 children), coach ${DEMO_LOGINS.coach} (Ravi Kumar, volleyball), admin ${DEMO_LOGINS.admin}`,
    );
  } finally {
    await app.close();
  }
}
main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
