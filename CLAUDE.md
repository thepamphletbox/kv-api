# WhistleUp: conventions for AI-assisted development (kv-api)

This is the **kv-api** repo: the NestJS backend for WhistleUp. Its clients live in `kv-app`. Requirements and project records live in **kv-kit** (`../kv-kit`), beside this repo. kv-api's own docs describe how the code works and link to kv-kit for what the product must do.

Read `docs/TDD.md` before structural changes. This file lists the rules that must never be broken without saying so.

## Where documentation lives

| Need | Read | Path |
| --- | --- | --- |
| Business rules (BR-), stories (US-), roles, state machines, notifications, NFRs | PRD | `../kv-kit/spec/docs/PRD.md` |
| Business case and phases (background) | BRD | `../kv-kit/spec/docs/BRD.md` |
| API contract: paths, schemas, error codes | OpenAPI 3.1 | `../kv-kit/spec/api/openapi.yaml` |
| Reference DDL | Schema | `../kv-kit/spec/db/schema.sql` |
| Seed data and business-rule test cases | Seeds | `../kv-kit/spec/seed/*.json` |
| Backend stack, non-negotiables, jobs, adapters | Backend guide | `../kv-kit/spec/AGENTS-BE.md` |
| Tickets and build order | Backlog | `../kv-kit/spec/BACKLOG.md` |
| Phase 2 specs (tournaments, volleyball, U18 onboarding) | Phase 2 | `../kv-kit/spec/phase2/*.md` |
| Settled questions (D-##) | Decisions | `../kv-kit/coordination/DECISIONS.md` |
| Contract changes (CC-##) | Contract log | `../kv-kit/coordination/CONTRACT-CHANGES.md` |
| Open questions (OQ-#) | Open questions | `../kv-kit/coordination/OPEN_QUESTIONS.md` |
| Progress and gate results | Status | `../kv-kit/coordination/STATUS.md` |

When documents disagree: `openapi.yaml` (fields) → `PRD.md` (behaviour) → `screens.html` (visuals) → `BRD.md` (intent).

kv-kit's `spec/` is read-only from here, except `openapi.yaml` for contract changes, which are logged in `CONTRACT-CHANGES.md` in the same step. New decisions go in `DECISIONS.md` as `D-## · topic · decision · by BE`; new assumptions go in `OPEN_QUESTIONS.md`. Don't copy kv-kit text into kv-api docs: link to it.

## Non-negotiable rules

- **The OpenAPI file is the contract.** Every route, request field, response shape and error code comes from `../kv-kit/spec/api/openapi.yaml`. Integration tests check responses against it with `expectContract` and `expectProblem` (`test/support/contract.ts`). Never add or change a response field without the spec changing first.
- **Errors are problem+json.** Throw `AppError(code, detail, status?, errors?)` (`src/common/problem.ts`). Every code is in the `ErrorCode` union and in the spec. Never return a hand-built error body, and never leak a 500's message.
- **Money is integer paise.** Use `src/common/money.ts` (`pctOf`, `assertPaise`, `formatInr`). Round once, at the last step. Never use floats for amounts.
- **Time comes from `Clock`.** Never call `new Date()` or `Date.now()` for business logic. Inject `Clock` so tests can freeze it. Local days, weekdays and ages are IST (`istDate`, `istWeekday`, `ageOn`). Cron patterns are IST.
- **Ids are UUIDv7 from `newId()`.** Seeders use `uuidV5` for stable ids.
- **Validate with Zod at the controller.** Controllers take `@Body() body: unknown` and call `parse(schema, body)` (`src/common/validation.ts`). There is no global `ValidationPipe`.
- **Money, bookings, attendance and assessments are idempotent.** Mark such POSTs `@Idempotent()`. The client then must send `Idempotency-Key`. Same key and body replays the stored response; same key with a different body is `409 CONFLICT`.
- **The payment webhook is the only source of payment truth.** An order becomes paid only through `POST /webhooks/payments` (signature-verified, raw body). `/_dev/*` routes simulate the webhook and return 404 unless `ADAPTER_MODE=mock` and not production.
- **Vendors sit behind providers.** Code calls the interfaces in `src/provider/*` (pb-api's layout; kv-kit's AGENTS-BE §3 calls this folder `adapters/`) (`OTP_SENDER`, `PAYMENT_GATEWAY`, `KYC_PROVIDER`, `STORAGE`, `PUSH_SENDER`, `SMS_SENDER`, `WHATSAPP_SENDER`), never a vendor SDK. `ADAPTER_MODE=live` is the default: Gupshup (OTP, SMS), the Meta WhatsApp Cloud API, Expo push and S3 (ported from pb-api) and Cashfree for payments (`src/provider/payment/cashfree/`). Mocks (OTP `123456`, HMAC mock gateway) are for tests (forced by `test/support/env.ts`), seeds (default) and local dev with `ADAPTER_MODE=mock`; never add a mock fallback in live mode. Live senders log failures and never throw into the caller, except OTP (503). Never log a phone number, account number, UPI id, token or message body. KYC (OQ-3) is still mock only, and UPI AutoPay is mock only until the in-app mandate authorisation exists.
- **Authorization is in guards, not controllers.** The global `AuthGuard` checks the bearer JWT and loads roles from the database on every request. `@Roles(...)` is enforced by `RolesGuard`. `X-Active-Role` narrows the caller to one of their roles. `@Public()` opts a route out.
- **Teen accounts are consent-gated on the server** (D-203 to D-208). Under 13: nothing is stored. A `TEEN_PENDING` or `TEEN_SUSPENDED` account reaches only the endpoints in `teenPendingAllowed`. No teen may pay, use AutoPay, request refunds, or sign up as coach, academy or selector (`teenBlocked`). Never add a route that bypasses `AuthGuard` for these checks.
- **Personal data follows DPDP.** Deletion requests and consent withdrawal stop AutoPay and enrolments at once. The `dpdp-purge` job anonymises after 30 days. Invoices and payments stay for tax law; the account loses its identifiers. Never log bodies, phone numbers, names or tokens (`requestLogger` logs method, path, status, time and request id only).
- **Log through `src/common/logger.ts`, never `console.*`.** Use `contextLogger('Name')` or Nest's `Logger`; both carry trace ids. New URL secrets (a token in a path, a signed query parameter) must be added to `src/telemetry/redact.ts`, and Redis spans stay command-name only. Telemetry is configured only by `OTEL_*` variables (docs/TDD.md §10).
- **Production refuses unsafe config.** `assertProductionConfig()` (`src/setup.ts`) stops boot on a weak `JWT_SECRET`, the default webhook secret, mock adapters or missing `CORS_ORIGINS`. Keep it that way when adding secrets.

## Architecture

- `src/modules/*`: one module per OpenAPI tag. Controllers are thin; services hold the flow.
- `src/domain/*`: pure business rules (pricing, refunds, payouts, eligibility, scoring, Elo, volleyball engine). No Nest, no Sequelize, no clock reads. Unit tests sit next to each file (`*.spec.ts`).
- `src/common/*`: cross-cutting pieces (auth, problem, idempotency, rate limit, clock, money, ids, pagination, config, logger). See `src/common/README.md`.
- `src/telemetry/*`: OpenTelemetry start-up (`start-api.ts` / `start-worker.ts` must stay the first import of `main.ts` / `worker.ts`), URL redaction, job spans and metrics. See docs/TDD.md §10.
- `src/jobs/registry.ts`: every scheduled job, its IST cron and the service method it runs. `src/worker.ts` runs them in a separate process on BullMQ. Never use in-process timers or `@nestjs/schedule`.
- `src/common/hooks.ts`: a small in-process event bus (`batch.closed`, `booking.cancelled`, `account.deletion_requested`, `consent.withdrawn`). Use it to avoid circular module imports.
- Seat counting locks the batch row (`SELECT ... FOR UPDATE`) inside the transaction (BR-19). Keep that for any new seat or slot path.
- Business settings live in the `app_config` table (seeded from `seed/config.json`), read through `AppConfig` with a 5-minute cache. Don't hard-code a value that is a setting.

## Database

- PostgreSQL 18 with PostGIS, through Sequelize 6 and sequelize-typescript, as pb-api. `src/database/migrations/` is the source of truth; `src/models/` describes it. See `src/database/README.md`.
- **Every schema change is a new migration**: `pnpm migration:create <short-name>`. Never edit one that exists. Then `pnpm migration:run` and update the model in `src/models/`.
- Every migration has a `down` for local use; a release only goes forward. Write them additive, with backfills in the same file.
- **Pass `transaction: tx` to every query inside a `sequelize.transaction(async (tx) => …)`**, helpers included. The tests fail a query that doesn't (`test/support/transaction-guard.ts`).
- `undefined` in a `where` throws in Sequelize: spread optional filters in (`...(q.status ? { status: q.status } : {})`).
- `update`, `destroy` and `upsert` can't filter on a joined table: look up the ids first.

## Commits and tests

- Commit subjects start with the ticket id from `../kv-kit/spec/BACKLOG.md` or the Phase 2 specs (`BE-42:`, `VB-BE-30/31:`, `U-BE-04:`) and say what changed. Cite rules and decisions by id (`BR-39`, `D-203`, `CC-42`) rather than restating them.
- Domain rules must reproduce `../kv-kit/spec/seed/business-rule-test-cases.json` exactly (AGENTS-BE §5).
- `pnpm test` runs unit and integration tests against a real Postgres and Redis (`whistleup_test`, Redis prefix `whistleuptest:`). Tests skip type checks, so also run `pnpm typecheck`. Run `pnpm lint` and `pnpm build` before pushing; the PR workflow runs these, `pnpm format:check` and the tests with the coverage threshold (`jest.config.js`), plus gitleaks, Semgrep (fails on any finding) and ZAP.
- Hooks: pre-commit formats and lints staged files and scans them with gitleaks; pre-push runs lint, format check and type-check. Don't bypass them with `--no-verify`.
- Coverage must not drop below the threshold. Add tests with new code; never lower the threshold to make a change pass.
- When the contract changes in kv-kit, run `pnpm spec:sync` and commit `spec/api/openapi.yaml`: CI and the image use that copy.
- Node 26.13.1 everywhere (`.nvmrc`, `engines`, Dockerfile, dev container). Change all four together.
- pnpm only (`packageManager: pnpm@10.34.9`, `pnpm-lock.yaml`); never commit a `package-lock.json`. pnpm doesn't hoist: import only packages listed in `package.json`. A dependency that needs install scripts must be added to `pnpm.onlyBuiltDependencies`.
- Keep framework and tooling majors in step with pb-api (NestJS 12, TypeScript 6, Jest 30, ESLint 10). NestJS 12 is ESM-only: the app loads it through Node's `require(esm)`, and Jest through `test/support/esm-to-cjs.transformer.js`. TypeScript 6 needs `types` listed in `tsconfig.json` and rejects deprecated options such as `baseUrl`.
- Integration tests build the real app (`createTestApp`) and log in through OTP `123456`. Freeze the clock when a test depends on the date or weekday.
- Test phone numbers are random; `9000000xxx` numbers belong to demo seeds and `97xxxxxxxx` to journey tests (`seed:clean-e2e`).
