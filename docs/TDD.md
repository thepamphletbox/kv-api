# WhistleUp: technical design (kv-api)

As of 2026-12-14. Describes kv-api as built. Requirements live in kv-kit: rules (BR-), stories (US-) and roles in [PRD.md](../../kv-kit/spec/docs/PRD.md), the contract in [openapi.yaml](../../kv-kit/spec/api/openapi.yaml), decisions (D-) in [DECISIONS.md](../../kv-kit/coordination/DECISIONS.md), contract changes (CC-) in [CONTRACT-CHANGES.md](../../kv-kit/coordination/CONTRACT-CHANGES.md). This document cites those ids and does not restate them.

## 0. Repo map

| Path | Holds |
| --- | --- |
| `src/main.ts` | HTTP API entry point (port 3200), built to `dist/main.js` by `nest build`; imports `telemetry/start-api` first |
| `src/worker.ts` | Worker process: BullMQ consumers and scheduled jobs; imports `telemetry/start-worker` first |
| `src/setup.ts` | Shared bootstrap: prefix, security headers, CORS, request log, production config guard |
| `src/app.module.ts` | Module wiring and global guards, filter and interceptor |
| `src/modules/` | 29 feature modules, one per OpenAPI tag |
| `src/domain/` | Pure business rules with unit tests |
| `src/common/` | Auth, errors, idempotency, rate limit, clock, money, ids, pagination, config, logger |
| `src/telemetry/` | OpenTelemetry start-up, URL redaction, job spans and metrics |
| `src/provider/` | Vendor interfaces with mock and live implementations |
| `src/jobs/` | Queue helpers and the scheduled-job registry |
| `src/models/` | One Sequelize class per table (snake_case attributes, as the columns) |
| `src/database/` | Migrations, their runner, column types |
| `spec/api/openapi.yaml` | Copy of the kv-kit contract for CI and the image (`pnpm spec:sync`) |
| `seed/` | Reference, admin and demo data loaders |
| `test/` | Integration and contract tests, test harness in `test/support/` |
| `.github/workflows/` | PR checks, main publish, security scans (§12) |
| `.devcontainer/` | Dev container: Node 26, Postgres+PostGIS, Redis, Grafana LGTM |

## 1. Runtime architecture

Two processes run from one image and one codebase:

- **API** (`node dist/main.js`): NestJS 12 on Express, Node 26.13.1, TypeScript 6, global prefix `/v1`.
- **Worker** (`node dist/worker.js`): a Nest application context with three BullMQ workers: `system` (ping), `scheduled` (cron jobs) and `notifications` (delayed delivery).

Both use PostgreSQL 18 (Sequelize 6) and Redis. Redis holds OTPs, rate-limit counters and BullMQ queues, all under `REDIS_PREFIX` (default `whistleup:`). Files go to S3-compatible storage (MinIO locally) through presigned URLs. Both send traces, logs and metrics over OTLP when an endpoint is set (§10).

## 2. Request pipeline

In order, for every request:

1. `securityHeaders()`: `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, CSP `default-src 'none'` (relaxed under `/docs`), HSTS in production, `Cache-Control: no-store` except `/files/`.
2. `requestLogger()`: assigns or accepts `X-Request-Id` (max 64 chars), sets it on the request's trace span, and logs one access line on finish (invite tokens redacted, no query string).
3. CORS: origins from `CORS_ORIGINS`; exposes `X-Request-Id` and `Idempotent-Replayed`.
4. Global guards: `AuthGuard`, then `RolesGuard`, then `RateLimitGuard`.
5. `IdempotencyInterceptor` on routes marked `@Idempotent()`.
6. Controller: Zod `parse()` of body and query, then the service.
7. `ProblemFilter`: every error becomes `application/problem+json` with `type`, `title`, `status`, `detail`, `code`, optional `errors[]` and `requestId`. A 5xx records the exception on the request span.

## 3. Modules

242 routes across 29 modules.

| Module | Routes | Covers |
| --- | --- | --- |
| matches | 90 | Friendlies, rallies, scorers, competitions, fixtures, selectors, sessions, teams, volleyball scoring and tournaments |
| payments | 19 | Orders, payment webhook, AutoPay mandates, invoices, refunds, weekly payouts, statements |
| academies | 14 | Academy setup, phone invites, membership, academy payouts |
| admin | 9 | User search and suspend, config, verification queues |
| coach | 9 | Coach profile, sports, KYC, payout account |
| me, players, teens | 8 each | Account, personas, devices, children, teen consent |
| reviews | 7 | Reviews and reports |
| batches, chat | 6 each | Batches and sessions; coach chat |
| attendance, coach-dashboard, reference, search, student | 5 each | QR attendance, coach home, cities and sports, search, student home |
| auth, enrolments, notifications, venues | 4 each | OTP login; enrolments and waitlist; inbox and preferences; venues |
| assessments, bookings, slots | 3 each | Skill assessments and badges; trials and 1-on-1 bookings; coach slots |
| docs, webhooks | 2 each | Spec and docs UI; KYC webhook |
| dpdp, health, schedule, scores | 1 each | Data export and deletion; `/healthz`; schedule; leaderboards |

## 4. Authentication and authorization

See `docs/AUTH_API.md` for the endpoints.

- Login is phone OTP only (Indian mobile numbers, stored as E.164 `+91…`). A first login creates the user.
- Access token: HS256 JWT, 15 minutes, `iss: kv-api`, `sub` = user id, `sid` = session id.
- Refresh token: 48 random bytes, 30 days, stored as a SHA-256 hash in `refresh_tokens`. Each one works once. Reusing a revoked one revokes every session of that user.
- `AuthGuard` loads the user and roles from the database on every request, so suspension and deletion take effect at once.
- Roles: `STUDENT`, `PARENT`, `COACH`, `ACADEMY_ADMIN`, `PLATFORM_ADMIN`, `SELECTOR`. `X-Active-Role` picks one of the caller's roles for that request.
- Teen accounts: `age_status` is `ADULT`, `TEEN_PENDING`, `TEEN_ACTIVE` or `TEEN_SUSPENDED`. Pending and suspended teens get `403 CONSENT_REQUIRED` outside onboarding routes; all teens get `403 TEEN_RESTRICTED` on payment and adult sign-up routes.

## 5. Rate limiting

`RateLimitGuard` counts in Redis per user (`u:<id>`) or per IP when anonymous.

| Rule | Limit |
| --- | --- |
| Global, signed in | 600 requests per 60 s |
| Global, anonymous | 6,000 requests per 60 s per IP |
| Per route | `@RateLimit(limit, windowSec)`, e.g. payment orders 30 per 60 s |
| OTP send | 3 per number and 30 per IP per 15 min |
| OTP verify | 5 attempts per code; 60 per IP per 15 min |

`RATE_LIMIT_DISABLED` and `OTP_RATE_LIMIT_DISABLED` work only with mock adapters outside production.

## 6. Data layer

- PostgreSQL 18 with PostGIS; Sequelize 6 with sequelize-typescript; 85 models (`payout_items` is written with SQL).
- One starting migration, which builds the schema the 20 earlier Prisma migrations built, then one per change. See `src/database/README.md`.
- Ids are UUIDv7. Timestamps are `timestamptz`.
- State columns use Postgres enums or `text` with `CHECK` constraints.
- Users are soft-deleted (`deleted_at`) and anonymised by the purge job; other rows change `status`.
- Concurrency: seat counting locks the batch row `FOR UPDATE`; refunds and payouts claim rows by conditional `updateMany` on status.
- Settings: `app_config` key-value rows, read through `AppConfig` with a 5-minute cache.

## 7. Background jobs

All cron patterns are in Asia/Kolkata. Registered in `src/jobs/registry.ts` and upserted as BullMQ job schedulers when the worker starts.

The planned schedule is in [AGENTS-BE.md §6](../../kv-kit/spec/AGENTS-BE.md). Three times differ as built: `renewals` runs at 09:00 (plan 08:00), `player-ratings` at 02:00 (plan 02:30) and `badges` at 02:30 (plan 03:00). `src/jobs/registry.ts` is what runs.

| Job | Schedule (IST) | Does |
| --- | --- | --- |
| expire-holds | every minute | Releases booking holds past 10 minutes |
| expire-enrolments | every minute | Expires holds and offers, closes stopped renewals, hands seats to the waitlist |
| refunds | every minute | Sends approved refunds to the gateway; escalates coach requests after 48 h |
| session-reminders | every 5 min | Reminder 2 h before each session, respecting quiet hours |
| complete-sessions | every 15 min | Marks ended sessions complete |
| match-auto-confirm | every 15 min | Confirms match results unanswered for 48 h |
| parent-invite-expiry | every 15 min | Expires teen parent invites after 48 h |
| review-prompts | hourly | Prompts reviews when due |
| generate-sessions | 01:00 daily | Creates upcoming sessions for active batches |
| coach-scores | 02:00 daily | Recomputes coach scores (BR-20) |
| player-ratings | 02:00 daily | Recomputes player ratings (BR-22) |
| badges | 02:30 daily | Awards badges (BR-48) |
| dpdp-purge | 03:30 daily | Anonymises data 30 days after deletion or consent withdrawal |
| teen-birthdays | 06:15 daily | Prompts parents at 13; converts teens to adults at 18 |
| renewals | 09:00 daily | Charges AutoPay mandates for due renewals |
| payouts | Fri 06:00 | Builds the weekly coach and academy payouts (BR-39) |
| leaderboard-snapshots | Mon 00:00 | Snapshots leaderboards (BR-23) |

## 8. Payments

See `docs/payments.md`. In short: orders through `PAYMENT_GATEWAY`, the signed webhook confirms capture, commission is taken at capture (BR-37), refunds and weekly payouts go back through the gateway, and invoice and statement PDFs are served by signed links.

## 8a. External providers

`src/provider/provider.module.ts` picks the implementation by `ADAPTER_MODE`. Live adapters use Node's `fetch` with a timeout.

| Port | Mock (tests, seeds, local dev) | Live (default) | On failure |
| --- | --- | --- | --- |
| `OTP_SENDER` | Code `123456`, kept in memory | Gupshup SMS with the DLT OTP template | `503` to the caller |
| `SMS_SENDER` | Outbox in memory | Gupshup SMS | Logged; never thrown |
| `WHATSAPP_SENDER` | Outbox in memory | Meta Cloud API template message (`templateName`, text as `{{1}}`), opted-in users only | Logged; skipped until configured |
| `PUSH_SENDER` | Outbox in memory | Expo push, batches of 100, deep link in `data` | Logged with counts (incl. `DeviceNotRegistered`); never thrown |
| `STORAGE` | Local presigner | S3 | |
| `PAYMENT_GATEWAY` | HMAC-signed mock with `/_dev` routes | Cashfree: orders (checkout session), payment webhook, refunds, bank (BAV Sync V2) and UPI penny-drop, beneficiaries, payouts and payout webhook (`src/provider/payment/cashfree/`) | 503 to the caller; an ambiguous payout stays in flight until its webhook |
| `KYC_PROVIDER` | Mock | Mock (OQ-3 open) | |

`ADAPTER_MODE` defaults to `live`. Tests force `mock` (`test/support/env.ts`), seeds default to `mock`, and local dev without provider keys sets `ADAPTER_MODE=mock`.

UPI AutoPay is mock-only: with Cashfree, `enableAutopay` returns 422 until the in-app mandate authorisation (Cashfree Subscriptions, `subscription_session_id`) exists in kv-app and kv-api.

Not done yet: removing device tokens Expo reports as `DeviceNotRegistered`, Gupshup delivery reports, and WhatsApp template approval (each `templateName` must exist in WhatsApp Manager).

## 9. Error handling

- One format: RFC 9457 problem+json, `type: https://api.whistleup.in/problems/<code>`.
- `code` is one of the `ErrorCode` values in `src/common/problem.ts`, mirrored in the spec.
- Validation errors carry `errors: [{ field, message }]`.
- 500s always say "Unexpected error"; the stack goes to the log.

## 10. Logging and monitoring

OpenTelemetry for traces, logs and metrics, exported over OTLP, the same approach as pb-api. Any OTLP backend works: Grafana Cloud in production, `grafana/otel-lgtm` in the dev container. Nothing is exported unless `OTEL_EXPORTER_OTLP_ENDPOINT` (or an `OTEL_*_EXPORTER`) is set, so tests and plain local runs export nothing.

| Signal | Source | Code |
| --- | --- | --- |
| Logs | Winston: JSON lines on stdout in production, readable lines in development; every line carries `trace_id` and `span_id` inside a request or job; the same records go out over OTLP | `src/common/logger.ts` |
| Access log | One line per request: request id, method, path, status, duration. Health checks at debug | `src/common/request-id.ts` |
| Traces | Auto-instrumented HTTP, Express, NestJS, ioredis and pg; one span per BullMQ job | `src/telemetry/instrumentation.ts`, `src/telemetry/jobs.ts` |
| Metrics | `http.server.request.duration` (by route and status), Node.js runtime, `whistleup.job.duration` (by queue, job, outcome), `whistleup.queue.jobs` (by queue and state) | same |
| Errors | 5xx responses record the exception on the request span; failed jobs mark their span and log the stack | `src/common/problem.ts`, `src/telemetry/jobs.ts` |
| Health | `GET /v1/healthz`: Postgres and Redis, `ok` or `degraded` (not traced) | `src/modules/health` |

The API reports as `kv-api` and the worker as `whistleup-worker`; `service.version` is `APP_VERSION` (the commit SHA in published images).

**Personal data stays on the server:**
- No request bodies or query strings in logs. Invite tokens in paths (`/parents/invites/:token`, `/match-invites/:token`) are replaced with `[REDACTED]`.
- On spans, URL attributes pass through `RedactingSpanProcessor` before export: invite tokens, `sig`, `token`, `otp`, `code`, `phone` and `q` values are redacted, whichever instrumentation set them.
- Redis spans carry the command name only, because keys hold phone numbers (`otp:<phone>`). Redis spans are only made inside a request or job, so BullMQ polling isn't traced.
- Postgres spans carry the SQL with every value replaced by `?` (`src/common/sql-redact.ts`). The debug log does the same. Job spans never record job data.

**Not covered yet:** Database connection-pool metrics, and alerting rules and dashboards, which belong with the production Grafana setup.

## 11. Environment variables

| Variable | Default | Notes |
| --- | --- | --- |
| `NODE_ENV` | `development` | `production` turns on HSTS and the config guard |
| `PORT` | `3200` | |
| `PUBLIC_BASE_URL` | `http://localhost:PORT` | Base for signed file links |
| `DATABASE_URL` | none | Postgres connection string |
| `REDIS_URL` | `redis://localhost:6379` | |
| `REDIS_PREFIX` | `whistleup:` | Tests use `whistleuptest:` |
| `JWT_SECRET` | dev value | Production: 32+ chars, not the dev value |
| `ADAPTER_MODE` | `live` | `mock` for tests (forced), seeds (default) and local dev without provider keys; production refuses `mock` |
| `S3_ENDPOINT`, `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY`, `S3_SECRET_KEY` | MinIO dev values | |
| `PAYMENT_WEBHOOK_SECRET` | `mock-payment-secret` | Mock gateway only |
| `CASHFREE_ENV` | `sandbox` | `production` (or `live`) switches every Cashfree base URL |
| `CASHFREE_APP_ID`, `CASHFREE_SECRET_KEY` | empty | Payments (orders, refunds, webhook); required in production |
| `CASHFREE_PAYOUT_CLIENT_ID`, `CASHFREE_PAYOUT_CLIENT_SECRET` | empty | Payouts and beneficiaries; required in production |
| `CASHFREE_VERIFICATION_CLIENT_ID`, `CASHFREE_VERIFICATION_CLIENT_SECRET` | empty | Bank and UPI penny-drop; required in production |
| `CASHFREE_WEBHOOK_SECRET`, `CASHFREE_PAYOUT_WEBHOOK_SECRET` | the matching secret key | Webhook signature secrets |
| `CASHFREE_API_VERSION`, `CASHFREE_PAYOUT_API_VERSION`, `CASHFREE_TIMEOUT` | `2026-01-01`, `2024-01-01`, 30000 ms | |
| `CASHFREE_RETURN_URL`, `CASHFREE_NOTIFY_URL` | empty | Checkout return URL (`{order_id}` allowed); webhook URL override |
| `GUPSHUP_USERNAME`, `GUPSHUP_PASSWORD` | empty | OTP and SMS in live mode; required in production |
| `GUPSHUP_BASE_URL`, `GUPSHUP_API_VERSION`, `GUPSHUP_TIMEOUT` | Gupshup Enterprise, `1.1`, 30000 ms | |
| `OTP_SMS_TEMPLATE` | built-in text | Must match the DLT-registered OTP template; `{code}` is replaced |
| `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID` | empty | WhatsApp sending is skipped until both are set |
| `WHATSAPP_TEMPLATE_LANGUAGE`, `WHATSAPP_GRAPH_API_VERSION`, `WHATSAPP_TIMEOUT` | `en`, `v23.0`, 10000 ms | |
| `EXPO_ACCESS_TOKEN`, `EXPO_PUSH_URL`, `EXPO_PUSH_TIMEOUT` | empty, Expo endpoint, 10000 ms | Token only with Enhanced push security |
| `PUSH_NOTIFICATIONS_ENABLED` | `true` | `false` skips push (the inbox still records it) |
| `KYC_API_KEY` | empty | Reserved: KYC (OQ-3) is mock only |
| `CORS_ORIGINS` | empty | Comma-separated; required in production |
| `RATE_LIMIT_DISABLED`, `OTP_RATE_LIMIT_DISABLED` | `false` | Mock mode only |
| `AUTH_IP_LIMIT_MULTIPLIER` | `1` | Raises per-IP OTP limits for CI behind one NAT |
| `OPENAPI_PATH` | auto | Overrides where tests find `openapi.yaml` |
| `LOG_LEVEL` | `info` (`warn` in tests) | `error`, `warn`, `info`, `debug` |
| `LOG_FORMAT` | `json` in production, else `pretty` | |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | empty (telemetry off) | OTLP/HTTP base URL, e.g. the Grafana Cloud gateway |
| `OTEL_EXPORTER_OTLP_HEADERS` | empty | e.g. `Authorization=Basic <base64(instanceId:token)>` |
| `OTEL_SERVICE_NAME` | `kv-api` / `whistleup-worker` | |
| `OTEL_TRACES_SAMPLER`, `OTEL_TRACES_SAMPLER_ARG` | always on | e.g. `parentbased_traceidratio`, `0.2` |
| `OTEL_TRACES_EXPORTER`, `OTEL_LOGS_EXPORTER`, `OTEL_METRICS_EXPORTER` | `otlp` | `otlp`, `console` or `none` per signal |
| `OTEL_SDK_DISABLED` | `false` | `true` turns telemetry off |
| `APP_VERSION` | `unknown` | Set by the image build (commit SHA) |

## 12. CI and deployment

GitHub Actions, all actions pinned to commit SHAs. Node version from `.nvmrc` (26.13.1); pnpm from `packageManager` (`pnpm/action-setup`), installed with `--frozen-lockfile`.

| Workflow | Runs on | Does |
| --- | --- | --- |
| `pr.yml` | Every PR | Lint, Prettier check, type-check (src, test, seed), build, full test suite with the coverage threshold on Postgres+PostGIS and Redis (coverage on the run summary); builds the image, runs migrations from it twice, boots API and worker in production mode, checks that the API shuts down gracefully on `SIGTERM`, and that exported telemetry carries no phone numbers, tokens or signatures |
| `ci.yml` | Push to `main` | Same checks and coverage gate, then publishes `ghcr.io/<repo>:<sha>` and `:latest` |
| `gitleaks.yml` | PRs, `main` | Secret scan of the full history (`.gitleaks.toml`) |
| `semgrep.yml` | PRs, `main`, Mondays 03:00 UTC | SAST: TypeScript, Node.js, OWASP Top 10 rules |
| `zap.yml` | PRs, `main`, Mondays 04:00 UTC | OWASP ZAP passive baseline scan of the running API (`.zap/rules.tsv`) |

**Git hooks** (husky, installed by `pnpm install --frozen-lockfile` outside CI and production):

| Hook | Runs |
| --- | --- |
| pre-commit | gitleaks on the staged changes (skipped with a note if gitleaks isn't installed), then lint-staged: Prettier and `eslint --fix` on staged `.ts`, Prettier on staged JSON and YAML |
| pre-push | `pnpm lint`, `pnpm format:check`, `tsc --noEmit` (tests need Postgres and Redis, so they stay in CI) |

**Coverage:** `pnpm test:cov` enforces `coverageThreshold` in `jest.config.js`: statements 92, branches 79, functions 92, lines 94 (%), just under the 92.9 / 80.0 / 92.7 / 95.0 measured on 2026-12-14. Raise it as coverage grows; never lower it to make a change pass. `main.ts`, `worker.ts`, `telemetry/start-*.ts` and `*.module.ts` are excluded: the image boot test covers them.

First run, on `main` at 12a0640 (2026-12-14): `ci.yml` (checks and image publish), `semgrep.yml`, `zap.yml` and `gitleaks.yml` passed (gitleaks after the `GITLEAKS_LICENSE` secret was added; a repo owned by an organisation needs it). `pr.yml` runs on the first pull request.

The image carries a copy of the contract at `spec/api/openapi.yaml` for CI and `/v1/docs`. Refresh it with `pnpm spec:sync` whenever `kv-kit/spec/api/openapi.yaml` changes.

**Image** (three stages, as pb-api): `prod-deps` installs production dependencies only; `build` compiles; the runtime stage holds only production `node_modules`, `dist`, `src/database/` (migrations and their runner) and `spec/`, with no pnpm or dev tools, and runs as the unprivileged `node` user. One image, three commands:

| Use | Command |
| --- | --- |
| API (default) | `node dist/main.js` (Node is PID 1 and receives `SIGTERM`) |
| Worker | `node dist/worker.js` |
| Migrations | `node src/database/scripts/run-migrations.js` |

**Migrations never run on container start.** They run once per release, as their own step, before the new containers start: the `migrate` service in `docker-compose.yml` (api and worker wait for it to succeed), the image job in `pr.yml`, and the deploy step in production. The PR image job checks that the runtime image holds no dev dependencies or pnpm and that its start command is `node dist/main.js`.

Deployment is not set up. A deploy job belongs in `ci.yml` after `publish-image` once the production target is chosen: run the migration command from the new image, then replace the API and worker containers.

## 13. Not built yet

- Live payment gateway (OQ-2) and KYC provider (OQ-3). See [OPEN_QUESTIONS.md](../../kv-kit/coordination/OPEN_QUESTIONS.md).
- Deploy job, infrastructure as code and a deployment runbook.
- Database connection-pool metrics; production dashboards and alerts.
