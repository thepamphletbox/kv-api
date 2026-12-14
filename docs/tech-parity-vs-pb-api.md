# kv-api vs pb-api: technology parity report

As of 2026-12-14. Compares `kv-api` (KhelVeer, commit 12a0640) with `pb-api` (PamphletBox, commit 9890659), from each repo's source, manifests, Dockerfiles and CI workflows. Only open gaps are listed.

## Summary

kv-api is at parity with or ahead of pb-api on runtime, framework and tooling versions (NestJS 12, TypeScript 6, Jest 30, ESLint 10, pnpm 10), API design, auth, jobs, logging, tracing, CI, security scanning (gitleaks, Semgrep, ZAP), formatting, git hooks, tests with a coverage gate, and the dev environment. Two gaps remain, in order of risk to a production launch:

1. **No deployment.** CI publishes an image to GHCR on `main`, but there is no deploy job, no infrastructure as code and no runbook. Waiting on the choice of production target.
2. **Docker image not hardened for deploys.** Every API container start runs `prisma migrate deploy`, and there is no production-deps stage.

## Open gaps

| Area | kv-api | pb-api | Parity |
| --- | --- | --- | --- |
| CD | Image to GHCR on `main`; no deploy job | GHCR, then ECR, then EC2 deploy with manual `prod` approval and OIDC to AWS | Partial |
| Infrastructure as code | Local compose only | `pb-terraform`, Caddy, production compose | Missing |
| Deployment runbook | None | `docs/deployment-prod.md` | Missing |
| Dockerfile | Two stages; runs `prisma migrate deploy` at every start | Three stages, prod-only deps, migrations run by the deploy script | Behind |
| Build | `tsc6` | Nest CLI with SWC | Behind |
| Live providers | Payment gateway (OQ-2) and KYC (OQ-3) are mock only | Live Cashfree, Razorpay, Gupshup, SES, S3 | Behind |
| Database metrics | No connection-pool metrics | Pool metrics over OTLP | Behind |
| Migration rollback | Forward-only (Prisma) | Down-migrations with rollback scripts | Behind |

## Recommendations

Ordered by risk to a production launch.

1. **Choose the production target and add a deploy job.** Add it after `publish-image` in `ci.yml`, with an approval gate and OIDC, as pb-api does. Add infrastructure to `pb-terraform` or a new kv-terraform, and write the deployment runbook.
2. **Move migrations out of the container start.** Run `prisma migrate deploy` once per release from the deploy step, as pb-api's `deploy.sh` does. Add a production-deps stage to the Dockerfile.
3. **Add Prisma connection-pool metrics**, with production dashboards and alerts.
4. **Smaller items.** Build with the Nest CLI and SWC; add ESLint import rules and a TypeScript 7 native type-check as pb-api has. Live providers wait on OQ-2 and OQ-3. Prisma migrations stay forward-only by design: undo with a new migration.

## Open questions

- Where will kv-api run in production (EC2 like pb-api, or ECS)? This decides the CD and Terraform work.
- Should kv-api send telemetry to pb-api's Grafana Cloud stack, or to its own?
