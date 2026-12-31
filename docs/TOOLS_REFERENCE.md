# Tools and official documentation

The libraries and tools kv-api uses, with versions from `package.json` and links to their docs.

## Runtime and language

| Tool | Version | Docs |
| --- | --- | --- |
| Node.js | 26.13.1 (`.nvmrc`, `engines`, Docker `node:26.13.1-alpine`, CI) | https://nodejs.org/docs/latest-v26.x/api/ |
| TypeScript | 6.0 (`npm:@typescript/typescript6`, as in pb-api), `strict: true`, `types: [node, jest]` | https://www.typescriptlang.org/docs/ |
| pnpm | 10.34.9 (`packageManager`; `.npmrc` as pb-api: copy imports, 7-day minimum release age; only Prisma may run install scripts) | https://pnpm.io/ |
| ts-node | 10.9 (seeds) | https://typestrong.org/ts-node/ |

## Framework

| Tool | Version | Used for | Docs |
| --- | --- | --- | --- |
| NestJS core, common, platform-express | 12.6 (ESM-only) | Modules, DI, guards, interceptors, filters | https://docs.nestjs.com/ |
| @nestjs/config | 12.1 | Installed; config is read through `src/common/env.ts` | https://docs.nestjs.com/techniques/configuration |
| Nest CLI (+ schematics) | 12.0 | `nest build` / `nest start` with the default `tsc` builder (`nest-cli.json`, as pb-api) | https://docs.nestjs.com/cli/overview |
| RxJS | 7.8 | Interceptors (idempotency) | https://rxjs.dev/ |

## Validation and contract

| Tool | Version | Used for | Docs |
| --- | --- | --- | --- |
| Zod | 4 | Request validation in controllers (`parse`) | https://zod.dev/ |
| Ajv, ajv-formats | 8.20, 3.0 | Contract tests against `openapi.yaml` (JSON Schema 2020-12) | https://ajv.js.org/ |
| yaml | 2.9 | Reading the OpenAPI file | https://eemeli.org/yaml/ |

## Database

| Tool | Version | Used for | Docs |
| --- | --- | --- | --- |
| PostgreSQL + PostGIS | 18 + 3 (CI image: 3.6) | Main store | https://www.postgresql.org/docs/18/ |
| Prisma (client and CLI) | 6.19 | ORM, `migrate deploy`, `db pull` | https://www.prisma.io/docs |
| pg | 8.23 | Test setup (create and drop the test DB) | https://node-postgres.com/ |

## Cache, queues and jobs

| Tool | Version | Used for | Docs |
| --- | --- | --- | --- |
| Redis | 7 | OTPs, rate limits, webhook de-duplication, queues | https://redis.io/docs/ |
| ioredis | 6.2 | Redis client | https://github.com/redis/ioredis |
| BullMQ | 6.7 | Worker queues and IST cron schedulers | https://docs.bullmq.io/ |

## Storage and providers (`src/provider/`)

| Tool | Version | Used for | Docs |
| --- | --- | --- | --- |
| @aws-sdk/client-s3, s3-request-presigner | 3.1189 | Presigned uploads and downloads (S3, MinIO locally) | https://docs.aws.amazon.com/AWSJavaScriptSDK/v3/latest/ |
| MinIO | local | S3-compatible dev storage | https://min.io/docs/ |
| Payment gateway | Cashfree: Orders, Refunds, Verification (bank and UPI penny-drop), Payouts v2 (live mode; orders, signature and payouts ported from pb-api) | `src/provider/payment/cashfree/` | https://www.cashfree.com/docs/api-reference |
| KYC provider | not chosen (OQ-3) | Mock in every mode | |
| OTP and SMS | Gupshup Enterprise (live mode; ported from pb-api) | `src/provider/otp/live.ts`, `src/provider/sms/gupshup.ts` | https://enterprise.smsgupshup.com/ |
| WhatsApp | Meta WhatsApp Cloud API, template messages (live mode; ported from pb-api) | `src/provider/whatsapp/meta.ts` | https://developers.facebook.com/docs/whatsapp/cloud-api |
| Push | Expo push service (live mode; ported from pb-api; the mobile app uses expo-notifications) | `src/provider/push/expo.ts` | https://docs.expo.dev/push-notifications/sending-notifications/ |

## Observability

| Tool | Version | Used for | Docs |
| --- | --- | --- | --- |
| OpenTelemetry Node SDK, auto-instrumentations | 0.302, 0.84 | Traces, logs and metrics over OTLP | https://opentelemetry.io/docs/languages/js/ |
| @prisma/instrumentation | 6.19 | Prisma query spans | https://www.prisma.io/docs/orm/prisma-client/observability-and-logging/opentelemetry-tracing |
| Winston + @opentelemetry/winston-transport | 3.19, 0.35 | Structured logs, exported over OTLP | https://github.com/winstonjs/winston |
| @opentelemetry/sdk-trace, exporter-trace-otlp-proto / -http | 3.1, 0.302 | Trace exporters built from `OTEL_*` variables, behind the redacting processor | https://opentelemetry.io/docs/languages/js/exporters/ |
| grafana/otel-lgtm | latest (dev container) | Local Grafana, Tempo, Loki, Prometheus | https://github.com/grafana/docker-otel-lgtm |

## Security and auth

| Tool | Version | Used for | Docs |
| --- | --- | --- | --- |
| jsonwebtoken | 9.0 | HS256 access tokens | https://github.com/auth0/node-jsonwebtoken |
| Node `crypto` | built in | OTP and refresh-token hashes, HMAC webhooks and signed links, UUIDv7 | https://nodejs.org/api/crypto.html |

## Testing

| Tool | Version | Used for | Docs |
| --- | --- | --- | --- |
| Jest + ts-jest | 30.5, 29.4 | Unit and integration tests, run in band; NestJS ESM compiled by `test/support/esm-to-cjs.transformer.js` | https://jestjs.io/docs/getting-started |
| @nestjs/testing | 12.6 | Building the app in tests | https://docs.nestjs.com/fundamentals/testing |
| Supertest | 7.3 | HTTP calls in tests | https://github.com/ladjs/supertest |
| @opentelemetry/sdk-metrics, context-async-hooks; winston-transport | 3.1, 4.9 | In-memory exporters and log capture in telemetry and logger tests | https://opentelemetry.io/docs/languages/js/ |

## Code quality

| Tool | Version | Docs |
| --- | --- | --- |
| ESLint + typescript-eslint | 10.17, 8.74 | https://eslint.org/docs/latest/ |
| Prettier | 3.10 (enforced in CI; `.prettierignore` keeps the contract copy and migrations untouched) | https://prettier.io/docs/ |
| husky | 9.1 | https://typicode.github.io/husky/ |
| lint-staged | 17.7 | https://github.com/lint-staged/lint-staged |

## CI and local environment

| Tool | Used for | Docs |
| --- | --- | --- |
| GitHub Actions (`.github/workflows/`) | PR checks, image publish to GHCR on `main`, security scans (see TDD §12) | https://docs.github.com/actions |
| Gitleaks | Secret scanning | https://github.com/gitleaks/gitleaks |
| Semgrep | Static analysis (SAST) | https://semgrep.dev/docs/ |
| OWASP ZAP baseline | Passive dynamic scan (DAST) | https://www.zaproxy.org/docs/docker/baseline-scan/ |
| Docker, Docker Compose | Image build; `api` and `worker` services | https://docs.docker.com/ |
| Dev Containers (`.devcontainer/`) | Node 26 + Postgres/PostGIS + Redis + Grafana LGTM development environment | https://containers.dev/ |

## Scripts

Run with pnpm: `pnpm <script>` (`pnpm test <file>` passes the file to Jest).

Names follow pb-api where the job is the same.

| Script | Does |
| --- | --- |
| `build` | `nest build`: compiles `src/` to `dist/` (`dist/main.js`, `dist/worker.js`); seeds are not compiled |
| `start`, `start:prod` | `nest start` (build, then run); run the built API from `dist/` |
| `start:dev`, `start:debug` | `nest start --watch`; `start:debug` adds the inspector |
| `worker`, `worker:dev` | Run the built worker from `dist/`; `nest start --watch --entryFile worker` |
| `lint`, `lint:fix` | ESLint check (CI); ESLint with `--fix` |
| `typecheck` | `tsc --noEmit` over src, test and seed (CI and pre-push) |
| `format`, `format:check` | Prettier write; Prettier check (CI and pre-push) |
| `test`, `test:watch`, `test:cov` | All tests; watch mode; all tests with coverage and the threshold (CI). One file: `pnpm test test/payments.spec.ts` |
| `test:unit`, `test:e2e` | `src/` specs only; `test/` specs only |
| `migration:create`, `migration:run`, `migration:status` | New numbered migration; apply pending; list status (prisma/README.md) |
| `db:pull`, `prisma:generate` | Pull the schema into `schema.prisma`; regenerate the client |
| `spec:sync` | Copies `../kv-kit/spec/api/openapi.yaml` into `spec/api/` |
| `seed:all` | Everything, in order: `seed:ref`, `seed:admin`, `seed:demo`, `seed:phase2`, `seed:volleyball` (about 2.5 min fresh; re-runs skip existing data) |
| `seed:run` | Base data only: `seed:ref` then `seed:admin` (dev container setup) |
| `seed:ref`, `seed:admin`, `seed:demo`, `seed:phase2`, `seed:volleyball` | Reference data, admin login, demo data sets |
| `seed:clean-e2e` | Removes journey-test residue (`--dry` lists it) |
| `prepare` | Installs the husky hooks (skipped when `NODE_ENV=production` or `CI=true`) |

pb-api scripts with no kv-api equivalent: per-module `test:<area>` (use `pnpm test <file>`), `coverage:check` (the threshold lives in `jest.config.js`), `migration:revert*` and `seed:revert*` (forward-only migrations, idempotent seeds), `tunnel` (no live webhooks yet), and its `reconcile` / `account:delete` CLIs.
