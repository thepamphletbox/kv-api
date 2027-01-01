import type { CreationAttributes, ModelAttributeColumnOptions, Transaction } from 'sequelize';
import type { Model, ModelCtor } from 'sequelize-typescript';

/**
 * INSERT … ON CONFLICT DO NOTHING that says how many rows were really inserted.
 * `bulkCreate({ ignoreDuplicates: true })` returns every instance it was given,
 * inserted or not, so use this wherever the caller acts on the count (claiming a
 * key, notifying once). Values are sent as given: set the id and every required column.
 */
export async function insertNew<M extends Model>(
  model: ModelCtor<M>,
  rows: CreationAttributes<M>[],
  transaction?: Transaction,
): Promise<number> {
  if (!rows.length) return 0;
  const inserted = await model
    .sequelize!.getQueryInterface()
    .bulkInsert(
      model.getTableName() as string,
      rows,
      { ignoreDuplicates: true, returning: true, transaction } as object,
      model.getAttributes() as Record<string, ModelAttributeColumnOptions>,
    );
  return (inserted as unknown as unknown[]).length;
}
