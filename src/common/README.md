# src/common

Cross-cutting pieces shared by every module. Guards, the filter and the interceptor are registered globally in `src/app.module.ts`.

## Decorators

| Decorator | From | Effect |
| --- | --- | --- |
| `@Public()` | `auth.ts` | Skips `AuthGuard` (login, webhooks, signed file links, health) |
| `@Roles(...roles)` | `auth.ts` | Caller must hold one of the roles (or have it as `X-Active-Role`) |
| `@CurrentUser()` | `auth.ts` | Injects `AuthUser { id, roles, sid, activeRole?, ageStatus? }` |
| `@RateLimit(limit, windowSec, name?)` | `rate-limit.ts` | Tighter per-route limit on top of the global one |
| `@Idempotent()` | `idempotency.ts` | Requires `Idempotency-Key` (8 to 64 chars) and replays the stored response on retry |

## Files

| File | Holds |
| --- | --- |
| `auth.ts` | `AuthGuard` (JWT, roles from DB, `X-Active-Role`, teen consent gates), `RolesGuard` |
| `rate-limit.ts` | `RateLimitGuard`: Redis counters, 600 per minute per user by default |
| `idempotency.ts` | `IdempotencyInterceptor` over the `idempotency_keys` table, 24 h |
| `problem.ts` | `AppError`, the `ErrorCode` list, `ProblemFilter` (problem+json) |
| `validation.ts` | `parse(schema, data)` with Zod; `uuidSchema` |
| `pagination.ts` | Cursor pages: `parsePage`, `buildPage`, `encodeCursor`; limit 1 to 50, default 20 |
| `clock.ts` | `Clock` (freezable in tests) and IST helpers `istDate`, `istWeekday`, `ageOn` |
| `money.ts` | Integer paise helpers: `pctOf`, `assertPaise`, `rupeesToPaise`, `formatInr` |
| `ids.ts` | `newId()` UUIDv7; `uuidV5()` for seeds |
| `app-config.service.ts` | `AppConfig.get(key, fallback)` over `app_config`, cached 5 min |
| `env.ts` | Typed reads of environment variables |
| `hooks.ts` | In-process events: `batch.closed`, `booking.cancelled`, `account.deletion_requested`, `consent.withdrawn`; a failing handler is logged, never thrown |
| `request-id.ts` | `X-Request-Id` (also on the trace span) and the one-line access log; invite tokens redacted |
| `logger.ts` | Winston logger: `logger`, `contextLogger('Name')`, and `WinstonNestLogger` for Nest's `Logger`. JSON in production, trace ids on every line, OTLP export |
| `redis.service.ts` | Redis client; `redis.hit()` for counters |
| `sql-redact.ts` | `stripSqlLiterals`: SQL without its values, for logs and traces |
| `spec-paths.ts` | Finds `openapi.yaml` for the docs route and tests |

## Example

```ts
const body = z.object({ enrolmentId: z.string().uuid(), reason: z.string().max(500).optional() });

@Controller()
export class RefundsController {
  constructor(private readonly refunds: RefundsService) {}

  @Post('refunds') @Idempotent() @HttpCode(201)
  request(@CurrentUser() u: AuthUser, @Body() b: unknown) {
    return this.refunds.request(u, parse(body, b));
  }

  @Get('admin/refunds') @Roles('PLATFORM_ADMIN')
  list(@Query() q: Record<string, any>) {
    return this.refunds.adminList(q);
  }
}
```

In a service, fail with a declared code:

```ts
if (!e) throw new AppError('NOT_FOUND', 'Enrolment not found', 404);
```

A new error code goes in the `ErrorCode` union, in `DEFAULT_STATUS` if it has a fixed status, and in the OpenAPI spec.

## Logging

```ts
import { contextLogger } from '../../common/logger';
const log = contextLogger('Payouts');

log.info('payout batch built', { payouts: created });
log.error('gateway refused payout', { payoutId, stack: (e as Error).stack });
```

Never `console.*`. Never pass request bodies, phone numbers, names, OTPs or tokens; ids are fine. Inside a request or job, the line carries `trace_id` and `span_id`.
