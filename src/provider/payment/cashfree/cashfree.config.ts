/**
 * Cashfree configuration (names as in pb-api, plus Verification for penny-drop).
 *
 * Environment:
 * - CASHFREE_ENV: `sandbox` (default) or `production` / `live`: picks every base URL below
 * - Payments (orders, refunds, payment webhook):
 *   CASHFREE_APP_ID, CASHFREE_SECRET_KEY (required in production)
 *   CASHFREE_WEBHOOK_SECRET (default CASHFREE_SECRET_KEY, which Cashfree signs payment webhooks with)
 *   CASHFREE_API_VERSION (default 2026-01-01), CASHFREE_RETURN_URL (may contain {order_id}), CASHFREE_NOTIFY_URL
 * - Payouts (beneficiaries, transfers, payout webhook):
 *   CASHFREE_PAYOUT_CLIENT_ID, CASHFREE_PAYOUT_CLIENT_SECRET (required in production)
 *   CASHFREE_PAYOUT_WEBHOOK_SECRET (default CASHFREE_PAYOUT_CLIENT_SECRET), CASHFREE_PAYOUT_API_VERSION (default 2024-01-01)
 * - Verification (bank penny-drop, UPI check):
 *   CASHFREE_VERIFICATION_CLIENT_ID, CASHFREE_VERIFICATION_CLIENT_SECRET (required in production)
 * - CASHFREE_TIMEOUT ms (default 30000)
 */
export type CashfreeEnvironment = 'sandbox' | 'production';

export interface CashfreeConfig {
  environment: CashfreeEnvironment;
  pgBaseUrl: string;
  payoutBaseUrl: string;
  verificationBaseUrl: string;
  appId: string;
  secretKey: string;
  webhookSecret: string;
  apiVersion: string;
  returnUrl?: string;
  notifyUrl?: string;
  payoutClientId: string;
  payoutClientSecret: string;
  payoutWebhookSecret: string;
  payoutApiVersion: string;
  verificationClientId: string;
  verificationClientSecret: string;
  timeout: number;
}

const HOST: Record<CashfreeEnvironment, string> = {
  sandbox: 'https://sandbox.cashfree.com',
  production: 'https://api.cashfree.com',
};

export function cashfreeConfig(): CashfreeConfig {
  const raw = (process.env.CASHFREE_ENV || 'sandbox').toLowerCase();
  const environment: CashfreeEnvironment = raw === 'live' || raw === 'production' ? 'production' : 'sandbox';
  const host = HOST[environment];
  const secretKey = process.env.CASHFREE_SECRET_KEY || '';
  const payoutClientSecret = process.env.CASHFREE_PAYOUT_CLIENT_SECRET || '';
  const timeout = Number(process.env.CASHFREE_TIMEOUT);
  return {
    environment,
    pgBaseUrl: `${host}/pg`,
    payoutBaseUrl: `${host}/payout`,
    verificationBaseUrl: `${host}/verification`,
    appId: process.env.CASHFREE_APP_ID || '',
    secretKey,
    webhookSecret: process.env.CASHFREE_WEBHOOK_SECRET || secretKey,
    apiVersion: process.env.CASHFREE_API_VERSION || '2026-01-01',
    returnUrl: process.env.CASHFREE_RETURN_URL || undefined,
    notifyUrl: process.env.CASHFREE_NOTIFY_URL || undefined,
    payoutClientId: process.env.CASHFREE_PAYOUT_CLIENT_ID || '',
    payoutClientSecret,
    payoutWebhookSecret: process.env.CASHFREE_PAYOUT_WEBHOOK_SECRET || payoutClientSecret,
    payoutApiVersion: process.env.CASHFREE_PAYOUT_API_VERSION || '2024-01-01',
    verificationClientId: process.env.CASHFREE_VERIFICATION_CLIENT_ID || '',
    verificationClientSecret: process.env.CASHFREE_VERIFICATION_CLIENT_SECRET || '',
    timeout: Number.isFinite(timeout) && timeout > 0 ? timeout : 30_000,
  };
}

/** Settings production must have (assertProductionConfig) */
export const CASHFREE_REQUIRED_ENV = [
  'CASHFREE_APP_ID',
  'CASHFREE_SECRET_KEY',
  'CASHFREE_PAYOUT_CLIENT_ID',
  'CASHFREE_PAYOUT_CLIENT_SECRET',
  'CASHFREE_VERIFICATION_CLIENT_ID',
  'CASHFREE_VERIFICATION_CLIENT_SECRET',
] as const;
