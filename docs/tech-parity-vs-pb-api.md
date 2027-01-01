# kv-api vs pb-api: technology parity report

As of 2026-12-14. Compares `kv-api` (WhistleUp, commit 12a0640) with `pb-api` (PamphletBox, commit 9890659), from each repo's source, manifests, Dockerfiles and CI workflows. Only open gaps are listed.

## Summary

kv-api is at parity with or ahead of pb-api on runtime, framework and tooling versions (NestJS 12, TypeScript 6, Jest 30, ESLint 10, pnpm 10), the Nest CLI build, API design, auth, jobs, live providers (Gupshup SMS/OTP, Meta WhatsApp, Expo push, S3, Cashfree payments with refunds, penny-drop and payouts), logging, tracing, CI, security scanning (gitleaks, Semgrep, ZAP), formatting, git hooks, tests with a coverage gate, the container image (production-only runtime stage, migrations as a separate step), and the dev environment. One gap remains before a production launch:

1. **No deployment.** CI publishes an image to GHCR on `main`, but there is no deploy job, no infrastructure as code and no runbook. Waiting on the choice of production target.

## Open gaps

| Area | kv-api | pb-api | Parity |
| --- | --- | --- | --- |
| CD | Image to GHCR on `main`; no deploy job | GHCR, then ECR, then EC2 deploy with manual `prod` approval and OIDC to AWS | Partial |
| Infrastructure as code | Local compose only | `pb-terraform`, Caddy, production compose | Missing |
| Deployment runbook | None | `docs/deployment-prod.md` | Missing |
| UPI AutoPay and KYC | Cashfree is live for orders, refunds, penny-drop and payouts; UPI AutoPay needs the in-app mandate authorisation; KYC (OQ-3) is mock | No AutoPay; no KYC provider | kv-api ahead on scope, AutoPay pending |
| Database metrics | No connection-pool metrics | Pool metrics over OTLP | Behind |
| Database access | Sequelize 6, sequelize-typescript | Same | Level |
| Migration rollback | `migration:revert` (local only); the starting migration can't be undone | Down-migrations with rollback scripts | Level |

## Recommendations

Ordered by risk to a production launch.

1. **Choose the production target and add a deploy job.** Add it after `publish-image` in `ci.yml`, with an approval gate and OIDC, as pb-api does. The job runs `node src/database/scripts/run-migrations.js` from the new image, then replaces the API and worker containers. Add infrastructure to `pb-terraform` or a new whistleup-terraform, and write the deployment runbook.
2. **Add database connection-pool metrics**, with production dashboards and alerts.
3. **Smaller items.** Add ESLint import rules and a TypeScript 7 native type-check as pb-api has. UPI AutoPay on Cashfree Subscriptions needs kv-app's mandate authorisation screen; KYC waits on OQ-3.

## Open questions

- Where will kv-api run in production (EC2 like pb-api, or ECS)? This decides the CD and Terraform work.
- Should kv-api send telemetry to pb-api's Grafana Cloud stack, or to its own?
