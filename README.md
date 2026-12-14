# kv-api: KhelVeer Phase 1 backend

NestJS 11 + TypeScript (strict) on Node 26.13.1, PostgreSQL 16 (Prisma 6), Redis (BullMQ, rate limits, OTP), S3-compatible storage,
OpenTelemetry (traces, logs, metrics over OTLP). External services are mock adapters when `ADAPTER_MODE=mock` (default): OTP is always `123456`.
Requirements live in [kv-kit](../kv-kit/spec/README.md), beside this repo.

## Run locally
Or use the dev container (next section), which does all of this for you.

0. Node 26.13.1 (`nvm use` reads `.nvmrc`).
1. Start the infra from kv-kit: `cd ../kv-kit && docker compose up -d` (postgres :5544, redis :6390; passwords in kv-kit's `.env`).
2. `cp .env.example .env` and fill `DATABASE_URL`, `REDIS_URL` from kv-kit's `.env` values.
3. `npm ci && npx prisma generate && npx prisma migrate deploy`
4. `npm run seed:ref` (sports, skills, badges, config, cities), then `npm run seed:admin` (PLATFORM_ADMIN demo login 9000000009, OTP 123456). `npm run seed:demo` loads the PRD section 16 demo data (60 coaches, 80 batches, 300 players, 90 days of history; run once per database, re-runs are skipped; reset the DB to reseed). Demo logins (OTP 123456): student 9000000001 (Sneha Menon), parent 9000000002 (Ananya and Kabir), coach 9000000003 (Ravi Kumar, volleyball), academy owner 9000000006, admin 9000000009; fresh student 9000000004 and fresh coach 9000000005. `npm run seed:phase2` and `npm run seed:volleyball` add match and tournament data and print their logins.
5. `npm run start:dev` (API on :3200, docs at `/v1/docs`) and `npm run worker` (BullMQ worker, after `npm run build`).

## Dev container
Open the folder in VS Code and choose **Reopen in Container** (Dev Containers extension). It starts Node 26, Postgres+PostGIS 16, Redis 7 and a local Grafana stack (traces, logs, metrics on port 3000), then runs `.devcontainer/setup.sh`: `npm ci`, Prisma client, migrations, `seed:ref`, `seed:admin` and gitleaks. Start the API with `npm run start:dev` (port 3200 is forwarded). The container sets its own `DATABASE_URL` and `REDIS_URL`, publishes no host ports (no clash with kv-kit's stack on 5544/6390), and keeps its Linux `node_modules` in a volume so the host's copy is untouched. Keep `kv-kit` beside `kv-api`: the parent folder is mounted so `../kv-kit` resolves.

## Tests
`npm test` runs unit + integration tests (391 today); `npm run test:cov` adds coverage and fails below the threshold in `jest.config.js`. Integration tests use their own database `khelveer_test` (created and migrated
automatically) and the Redis prefix `kvtest:`; no setup needed beyond the running infra. Tests don't type-check (ts-jest
`diagnostics: false`), so also run `npx tsc --noEmit -p tsconfig.json`.
Contract tests validate responses against the OpenAPI contract (`test/support/contract.ts`): `../kv-kit/spec/api/openapi.yaml` when
kv-kit sits beside this repo, else the copy in `spec/api/openapi.yaml` (CI and the image use the copy). Refresh the copy with
`npm run spec:sync` whenever the contract changes; override the file with `OPENAPI_PATH`.

## Git hooks and formatting
`npm ci` installs husky hooks. Pre-commit: gitleaks on staged changes (install with `brew install gitleaks`), then Prettier and
ESLint on staged files. Pre-push: lint, `npm run format:check` and the type-check. Format everything with `npm run format`.

## CI
GitHub Actions (`.github/workflows/`): every PR runs lint, Prettier check, type-check, build, the full suite with the coverage gate, and an image build-and-boot test;
`main` publishes the image to `ghcr.io/thepamphletbox/kv-api`; gitleaks, Semgrep and ZAP scan PRs, `main` and weekly. gitleaks uses the
`GITLEAKS_LICENSE` secret (required for organisation repos). Details: [docs/TDD.md](docs/TDD.md) §12.

## Observability
Logs go through Winston (`src/common/logger.ts`): JSON in production, readable locally, with trace ids. Set
`OTEL_EXPORTER_OTLP_ENDPOINT` (and `OTEL_EXPORTER_OTLP_HEADERS` for Grafana Cloud) to export traces, logs and metrics; nothing is
exported otherwise. Tokens, signatures and phone numbers are redacted before export. Details: [docs/TDD.md](docs/TDD.md) §10.

## Layout
`src/common` (clock, money, problem+json, auth guards, idempotency, pagination, logger), `src/telemetry` (OpenTelemetry, redaction,
job metrics), `src/adapters` (interfaces + mocks), `src/modules/*` (one per OpenAPI tag), `src/domain` (pure business rules),
`src/jobs`, `prisma/` (migrations; see [prisma/README.md](prisma/README.md)), `seed/` (loaders plus copies of kv-kit's
`spec/seed/*.json` in `seed/data`; re-copy when the spec changes), `spec/` (copy of the API contract), `.devcontainer/`, `.github/workflows/`.

## Docs
Requirements and project records are in kv-kit, beside this repo:
- [PRD](../kv-kit/spec/docs/PRD.md) and [BRD](../kv-kit/spec/docs/BRD.md): product rules and business case
- [openapi.yaml](../kv-kit/spec/api/openapi.yaml) and [schema.sql](../kv-kit/spec/db/schema.sql): API contract and reference DDL
- [AGENTS-BE.md](../kv-kit/spec/AGENTS-BE.md) and [BACKLOG.md](../kv-kit/spec/BACKLOG.md): backend guide and tickets
- [Phase 2 specs](../kv-kit/spec/phase2/): tournaments, volleyball, U18 onboarding
- [DECISIONS.md](../kv-kit/coordination/DECISIONS.md), [CONTRACT-CHANGES.md](../kv-kit/coordination/CONTRACT-CHANGES.md), [OPEN_QUESTIONS.md](../kv-kit/coordination/OPEN_QUESTIONS.md)

kv-api's own docs describe how the code works:
- [CLAUDE.md](CLAUDE.md): rules for contributors and AI assistants
- [docs/TDD.md](docs/TDD.md): technical design (architecture, modules, auth, jobs, observability, env vars, CI)
- [docs/AUTH_API.md](docs/AUTH_API.md): OTP login, tokens, roles, teen accounts
- [docs/payments.md](docs/payments.md): orders, webhook, refunds, AutoPay, weekly payouts
- [docs/TOOLS_REFERENCE.md](docs/TOOLS_REFERENCE.md): libraries, versions, npm scripts
- [prisma/README.md](prisma/README.md): migrations
- [src/common/README.md](src/common/README.md): guards, decorators, shared helpers, logging
- [docs/tech-parity-vs-pb-api.md](docs/tech-parity-vs-pb-api.md): technology comparison with pb-api
