import { INestApplication } from '@nestjs/common';
import { env } from './common/env';
import { CASHFREE_REQUIRED_ENV } from './provider/payment/cashfree/cashfree.config';
import { sendProblem } from './common/problem';
import { requestLogger } from './common/request-id';

/** Baseline response headers for a JSON API (OWASP secure-headers set). The Swagger UI path keeps a relaxed CSP. */
export function securityHeaders() {
  return (req: any, res: any, next: () => void) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-site');
    res.setHeader('Permissions-Policy', 'geolocation=(), camera=(), microphone=()');
    if (!String(req.path).includes('/docs'))
      // form-action, base-uri and frame-ancestors don't fall back to default-src
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
      );
    if (env.isProd) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    if (!String(req.path).includes('/files/')) res.setHeader('Cache-Control', 'no-store'); // API data is per-user
    next();
  };
}

/**
 * Every route lives under /v1. Nest's filter only covers that prefix: anything else would get Express's
 * own HTML 404, which drops the headers above. Answer it here as problem+json instead.
 */
export function notFoundOutsideApi() {
  return (req: any, res: any, next: () => void) => {
    if (/^\/v1(\/|$)/i.test(req.path)) return next();
    sendProblem(req, res, 404, 'NOT_FOUND', 'Not found');
  };
}

/** Refuse to boot in production with development defaults for secrets (OWASP ASVS V2/V6). */
export function assertProductionConfig() {
  if (!env.isProd) return;
  const problems: string[] = [];
  if (env.jwtSecret.length < 32 || env.jwtSecret.includes('dev-only'))
    problems.push('JWT_SECRET must be a long random secret');
  const cashfreeMissing = CASHFREE_REQUIRED_ENV.filter((k) => !process.env[k]);
  if (cashfreeMissing.length) problems.push(`Cashfree settings missing: ${cashfreeMissing.join(', ')}`);
  if (env.adapterMode === 'mock') problems.push('ADAPTER_MODE must be live');
  if (!process.env.CORS_ORIGINS) problems.push('CORS_ORIGINS must list the web origins');
  // OTP is the only login: without the SMS provider nobody can sign in
  if (!process.env.GUPSHUP_USERNAME || !process.env.GUPSHUP_PASSWORD)
    problems.push('GUPSHUP_USERNAME and GUPSHUP_PASSWORD must be set (OTP SMS)');
  if (problems.length) throw new Error(`Unsafe production configuration: ${problems.join('; ')}`);
}

/** Shared bootstrap for main.ts and tests. */
export function configureApp(app: INestApplication) {
  assertProductionConfig();
  const origins = (process.env.CORS_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  app.setGlobalPrefix('v1');
  app.use(securityHeaders());
  app.use(requestLogger());
  app.use(notFoundOutsideApi());
  // bearer-token API: no cookies, so CORS is only a browser convenience; production lists origins explicitly
  app.enableCors({
    origin: origins.length ? origins : !env.isProd,
    exposedHeaders: ['X-Request-Id', 'Idempotent-Replayed'],
    maxAge: 600,
  });
  (app.getHttpAdapter().getInstance() as any).disable('x-powered-by');
  (app.getHttpAdapter().getInstance() as any).set('trust proxy', true);
  return app;
}
