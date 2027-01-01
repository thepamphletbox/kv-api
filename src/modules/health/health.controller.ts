import { Controller, Get } from '@nestjs/common';
import { QueryTypes } from 'sequelize';
import { Sequelize } from 'sequelize-typescript';
import { Public } from '../../common/auth';
import { RedisService } from '../../common/redis.service';

@Controller('healthz')
export class HealthController {
  constructor(
    private readonly sequelize: Sequelize,
    private readonly redis: RedisService,
  ) {}
  @Public()
  @Get()
  async health() {
    const [db, cache] = await Promise.all([
      this.sequelize
        .query('SELECT 1', { type: QueryTypes.SELECT })
        .then(() => 'up')
        .catch(() => 'down'),
      this.redis.client
        .ping()
        .then(() => 'up')
        .catch(() => 'down'),
    ]);
    return { status: db === 'up' && cache === 'up' ? 'ok' : 'degraded', db, redis: cache };
  }
}
