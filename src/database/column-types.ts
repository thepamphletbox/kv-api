import { defaults, types } from 'pg';
import { DataTypes } from 'sequelize';

// `DataTypes.ABSTRACT` is a proxy that always builds a plain ABSTRACT: extending it drops the
// methods of the subclass without an error. The class behind it can be extended normally.
const BaseType = DataTypes.ABSTRACT.prototype.constructor as typeof DataTypes.ABSTRACT;

/**
 * Column types whose values must look the same in the app wherever it runs.
 *
 * - `date` columns are a `Date` at UTC midnight, and `time` columns a `Date`
 *   on 1970-01-01 UTC. Sequelize's own DATEONLY formats a `Date` in the
 *   server's time zone, which moves the day on a server west of UTC.
 * - `numeric` and `bigint` are numbers. The numerics here are coordinates and
 *   averages, and the bigints are counters: both fit a double exactly enough.
 *   Money is `integer` paise and never goes through these.
 */
class DateUtcType extends BaseType {
  static readonly key = 'DATE_UTC';
  readonly key = 'DATE_UTC';
  toSql() {
    return 'DATE';
  }
  _stringify(value: Date | string) {
    return value instanceof Date ? value.toISOString().slice(0, 10) : value;
  }
}

class TimeUtcType extends BaseType {
  static readonly key = 'TIME_UTC';
  readonly key = 'TIME_UTC';
  toSql() {
    return 'TIME';
  }
  _stringify(value: Date | string) {
    return value instanceof Date ? value.toISOString().slice(11, 23) : value;
  }
}

/** A Postgres enum type created by a migration, for array columns: Sequelize's ENUM guesses its own type name. */
class PgEnumType extends BaseType {
  static readonly key = 'PG_ENUM';
  readonly key = 'PG_ENUM';
  constructor(private readonly typeName: string) {
    super();
  }
  toSql() {
    return `"${this.typeName}"`;
  }
  _stringify(value: string) {
    return value;
  }
}

export const DATE_UTC = new DateUtcType();
export const TIME_UTC = new TimeUtcType();
export const PG_ENUM = (typeName: string) => new PgEnumType(typeName);

interface PgParsers {
  postgres: Record<'DATEONLY' | 'DECIMAL' | 'BIGINT', { parse: (value: string) => unknown }>;
}

/** How values read from Postgres are converted, in models and raw queries alike. Applied once, before the first connection. */
export function registerColumnParsers(): void {
  defaults.parseInputDatesAsUTC = true; // a Date bound to a raw query is sent in UTC, not in the server's time zone
  const { postgres } = DataTypes as unknown as PgParsers;
  postgres.DATEONLY.parse = (value) => new Date(`${value}T00:00:00.000Z`);
  postgres.DECIMAL.parse = Number;
  postgres.BIGINT.parse = Number;
  // Sequelize has no Postgres parser of its own for `time`, so the driver's applies
  types.setTypeParser(types.builtins.TIME, (value) => new Date(`1970-01-01T${value}Z`));
}
