import { AsyncLocalStorage } from 'async_hooks';
import type { Sequelize } from 'sequelize-typescript';

/**
 * Makes a query fail when it runs inside a `sequelize.transaction(async (tx) => …)` callback without
 * `transaction: tx`. Such a query uses another connection: it doesn't see the transaction's changes,
 * isn't undone by a rollback, and can block on the transaction's own locks. TypeScript can't catch it.
 */
export function guardTransactions(sequelize: Sequelize): void {
  const open = new AsyncLocalStorage<boolean>();
  const transaction = sequelize.transaction.bind(sequelize) as (...args: any[]) => Promise<any>;
  const query = sequelize.query.bind(sequelize) as (...args: any[]) => Promise<any>;
  (sequelize as any).transaction = (...args: any[]) => {
    const run = args.at(-1);
    if (typeof run !== 'function') return transaction(...args);
    return transaction(...args.slice(0, -1), (tx: unknown) => open.run(true, () => run(tx)));
  };
  (sequelize as any).query = (sql: any, options?: any) => {
    if (open.getStore() && !options?.transaction)
      return Promise.reject(
        new Error(`query outside the open transaction: ${String(sql?.query ?? sql).slice(0, 200)}`),
      );
    return query(sql, options);
  };
}
