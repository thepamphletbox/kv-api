# Database

kv-api uses PostgreSQL 18 with PostGIS through Sequelize 6 and sequelize-typescript, as pb-api does.
The files in `migrations/` are the source of truth for the schema; `../models/` describes the same schema to the code.
The app never creates or alters tables itself (`synchronize: false`).

| Path                 | What                                                                                        |
| -------------------- | ------------------------------------------------------------------------------------------- |
| `migrations/`        | One file per schema change, applied in file-name order                                      |
| `scripts/`           | The commands below. They read the same settings as the app (`../config/database.config.ts`) |
| `database.module.ts` | The connection and every model, for Nest                                                    |
| `column-types.ts`    | `date` and `time` columns as UTC `Date`s, enum arrays, numbers for `numeric` and `bigint`   |
| `insert-new.ts`      | Insert that skips existing rows and says how many were new                                  |

## Commands

| Command                              | Does                                                                      |
| ------------------------------------ | ------------------------------------------------------------------------- |
| `pnpm migration:create <short-name>` | Creates the next migration file                                           |
| `pnpm migration:run`                 | Applies pending migrations. Safe to run twice, or from two places at once |
| `pnpm migration:status`              | Lists applied and pending migrations                                      |
| `pnpm migration:revert [steps]`      | Undoes the latest migration. Local databases only                         |

## The starting migration

`20261231120000-initial-schema` builds the whole schema in one step: exactly what the 20 earlier Prisma migrations
built. No WhistleUp database held data to keep when the tool changed, so there is no conversion. On a database made
by the old migrations every command stops with a message and changes nothing. Recreate that database (your local
`whistleup` and `whistleup_test`), then:

```bash
pnpm migration:run && pnpm seed:all
```

It has no `down`: recreate the database instead.

## Adding a schema change

1. `pnpm migration:create <short-name>`, then fill in `up` and `down`. Name the ticket and decision ids in a comment.
2. Keep it additive where you can: new nullable columns or columns with defaults, new tables, new indexes. Put any backfill in the same file.
3. `pnpm migration:run`.
4. Update the class in `src/models/` (a new one also goes into `src/models/index.ts`).
5. `pnpm test`. The test setup migrates `whistleup_test` itself.

## Rules

- **Never edit a migration that exists.** Databases that already ran it would silently differ. Write a new one.
- Phase 1 tables use Postgres enums (widen with `ALTER TYPE … ADD VALUE IF NOT EXISTS`). Phase 2 and later use `text` with a `CHECK` constraint, which is easier to extend: drop and re-add the constraint.
- Ids are `uuid` filled by the app (UUIDv7 from `newId()`); timestamps are `timestamptz`.
- Use partial unique indexes for "only one active" rules, as in `parent_links_one_active`.

## Using models

- Attributes have the column names (`starts_at`), and there are no automatic timestamps: set `updated_at` yourself.
- `created_at` defaults to the app's clock in milliseconds, not to the database's `now()` in microseconds. Page cursors carry milliseconds, so a finer value would repeat rows across pages.
- **Inside a transaction pass `transaction: tx` to every query.** One that doesn't runs on another connection, outside the transaction. The tests fail on it (`test/support/transaction-guard.ts`).
- Load lists with `separate: true`, so a second list doesn't multiply the rows.
- `where: { x: undefined }` throws. Spread optional filters in instead.
- A unique violation is a `UniqueConstraintError`. Inside a transaction it aborts the whole transaction, so catch it outside.
- A row is a class instance: use `row.get({ plain: true })` before spreading it.

## When migrations run

- Locally: by hand, before `start:dev`.
- Tests: `test/support/global-setup.ts` creates `whistleup_test` if missing, migrates it and seeds reference data.
- Docker: never on container start. Run them once per release, before starting the new API and worker:
  `docker run --rm --env-file <env> <image> node src/database/scripts/run-migrations.js`.
  Locally, `docker compose up` runs the `migrate` service first.
