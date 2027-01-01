import { Inject, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { KYC_PROVIDER, KycProvider, KycResult } from '../../provider/kyc/kyc.provider';
import { Clock } from '../../common/clock';
import { RedisService } from '../../common/redis.service';
import { NotificationsService } from '../notifications/notifications.service';
import { User } from '../../models';

@Injectable()
export class KycService {
  constructor(
    @InjectModel(User) private readonly userModel: typeof User,
    private readonly redis: RedisService,
    private readonly clock: Clock,
    private readonly notifications: NotificationsService,
    @Inject(KYC_PROVIDER) private readonly provider: KycProvider,
  ) {}

  /** POST /me/kyc: starts a provider session. Already-passed users get their status back without a new session. */
  async start(userId: string) {
    const u = await this.userModel.findOne({ where: { id: userId }, rejectOnEmpty: true });
    if (u.kyc_status === 'PASSED') return { status: 'PASSED' as const };
    const s = await this.provider.start(userId);
    await this.userModel.update(
      { kyc_status: 'PENDING', kyc_ref: s.ref, updated_at: this.clock.now() },
      { where: { id: userId } },
    );
    return { redirectUrl: s.redirectUrl, sdkToken: s.sdkToken, status: 'PENDING' as const };
  }

  /** Webhook entry: signature verified by the adapter, idempotent on the provider event id. */
  async handleWebhook(raw: Buffer, signature: string | undefined) {
    const ev = this.provider.parseWebhook(raw, signature);
    const first = await this.redis.client.set(`wh:kyc:${ev.eventId}`, '1', 'EX', 7 * 86400, 'NX');
    if (first !== 'OK') return { received: true, duplicate: true };
    try {
      await this.apply(ev.ref, ev.status);
    } catch (e) {
      await this.redis.client.del(`wh:kyc:${ev.eventId}`);
      throw e;
    }
    return { received: true };
  }

  async apply(ref: string, status: KycResult) {
    const u = await this.userModel.findOne({ where: { kyc_ref: ref } });
    if (!u) return;
    if (u.kyc_status === 'PASSED') return; // a late FAILED never downgrades a passed identity
    await this.userModel.update({ kyc_status: status, updated_at: this.clock.now() }, { where: { id: u.id } });
    await this.notifications.notify({
      userId: u.id,
      event: status === 'PASSED' ? 'KYC_PASSED' : 'KYC_FAILED',
      title: status === 'PASSED' ? 'Identity verified' : 'Identity verification failed',
      body:
        status === 'PASSED'
          ? 'Your identity check is complete.'
          : 'We could not verify your identity. Please try again.',
    });
  }
}
