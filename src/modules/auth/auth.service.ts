import { env } from '../../common/env';
import { Inject, Injectable } from '@nestjs/common';
import { createHash, timingSafeEqual } from 'crypto';
import { InjectModel } from '@nestjs/sequelize';
import { AppConfig } from '../../common/app-config.service';
import { Clock } from '../../common/clock';
import { newId } from '../../common/ids';
import { AppError } from '../../common/problem';
import { RedisService } from '../../common/redis.service';
import { OTP_SENDER, OtpSender } from '../../provider/otp/otp.sender';
import { ACCESS_TTL_SEC, REFRESH_TTL_DAYS, TokenService } from './token.service';
import { RefreshToken, User, UserRole } from '../../models';
import { UniqueConstraintError } from 'sequelize';

const OTP_DEFAULTS = { ttlSeconds: 300, maxSendsPer15Min: 3, maxVerifyAttempts: 5 };
const RESEND_AFTER_SECONDS = 30;
/** Per-IP ceiling per 15 min (AUTH_IP_LIMIT_MULTIPLIER lets tests/CI behind one NAT raise it). */
/** D-59: E2E reruns may switch the send/IP throttles off, but only with mock adapters (ignored in live mode). Per-OTP verify attempts always apply. */
const throttlesOff = () => process.env.OTP_RATE_LIMIT_DISABLED === 'true' && env.adapterMode === 'mock';
const ipLimit = (base: number) => base * Number(process.env.AUTH_IP_LIMIT_MULTIPLIER ?? 1);

export const toE164 = (phone: string) => `+91${phone}`;
const otpHash = (phone: string, code: string) => createHash('sha256').update(`${phone}:${code}`).digest('hex');

@Injectable()
export class AuthService {
  constructor(
    @InjectModel(RefreshToken) private readonly refreshTokenModel: typeof RefreshToken,
    @InjectModel(User) private readonly userModel: typeof User,
    private readonly redis: RedisService,
    private readonly cfg: AppConfig,
    private readonly clock: Clock,
    private readonly tokens: TokenService,
    @Inject(OTP_SENDER) private readonly sender: OtpSender,
  ) {}

  async sendOtp(phone: string, ip: string) {
    const otp = await this.cfg.get('OTP', OTP_DEFAULTS);
    if (!throttlesOff()) {
      await this.redis.hit(`rl:otp-ip:${ip}`, ipLimit(30), 15 * 60, 'Too many OTP requests from this network');
      await this.redis.hit(
        `rl:otp-send:${phone}`,
        otp.maxSendsPer15Min,
        15 * 60,
        'Too many OTP requests for this number',
      );
    }
    const code = this.sender.generate();
    const key = `otp:${phone}`;
    await this.redis.client
      .multi()
      .hset(key, { h: otpHash(phone, code), attempts: 0 })
      .expire(key, otp.ttlSeconds)
      .exec();
    await this.sender.send(toE164(phone), code);
    return { resendAfterSeconds: RESEND_AFTER_SECONDS };
  }

  async verify(phone: string, code: string, deviceId: string | undefined, ip: string) {
    const otp = await this.cfg.get('OTP', OTP_DEFAULTS);
    if (!throttlesOff())
      await this.redis.hit(`rl:otp-verify-ip:${ip}`, ipLimit(60), 15 * 60, 'Too many attempts from this network');
    const key = `otp:${phone}`;
    const stored = await this.redis.client.hgetall(key);
    if (!stored.h) throw new AppError('OTP_EXPIRED', 'OTP expired or not requested', 400);
    const attempts = await this.redis.client.hincrby(key, 'attempts', 1);
    if (attempts > otp.maxVerifyAttempts) {
      await this.redis.client.del(key);
      throw new AppError('OTP_EXPIRED', 'Too many wrong attempts. Request a new OTP', 400);
    }
    const a = Buffer.from(stored.h, 'hex');
    const b = Buffer.from(otpHash(phone, code), 'hex');
    if (a.length !== b.length || !timingSafeEqual(a, b)) throw new AppError('OTP_INVALID', 'Incorrect OTP', 400);
    await this.redis.client.del(key);

    const e164 = toE164(phone);
    let user = await this.userModel.findOne({
      where: { phone_e164: e164 },
      include: [{ model: UserRole, as: 'user_roles', separate: true }],
    });
    if (user?.deleted_at || user?.is_suspended) throw new AppError('UNAUTHORIZED', 'Account unavailable', 401);
    if (!user) {
      try {
        user = await this.userModel.create({ id: newId(), phone_e164: e164 });
      } catch (e) {
        if (!(e instanceof UniqueConstraintError)) throw e; // concurrent first login for the same number: use the winner's row
        user = await this.userModel.findOne({
          where: { phone_e164: e164 },
          include: [{ model: UserRole, as: 'user_roles', separate: true }],
          rejectOnEmpty: true,
        });
      }
    }
    return this.issue(user.id, deviceId, !user.user_roles?.length);
  }

  private async issue(userId: string, deviceId: string | undefined, isNewUser: boolean) {
    const sid = newId();
    const refreshToken = this.tokens.newRefreshToken();
    await this.refreshTokenModel.create({
      id: sid,
      user_id: userId,
      token_hash: this.tokens.hashRefresh(refreshToken),
      device_id: deviceId ?? null,
      expires_at: new Date(this.clock.now().getTime() + REFRESH_TTL_DAYS * 86400_000),
    });
    return { accessToken: this.tokens.signAccess(userId, sid), refreshToken, expiresIn: ACCESS_TTL_SEC, isNewUser };
  }

  /** Rotating refresh: each token works once. Presenting a revoked token revokes the whole family (theft signal). */
  async refresh(refreshToken: string) {
    const row = await this.refreshTokenModel.findOne({ where: { token_hash: this.tokens.hashRefresh(refreshToken) } });
    if (!row) throw new AppError('UNAUTHORIZED', 'Invalid refresh token');
    if (row.revoked_at) {
      await this.refreshTokenModel.update(
        { revoked_at: this.clock.now() },
        { where: { user_id: row.user_id, revoked_at: null } },
      );
      throw new AppError('UNAUTHORIZED', 'Refresh token already used');
    }
    if (row.expires_at <= this.clock.now()) throw new AppError('UNAUTHORIZED', 'Refresh token expired');
    const [claimedCount] = await this.refreshTokenModel.update(
      { revoked_at: this.clock.now() },
      { where: { id: row.id, revoked_at: null } },
    );
    if (claimedCount !== 1) throw new AppError('UNAUTHORIZED', 'Refresh token already used');
    const user = await this.userModel.findOne({
      where: { id: row.user_id },
      include: [{ model: UserRole, as: 'user_roles', separate: true }],
    });
    if (!user || user.deleted_at || user.is_suspended) throw new AppError('UNAUTHORIZED', 'Account unavailable');
    return this.issue(user.id, row.device_id ?? undefined, !user.user_roles?.length);
  }

  async logout(sid: string) {
    await this.refreshTokenModel.update({ revoked_at: this.clock.now() }, { where: { id: sid, revoked_at: null } });
  }
}
