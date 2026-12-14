import { Injectable } from '@nestjs/common';
import { contextLogger } from '../../common/logger';
import { e164Digits, envInt, post } from '../http';
import { WhatsAppMessage, WhatsAppSender } from './whatsapp.sender';

/**
 * Meta WhatsApp Cloud API, ported from pb-api (src/provider/whatsapp/meta).
 *
 * pb-api sends free-form text replies inside the 24-hour service window.
 * kv-api's notifications are business-initiated, which WhatsApp allows only as
 * approved templates: this sends template `templateName` with the rendered text
 * as its single body variable ({{1}}). Each template must be approved in
 * WhatsApp Manager with a body of `{{1}}` (or text around it).
 *
 * Environment (sending is skipped, with a log line, until both are set):
 * - WHATSAPP_ACCESS_TOKEN: System User token with whatsapp_business_messaging
 * - WHATSAPP_PHONE_NUMBER_ID: the business number's Phone number ID
 * - WHATSAPP_TEMPLATE_LANGUAGE (default en), WHATSAPP_GRAPH_API_VERSION (default v23.0),
 *   WHATSAPP_GRAPH_BASE_URL (default https://graph.facebook.com), WHATSAPP_TIMEOUT ms (default 10000)
 */
@Injectable()
export class MetaWhatsAppSender implements WhatsAppSender {
  private readonly log = contextLogger('WhatsApp');
  private readonly timeout = envInt('WHATSAPP_TIMEOUT', 10_000);

  static configured(): boolean {
    return Boolean(process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);
  }

  private url() {
    const base = (process.env.WHATSAPP_GRAPH_BASE_URL || 'https://graph.facebook.com').replace(/\/$/, '');
    return `${base}/${process.env.WHATSAPP_GRAPH_API_VERSION || 'v23.0'}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`;
  }

  /** Template variables may not contain newlines, tabs or long runs of spaces, and stop at 1024 characters. */
  static variable(text: string): string {
    return text.replace(/\s+/g, ' ').trim().slice(0, 1024);
  }

  async send(msg: WhatsAppMessage): Promise<void> {
    if (!MetaWhatsAppSender.configured()) {
      this.log.warn('WhatsApp not configured: message skipped', { templateName: msg.templateName });
      return;
    }
    try {
      const r = await post(
        this.url(),
        {
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: e164Digits(msg.phoneE164),
          type: 'template',
          template: {
            name: msg.templateName,
            language: { code: process.env.WHATSAPP_TEMPLATE_LANGUAGE || 'en' },
            components: [{ type: 'body', parameters: [{ type: 'text', text: MetaWhatsAppSender.variable(msg.text) }] }],
          },
        },
        { Authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}` },
        this.timeout,
      );
      if (r.status >= 200 && r.status < 300) return;
      // Graph errors carry { error: { code, message } }; never log the request body
      let reason = `HTTP ${r.status}`;
      try {
        const err = JSON.parse(r.text)?.error;
        if (err) reason = `${err.code}: ${String(err.message).slice(0, 160)}`;
      } catch {
        /* not JSON */
      }
      this.log.error('WhatsApp message not delivered', { templateName: msg.templateName, reason });
    } catch (e) {
      this.log.error('WhatsApp message not delivered', {
        templateName: msg.templateName,
        reason: (e as Error).message,
      });
    }
  }
}
