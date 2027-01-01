import { InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, HasMany, Model, Table } from 'sequelize-typescript';
import { Competition } from './competition.model';
import { Match } from './match.model';

@Table({ tableName: 'fixtures_rounds', timestamps: false })
export class FixtureRound extends Model<InferAttributes<FixtureRound>, InferCreationAttributes<FixtureRound>> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare id: string;

  @Column({ type: DataType.UUID, allowNull: false })
  declare competition_id: string;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare category: string;

  @Column({ type: DataType.SMALLINT, allowNull: false })
  declare round_no: number;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare name: string;

  @BelongsTo(() => Competition, { foreignKey: 'competition_id' })
  declare competitions: NonAttribute<Competition>;

  @HasMany(() => Match, { foreignKey: 'round_id' })
  declare matches: NonAttribute<Match[]>;
}
