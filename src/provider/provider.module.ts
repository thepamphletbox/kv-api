import { Global, Module } from '@nestjs/common';
import { env } from '../common/env';
import { LiveOtpSender } from './otp/live';
import { MockOtpSender } from './otp/mock';
import { OTP_SENDER } from './otp/otp.sender';
import { KYC_PROVIDER } from './kyc/kyc.provider';
import { MockKycProvider } from './kyc/mock';
import { CashfreeGateway } from './payment/cashfree/cashfree.gateway';
import { MockPaymentGateway } from './payment/mock';
import { PAYMENT_GATEWAY } from './payment/payment-gateway';
import { MockPushSender, MockSmsSender, MockWhatsAppSender } from './mock-senders';
import { ExpoPushSender } from './push/expo';
import { PUSH_SENDER } from './push/push.sender';
import { GupshupSmsSender } from './sms/gupshup';
import { SMS_SENDER } from './sms/sms.sender';
import { MetaWhatsAppSender } from './whatsapp/meta';
import { WHATSAPP_SENDER } from './whatsapp/whatsapp.sender';
import { MockStorage } from './storage/mock';
import { S3Storage } from './storage/s3';
import { STORAGE } from './storage/storage';

const live = () => env.adapterMode === 'live';

/**
 * Provider Module: every third-party integration, as pb-api's src/provider.
 * Selection by ADAPTER_MODE: `live` (default) uses real providers; `mock` uses deterministic mocks,
 * which the tests force (test/support/env.ts) and local dev may choose.
 * Live: OTP and SMS via Gupshup, WhatsApp via the Meta Cloud API, push via Expo, storage via S3
 * (ported from pb-api), payments via Cashfree. KYC (OQ-3) has no live provider yet: mock in both modes.
 */
@Global()
@Module({
  providers: [
    MockOtpSender,
    MockPushSender,
    MockSmsSender,
    MockWhatsAppSender,
    {
      provide: OTP_SENDER,
      useFactory: (m: MockOtpSender) => (live() ? new LiveOtpSender() : m),
      inject: [MockOtpSender],
    },
    {
      provide: SMS_SENDER,
      useFactory: (m: MockSmsSender) => (live() ? new GupshupSmsSender() : m),
      inject: [MockSmsSender],
    },
    {
      provide: WHATSAPP_SENDER,
      useFactory: (m: MockWhatsAppSender) => (live() ? new MetaWhatsAppSender() : m),
      inject: [MockWhatsAppSender],
    },
    {
      provide: PUSH_SENDER,
      useFactory: (m: MockPushSender) => (live() ? new ExpoPushSender() : m),
      inject: [MockPushSender],
    },
    { provide: KYC_PROVIDER, useClass: MockKycProvider },
    MockPaymentGateway,
    {
      provide: PAYMENT_GATEWAY,
      useFactory: (m: MockPaymentGateway) => (live() ? new CashfreeGateway() : m),
      inject: [MockPaymentGateway],
    },
    { provide: STORAGE, useFactory: () => (live() ? new S3Storage() : new MockStorage()) },
  ],
  exports: [
    PUSH_SENDER,
    SMS_SENDER,
    WHATSAPP_SENDER,
    MockPushSender,
    MockSmsSender,
    MockWhatsAppSender,
    OTP_SENDER,
    STORAGE,
    KYC_PROVIDER,
    PAYMENT_GATEWAY,
    MockOtpSender,
  ],
})
export class ProviderModule {}
