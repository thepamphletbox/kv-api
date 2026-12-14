import { Global, Module } from '@nestjs/common';
import { env } from '../common/env';
import { LiveOtpSender } from './otp/live';
import { MockOtpSender } from './otp/mock';
import { OTP_SENDER } from './otp/otp.sender';
import { KYC_PROVIDER } from './kyc/kyc.provider';
import { MockKycProvider } from './kyc/mock';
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
 * Selection by ADAPTER_MODE: mock (default) uses deterministic mocks; `live` uses real providers.
 * Live (ported from pb-api): OTP and SMS via Gupshup, WhatsApp via the Meta Cloud API, push via
 * Expo, storage via S3. The payment gateway (OQ-2) and KYC provider (OQ-3) are not chosen yet,
 * so they stay on mocks in both modes.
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
    { provide: PAYMENT_GATEWAY, useClass: MockPaymentGateway },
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
