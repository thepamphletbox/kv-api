import { Injectable } from '@nestjs/common';
import { contextLogger } from '../../common/logger';
import { envInt, post } from '../http';
import { PushMessage, PushSender } from './push.sender';

/** Expo accepts at most 100 messages per request */
const MAX_BATCH = 100;

interface ExpoTicket {
  status: 'ok' | 'error';
  id?: string;
  message?: string;
  details?: { error?: string };
}

/**
 * Expo push, ported from pb-api (src/provider/push/expo). The kv-app mobile app
 * registers Expo push tokens (expo-notifications); Expo relays to FCM and APNs
 * with the credentials on the Expo project. A ticket of "ok" means Expo
 * accepted the message, not that the device showed it.
 *
 * Environment (all optional):
 * - EXPO_ACCESS_TOKEN: needed only with "Enhanced push security" on the Expo project
 * - EXPO_PUSH_URL (default https://exp.host/--/api/v2/push/send), EXPO_PUSH_TIMEOUT ms (default 10000)
 * - PUSH_NOTIFICATIONS_ENABLED=false skips sending (the in-app inbox still gets every notification)
 *
 * Delivery failures are logged, never thrown into the caller's flow. Tokens and
 * message bodies are never logged.
 */
@Injectable()
export class ExpoPushSender implements PushSender {
  private readonly log = contextLogger('Push');
  private readonly timeout = envInt('EXPO_PUSH_TIMEOUT', 10_000);

  async send(tokens: string[], msg: PushMessage): Promise<void> {
    if (process.env.PUSH_NOTIFICATIONS_ENABLED === 'false' || !tokens.length) return;
    const url = process.env.EXPO_PUSH_URL || 'https://exp.host/--/api/v2/push/send';
    const headers: Record<string, string> = process.env.EXPO_ACCESS_TOKEN
      ? { Authorization: `Bearer ${process.env.EXPO_ACCESS_TOKEN}` }
      : {};
    let failed = 0;
    let unregistered = 0;
    for (let i = 0; i < tokens.length; i += MAX_BATCH) {
      const batch = tokens.slice(i, i + MAX_BATCH);
      try {
        const r = await post(
          url,
          batch.map((to) => ({
            to,
            title: msg.title,
            body: msg.body,
            data: msg.deepLink ? { deepLink: msg.deepLink } : {},
            sound: 'default',
            priority: 'high',
            // Must match the channel the app creates on Android
            channelId: 'default',
          })),
          headers,
          this.timeout,
        );
        if (r.status < 200 || r.status >= 300) throw new Error(`HTTP ${r.status}`);
        const tickets: ExpoTicket[] = JSON.parse(r.text)?.data ?? [];
        batch.forEach((_, idx) => {
          const t = tickets[idx];
          if (t?.status === 'ok') return;
          failed++;
          if (t?.details?.error === 'DeviceNotRegistered') unregistered++;
        });
      } catch (e) {
        // A whole-request failure (network, 4xx/5xx) is not the tokens' fault
        failed += batch.length;
        this.log.error('Expo push request failed', { reason: (e as Error).message, tokens: batch.length });
      }
    }
    if (failed) this.log.warn('push not delivered to every device', { devices: tokens.length, failed, unregistered });
  }
}
