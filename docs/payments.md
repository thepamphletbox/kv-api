# Payments in kv-api

As of 2026-12-14. How kv-api implements money movement: orders, the webhook, commission, invoices, AutoPay renewals, refunds and weekly payouts. Amounts are integer paise throughout.

The rules themselves are in kv-kit: BR-35 (renewals), BR-37 (commission), BR-38 (refunds) and BR-39 (payouts) in [PRD.md §7](../../kv-kit/spec/docs/PRD.md), the payment state machine in PRD §6, the endpoints in [openapi.yaml](../../kv-kit/spec/api/openapi.yaml), and worked examples in [business-rule-test-cases.json](../../kv-kit/spec/seed/business-rule-test-cases.json). Settings come from [config.json](../../kv-kit/spec/seed/config.json).

**The live gateway is Cashfree** (owner decision on [OQ-2](../../kv-kit/coordination/OPEN_QUESTIONS.md)): `src/provider/payment/cashfree/`, selected by `ADAPTER_MODE=live` (the default). Tests use `MockPaymentGateway`. Payment rows record `gateway: 'cashfree'` (or `mock`).

| Operation | Cashfree API | Notes |
| --- | --- | --- |
| Checkout order | `POST /pg/orders` | `order_id` is our payment id; the app opens Cashfree checkout with `gatewaySessionId` (CC-44). A resumed order gets its session again (409, then `GET /pg/orders/{id}`) |
| Payment webhook | `PAYMENT_SUCCESS_WEBHOOK`, `PAYMENT_FAILED_WEBHOOK`, `PAYMENT_USER_DROPPED_WEBHOOK` | Signature: base64 HMAC-SHA256 of `x-webhook-timestamp` + raw body, `x-webhook-signature`. Other types are acknowledged and ignored |
| Refund | `POST /pg/orders/{order_id}/refunds` | `refund_id` = our refund id without dashes; a 409 reads the existing refund back. REJECTED / CANCELLED marks the refund FAILED |
| Payout account | Verification: `POST /verification/bank-account/sync` (bank) or `/verification/upi/penny-drop` (UPI, explicit consent); then Payouts `POST /payout/beneficiary` | Verified only when the account is VALID and the name is not NO_MATCH. Ref stored as `<mode>:<beneficiary_id>` |
| Payout | `POST /payout/transfers` | `transfer_id` = payout id without dashes. A timeout, 5xx or 409 stays PROCESSING (never resent); the payout webhook (`TRANSFER_*`, payout secret) settles it |
| UPI AutoPay | (Cashfree Subscriptions) | Not yet: `enableAutopay` returns 422 until the in-app mandate authorisation exists |

Credentials and settings: docs/TDD.md §11 (`CASHFREE_*`). Cashfree's dashboard must point the payment webhook at `/v1/webhooks/payments` and the payout webhook at `/v1/webhooks/payouts`.

## Core rules

- The signed webhook is the only source of payment truth. Nothing becomes paid from a client call.
- Vendor code stays behind the `PAYMENT_GATEWAY` interface: orders, mandates, refunds, fund accounts and payouts.
- Every money-creating POST is `@Idempotent()` and needs an `Idempotency-Key` header.
- State changes claim rows with a conditional `updateMany` on status, so retries and parallel jobs act once.
- Settings come from `app_config`: `COMMISSION_PCT` (10), `COMMISSION_FREE_DAYS` (90), `GST_ON_COMMISSION_PCT` (18), `PAYOUT_MIN_PAISE` (10000). Values in brackets are the code fallbacks.

## Paying for an enrolment or booking

1. The client creates an enrolment (seat held) or a booking (10-minute hold).
2. `POST /v1/payments/orders` with `enrolmentId` or `bookingId`, optional `enableAutopay`. Limited to 30 per minute; idempotent.
   - The amount comes from the server (`priceFor` for batches, the slot price for bookings). Free items get `409`.
   - An expired hold gets `409 HOLD_EXPIRED`. A paid target gets `409 Already paid`.
   - An open order for the same target is resumed, not duplicated.
   - Response: `paymentId`, `gatewayOrderId`, `gatewayKeyId`, `amountPaise`, `currency`, `mandate`, `prefill`.
3. The client pays in the gateway checkout.
4. The gateway calls `POST /v1/webhooks/payments`. The raw body is HMAC-SHA256 verified against `PAYMENT_WEBHOOK_SECRET`. Each event id is processed once (Redis key, 7 days).
5. On `payment.captured`: the payment becomes `CAPTURED`, commission is fixed, the invoice is issued, the enrolment or booking is confirmed, and the payer is notified.
6. On `payment.failed`: the payment becomes `FAILED` and the payer may retry before the hold ends.

If the money arrives after the seat was taken, the payment is kept, a full refund is queued as `APPROVED`, and the payer is told.

`GET /v1/payments/{paymentId}` and `GET /v1/me/payments` read payment state.

## Commission (BR-37)

- Fixed per payment at capture and stored in `payments.commission_paise`.
- `COMMISSION_PCT` of the amount, except 0 during the coach's first `COMMISSION_FREE_DAYS` after first verification.

## Invoices

- One invoice per captured payment, numbered `WU/<FY>/<000001>` (for example `WU/26-27/000001`) per Indian financial year (April to March, IST).
- The number is the next in sequence; a unique clash retries up to 6 times.
- `GET /v1/invoices/{id}/pdf` redirects (`302`) to a short-lived HMAC-signed `/v1/files/invoices/…` link served by this API.

## UPI AutoPay renewals (US-PAY-02, BR-35)

- Monthly plans only. The mandate is created after the first capture, with a maximum of 1.2 × the fee.
- The daily `renewals` job (09:00 IST): 3 days before cycle end the enrolment is `RENEWAL_DUE`; reminders go out at D-3, D-1 and D0 (AutoPay users get a heads-up at D-2).
- The mandate is charged on D0. The result goes through the same path as a webhook.
- Unpaid 3 days after cycle end, the enrolment lapses and the seat is released.
- `DELETE /v1/autopay/mandates/{enrolmentId}` cancels AutoPay.

## Refunds (BR-38)

`GET /v1/enrolments/{id}/refund-quote` shows what a student would get. `POST /v1/refunds` (idempotent) requests it.

| When | Amount | Approval |
| --- | --- | --- |
| Before the cycle starts | Full fee | Automatic |
| First 7 days of the cycle | Fee × unused sessions ÷ sessions in cycle | Automatic |
| After 7 days | Decided by the coach, then the admin | Coach has 48 h; a coach "no" goes to the admin; an admin "no" is final |
| Coach closes the batch | 100% of the unused part | Automatic |
| Paid booking cancelled 12 h or more before, or by the coach | Full | Automatic |

- States: `REQUESTED`, `PENDING_COACH`, `PENDING_ADMIN`, `APPROVED`, `PROCESSED`, `FAILED`, `REJECTED`.
- The `refunds` job runs every minute: it sends `APPROVED` rows to the gateway and escalates stale coach requests.
- A processed refund marks the payment `REFUNDED` or `PARTIALLY_REFUNDED` and, for a student refund, ends the enrolment, cancels AutoPay and frees the seat.
- Coach and admin decisions: `POST /v1/coach/refunds/{id}/decision`, `POST /v1/admin/refunds/{id}/decision`.

## Weekly payouts (BR-39)

1. **Build** (Friday 06:00 IST): payments captured and refunds processed before Tuesday 00:00 IST, not yet in a payout, are grouped by payee.
2. **Payee**: the academy when it takes payouts for its coaches (`payout_to_academy`), else the coach. A payee needs a verified payout account.
3. **Amount**: net = gross − commission − GST on commission − refunds. Below `PAYOUT_MIN_PAISE` (₹100) it rolls over to next week.
4. **Approve**: `POST /v1/admin/payouts/approve` with up to 500 ids. Each `PENDING` or `FAILED` payout goes to the gateway and waits in `PROCESSING`.
5. **Settle**: `POST /v1/webhooks/payouts` (signed; events `payout.processed`, `payout.failed`, each processed once) marks it `PAID` or `FAILED` and notifies the payee. A failed payout can be approved again.
6. **Statement**: a PDF at `/v1/files/statements/…` by signed link.

Payout accounts are added by coaches. The gateway runs a ₹1 penny-drop; kv-api stores only the provider reference and a masked number.

## Dev and test switches

Only with `ADAPTER_MODE=mock` and not in production (otherwise `404`):

| Route | Does |
| --- | --- |
| `POST /v1/_dev/payments/{paymentId}/succeed\|fail` | Sends the signed payment webhook to ourselves |
| `POST /v1/_dev/payouts/{id}/settle\|fail` | Settles or fails a processing payout through the signed webhook |
| `POST /v1/_dev/kyc/{ref}/{result}` | Finishes a KYC check |

Mock behaviour: a UPI id or account name containing `invalid` fails penny-drop; a fund account containing `payoutfail` refuses payouts; a gateway payment id containing `refundfail` refuses refunds; mandate ids in `failingMandates` fail their next charge.

## Monitoring

The money jobs run in the worker as traced jobs: `job scheduled/refunds` (every minute), `job scheduled/renewals` (09:00 IST) and `job scheduled/payouts` (Fri 06:00 IST). Each has a span and a `whistleup.job.duration` point with `outcome` ok or error (docs/TDD.md §10). Webhook calls appear as HTTP spans on `/v1/webhooks/payments` and `/v1/webhooks/payouts`. Signed file links have their `sig` redacted on spans and in logs.
