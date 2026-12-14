import { Injectable } from '@nestjs/common';
import { contextLogger } from '../../common/logger';
import { e164Digits, envInt, post } from '../http';
import { SmsMessage, SmsSender } from './sms.sender';

/**
 * Gupshup Enterprise SMS, ported from pb-api (src/provider/sms/gupshup).
 *
 * Environment:
 * - GUPSHUP_USERNAME, GUPSHUP_PASSWORD (required in live mode; checked at boot in production)
 * - GUPSHUP_BASE_URL (default https://enterprise.smsgupshup.com/GatewayAPI)
 * - GUPSHUP_API_VERSION (default 1.1), GUPSHUP_TIMEOUT ms (default 30000)
 *
 * India's DLT rules match the text against the registered template, so the
 * text sent must equal a registered template with its variables filled in.
 * Gupshup answers `success | <number> | <messageId>` on success.
 */
export class GupshupClient {
  private readonly log = contextLogger('Gupshup');
  private readonly url = `${(process.env.GUPSHUP_BASE_URL || 'https://enterprise.smsgupshup.com/GatewayAPI').replace(/\/$/, '')}/rest`;
  private readonly timeout = envInt('GUPSHUP_TIMEOUT', 30_000);

  static configured(): boolean {
    return Boolean(process.env.GUPSHUP_USERNAME && process.env.GUPSHUP_PASSWORD);
  }

  /** Returns the Gupshup message id. Throws on any failure; never logs the number or text. */
  async send(phoneE164: string, text: string): Promise<string> {
    if (!GupshupClient.configured()) throw new Error('Gupshup is not configured (GUPSHUP_USERNAME, GUPSHUP_PASSWORD)');
    const r = await post(
      this.url,
      {
        method: 'SendMessage',
        send_to: Number(e164Digits(phoneE164)),
        userid: process.env.GUPSHUP_USERNAME,
        password: process.env.GUPSHUP_PASSWORD,
        msg_type: 'TEXT',
        auth_scheme: 'plain',
        v: process.env.GUPSHUP_API_VERSION || '1.1',
        format: 'text',
        msg: text,
      },
      {},
      this.timeout,
    );
    const parts = r.text.split('|').map((p) => p.trim());
    if (r.status >= 200 && r.status < 300 && parts[0]?.toLowerCase() === 'success') return parts[2] || 'gupshup';
    // The response echoes the number on success only; on failure it is an error text
    this.log.warn('Gupshup refused the message', { status: r.status, reason: parts[parts.length - 1]?.slice(0, 120) });
    throw new Error(`Gupshup send failed (HTTP ${r.status})`);
  }
}

/** Transactional SMS through Gupshup. Delivery failures are logged, never thrown into the caller's flow. */
@Injectable()
export class GupshupSmsSender implements SmsSender {
  private readonly log = contextLogger('Sms');
  constructor(private readonly client = new GupshupClient()) {}

  async send(msg: SmsMessage): Promise<void> {
    try {
      await this.client.send(msg.phoneE164, msg.text);
    } catch (e) {
      this.log.error('SMS not delivered', { templateId: msg.templateId, error: (e as Error).message });
    }
  }
}
