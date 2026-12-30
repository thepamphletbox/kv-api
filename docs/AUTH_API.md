# OTP authentication API

kv-api signs users in with a phone OTP. There are no passwords. Base path: `/v1`.

The contract for these endpoints is the `auth` tag in [openapi.yaml](../../kv-kit/spec/api/openapi.yaml). The role matrix is [PRD.md §4](../../kv-kit/spec/docs/PRD.md); the token design is decision D-05 and the teen rules are D-203 to D-208 in [DECISIONS.md](../../kv-kit/coordination/DECISIONS.md), with the full flow in [ONBOARDING-U18.md](../../kv-kit/spec/phase2/ONBOARDING-U18.md). This page describes what kv-api does.

## Flow

1. `POST /v1/auth/otp` sends a 6-digit code to the phone.
2. `POST /v1/auth/verify` checks the code and returns an access token and a refresh token. A first login creates the account.
3. Send `Authorization: Bearer <accessToken>` on every other call.
4. When the access token expires (15 minutes), `POST /v1/auth/refresh` swaps the refresh token for a new pair.
5. `POST /v1/auth/logout` ends the session.

## Endpoints

### Send OTP

`POST /v1/auth/otp` (public)

```json
{ "phone": "9876543210" }
```

`phone` is a 10-digit Indian mobile number starting 6 to 9.

Response `202`:

```json
{ "resendAfterSeconds": 30 }
```

### Verify OTP

`POST /v1/auth/verify` (public)

```json
{ "phone": "9876543210", "otp": "123456", "deviceId": "optional, up to 200 chars" }
```

Response `200`:

```json
{ "accessToken": "eyJ…", "refreshToken": "…", "expiresIn": 900, "isNewUser": true }
```

`isNewUser` is true while the account has no roles; the client then runs onboarding.

### Refresh

`POST /v1/auth/refresh` (public)

```json
{ "refreshToken": "…" }
```

Response `200`: the same shape as verify. Store the new refresh token; the old one no longer works.

### Logout

`POST /v1/auth/logout` (signed in). Response `204`. Revokes the refresh token of this session.

## Security

| Control | Value |
| --- | --- |
| OTP length and lifetime | 6 digits, 300 s (`app_config` key `OTP`) |
| OTP storage | Redis hash of SHA-256(`phone:code`), compared in constant time |
| Wrong attempts | 5 per code, then the code is deleted |
| Sends | 3 per number and 30 per IP per 15 min |
| Verifies | 60 per IP per 15 min |
| Access token | HS256 JWT, 15 min, `iss: kv-api`, claims `sub` and `sid` |
| Refresh token | 48 random bytes, 30 days, stored as SHA-256 in `refresh_tokens` |
| Refresh rotation | Each token works once; reusing a revoked token revokes all of the user's sessions |
| Account checks | Suspended or deleted accounts get `401` at verify, refresh and on every request |
| Logs and traces | Phone numbers, OTPs and tokens are never logged or exported; Redis spans record the command name only, because OTP and rate-limit keys contain the phone number |

## Roles and active role

A user can hold several roles: `STUDENT`, `PARENT`, `COACH`, `ACADEMY_ADMIN`, `PLATFORM_ADMIN`, `SELECTOR`. Send `X-Active-Role: COACH` to act as one of them; a role the user lacks gets `403 FORBIDDEN`.

## Teen accounts

After OTP, `POST /v1/me/age-check` records the age. Under 13 gets `422 AGE_UNDER_13` and nothing is stored. A 13 to 17 year old gets a `TEEN_PENDING` account until a parent approves.

| Account state | Can call |
| --- | --- |
| `TEEN_PENDING`, `TEEN_SUSPENDED` | `GET/PATCH/DELETE /me`, `POST /me/devices`, `POST /me/age-check`, `POST /me/teen/*`, `GET /cities`, `/sports`, `/geo/resolve`; anything else is `403 CONSENT_REQUIRED` |
| `TEEN_ACTIVE` | Everything except payments, AutoPay, refunds and coach, selector or academy sign-up (`403 TEEN_RESTRICTED`) |

## Errors

| Status | Code | When |
| --- | --- | --- |
| 400 | `VALIDATION_FAILED` | Bad phone or OTP format |
| 400 | `OTP_INVALID` | Wrong code |
| 400 | `OTP_EXPIRED` | No code, code expired, or too many wrong attempts |
| 401 | `UNAUTHORIZED` | Bad, expired or reused token; account unavailable |
| 429 | `RATE_LIMITED` | Send or verify limit reached |

Errors are `application/problem+json`:

```json
{ "type": "https://api.whistleup.in/problems/otp-invalid", "title": "Bad Request", "status": 400, "detail": "Incorrect OTP", "code": "OTP_INVALID", "requestId": "…" }
```

## Local testing

With `ADAPTER_MODE=mock` the OTP is always `123456`. Demo logins after `pnpm seed:all`:

| Phone | Persona |
| --- | --- |
| 9000000001 | Student |
| 9000000002 | Parent |
| 9000000003 | Coach |
| 9000000004 | Fresh student |
| 9000000005 | Fresh coach |
| 9000000006 | Academy owner |
| 9000000007 | Selector |
| 9000000008 | Scorer (volleyball LIVE match) |
| 9000000009 | Platform admin |
| 9000000010 | Player only (matches, no coaching) |

```bash
curl -X POST localhost:3200/v1/auth/otp -H 'content-type: application/json' -d '{"phone":"9000000001"}'
curl -X POST localhost:3200/v1/auth/verify -H 'content-type: application/json' -d '{"phone":"9000000001","otp":"123456"}'
```
