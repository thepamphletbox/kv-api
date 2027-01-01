/**
 * SQL with its literal values replaced by `?`, so a query that leaves the
 * server (a trace span, an exported log) never carries the mobile number,
 * name or ID it was run with. Sequelize writes most values into the SQL text
 * rather than binding them.
 */
export function stripSqlLiterals(sql: string): string {
  return (
    sql
      // E'...' strings (backslash escapes), then '...' strings ('' escapes)
      .replace(/\bE'(?:[^'\\]|\\.|'')*'/g, '?')
      .replace(/'(?:[^']|'')*'/g, '?')
      // Numbers that aren't part of an identifier or a $1 placeholder
      .replace(/(?<![\w$."])-?\d+(?:\.\d+)?(?![\w"])/g, '?')
  );
}
