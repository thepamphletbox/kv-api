import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Clock } from './clock';
import { AppConfigEntry } from '../models';

const TTL_MS = 5 * 60 * 1000;

/** app_config reader (seeded from seed/config.json), cached 5 minutes. */
@Injectable()
export class AppConfig {
  private cache = new Map<string, any>();
  private loadedAt = 0;
  constructor(
    @InjectModel(AppConfigEntry) private readonly appConfigEntryModel: typeof AppConfigEntry,
    private readonly clock: Clock,
  ) {}

  async get<T = any>(key: string, fallback?: T): Promise<T> {
    if (this.clock.now().getTime() - this.loadedAt > TTL_MS) await this.reload();
    return this.cache.has(key) ? this.cache.get(key) : (fallback as T);
  }
  async reload() {
    const rows = await this.appConfigEntryModel.findAll();
    this.cache = new Map(rows.map((r) => [r.key, r.value]));
    this.loadedAt = this.clock.now().getTime();
  }
  invalidate() {
    this.loadedAt = 0;
  }
}
