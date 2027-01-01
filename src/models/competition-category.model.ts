import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, Model, Table } from 'sequelize-typescript';
import { Competition } from './competition.model';

@Table({ tableName: 'competition_categories', timestamps: false })
export class CompetitionCategory extends Model<
  InferAttributes<CompetitionCategory>,
  InferCreationAttributes<CompetitionCategory>
> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare id: string;

  @Column({ type: DataType.UUID, allowNull: false })
  declare competition_id: string;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare category: string;

  @Column({ type: DataType.TEXT, allowNull: false, defaultValue: 'KNOCKOUT' })
  declare fixture_type: CreationOptional<string>;

  @Column({ type: DataType.TEXT, allowNull: false, defaultValue: 'BEST_OF_3' })
  declare format: CreationOptional<string>;

  @Column({ type: DataType.SMALLINT, allowNull: false, defaultValue: 21 })
  declare points_per_game: CreationOptional<number>;

  @Column({ type: DataType.BOOLEAN, allowNull: false, defaultValue: true })
  declare deuce: CreationOptional<boolean>;

  @Column({ type: DataType.INTEGER, allowNull: true })
  declare max_entries: number | null;

  @Column({ type: DataType.BOOLEAN, allowNull: false, defaultValue: false })
  declare fixture_generated: CreationOptional<boolean>;

  @Column({ type: DataType.JSONB, allowNull: true })
  declare vb_settings: any | null;

  @Column({ type: DataType.SMALLINT, allowNull: true })
  declare pool_count: number | null;

  @Column({ type: DataType.SMALLINT, allowNull: true })
  declare advance_per_pool: number | null;

  @BelongsTo(() => Competition, { foreignKey: 'competition_id' })
  declare competitions: NonAttribute<Competition>;
}
