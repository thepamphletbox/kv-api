# Database migrations

kv-api uses PostgreSQL 16 with PostGIS, through Prisma 6. The SQL files in `prisma/migrations/` are the source of truth for the schema. `schema.prisma` describes the same schema for the Prisma client.

## Where the schema came from

- `0001_init` is [`kv-kit/spec/db/schema.sql`](../../kv-kit/spec/db/schema.sql), copied verbatim (D-02).
- `schema.prisma` was produced by `prisma db pull`, not written by hand. After a pull, re-add `@ignore` to the `payout_items` relation fields on `payments`, `payouts` and `refunds`.
- Every later change is a numbered migration.

## Migrations

| Migration | Adds |
| --- | --- |
| 0001_init | Phase 1 reference schema |
| 0002_coach_time_off | Coach time-off blocks (US-SLOT-01, BR-17) |
| 0003_enrolment_end_flag | `enrolments.ends_at_cycle_end` for "stop renewal" (BR-35) |
| 0004_payment_autopay_flag | `payments.autopay_requested` (US-PAY-02) |
| 0005_academy_invites | Academy invites a coach by phone (US-ACAD-01) |
| 0006_user_location | Coarse `users.lat`, `users.lng` |
| 0007_phase2_matches | Friendly matches, rallies, commentary, confirmations, ratings, career stats |
| 0008_phase2_tournaments_selector | Tournaments and the `SELECTOR` role |
| 0009_contact_requests | Selector contact requests |
| 0010_play_sessions | Play sessions, follows, scorer nomination and handover |
| 0011_player_only | `users.player_only` (D-161) |
| 0012_scoring_mode | `matches.scoring_mode` QUICK or DETAILED (D-93) |
| 0013_landing | Rally error landing zones (D-94) |
| 0014_match_visibility | Match visibility and parent opt-in for minors (D-96) |
| 0015_volleyball_foundation | Volleyball format, roles, guests, lineups, subs, teams |
| 0016_teams_indoor_only | Drops `matches.vb_variant`: volleyball is indoor only (D-176) |
| 0017_volleyball_scoring | Playing positions (D-182) and volleyball scoring |
| 0018_volleyball_awards | Volleyball per-match stats and awards |
| 0019_volleyball_tournaments | Volleyball team tournaments (`TEAM` category) |
| 0020_u18_teens | Teen logins, parent links and invites, `players.user_id`, `payments.on_behalf_of_user_id`, chat participants |

## Adding a schema change

1. Create the next folder: `pnpm migration:create <short_name>` makes `prisma/migrations/00NN_<short_name>/migration.sql` with a header to fill in.
2. Write plain SQL. Start with a comment naming the ticket and decision ids.
3. Keep it additive where you can: new nullable columns or columns with defaults, new tables, new indexes. Put any backfill in the same file.
4. Apply it: `pnpm migration:run`.
5. Update `schema.prisma` to match (by hand or `pnpm db:pull`, then re-add the `@ignore` fields), then `pnpm prisma:generate`.
6. Run `pnpm test`. The test setup migrates `whistleup_test` itself.

## Rules

- **Never edit a migration that has been applied anywhere.** Prisma records each one in `_prisma_migrations` with a checksum. An edited file fails `migrate deploy` or leaves databases out of step.
- **Migrations are forward-only.** Prisma has no down migrations. To undo, write a new migration.
- Phase 1 tables use Postgres enums (widen with `ALTER TYPE … ADD VALUE IF NOT EXISTS`). Phase 2 and later use `text` with a `CHECK` constraint, which is easier to extend: drop and re-add the constraint in a new migration.
- Ids are `uuid` filled by the app (UUIDv7 from `newId()`); timestamps are `timestamptz`.
- Use partial unique indexes for "only one active" rules, as in `parent_links_one_active`.
- Never use `prisma migrate dev` or `db push` against a shared database; they can reset it.

## Commands

| Command | Does |
| --- | --- |
| `pnpm migration:create <short_name>` | Creates the next numbered migration folder (pb-api: `migration:create`) |
| `pnpm migration:run` | `prisma migrate deploy`: applies pending migrations (pb-api: `migration:run`) |
| `pnpm migration:status` | `prisma migrate status`: lists applied and pending migrations (pb-api: `migration:status`) |
| `pnpm db:pull` | Rebuilds `schema.prisma` from the live database |
| `pnpm prisma:generate` | Regenerates the Prisma client |

There is no `migration:revert`: Prisma migrations are forward-only (see Rules).

## When migrations run

- Locally: by hand, before `start:dev`.
- Tests: `test/support/global-setup.ts` creates `whistleup_test` if missing and runs `migrate deploy`, then seeds reference data.
- Docker: never on container start. Run the image's migration command once per release, before starting the new API and worker: `docker run --rm <image> ./node_modules/.bin/prisma migrate deploy`. Locally, `docker compose up` runs the `migrate` service first.

## Troubleshooting

| Problem | Fix |
| --- | --- |
| `P3009` failed migration recorded | Fix the database by hand, then `pnpm exec prisma migrate resolve --applied <name>` or `--rolled-back <name>` |
| Checksum mismatch | Someone edited an applied migration; restore the original file and add a new migration |
| Client types out of date | `pnpm exec prisma generate` |
| `payout_items` relation errors after `db pull` | Re-add `@ignore` to those relation fields |
