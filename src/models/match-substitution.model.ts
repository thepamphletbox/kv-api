import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, Model, Table } from 'sequelize-typescript';
import { MatchSidePlayer } from './match-side-player.model';
import { Match } from './match.model';

@Table({ tableName: 'match_substitutions', timestamps: false })
export class MatchSubstitution extends Model<
  InferAttributes<MatchSubstitution>,
  InferCreationAttributes<MatchSubstitution>
> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare id: string;

  @Column({ type: DataType.UUID, allowNull: false })
  declare match_id: string;

  @Column({ type: DataType.SMALLINT, allowNull: false })
  declare set_no: number;

  @Column({ type: DataType.SMALLINT, allowNull: false })
  declare side_no: number;

  @Column({ type: DataType.UUID, allowNull: false })
  declare out_side_player_id: string;

  @Column({ type: DataType.UUID, allowNull: false })
  declare in_side_player_id: string;

  @Column({ type: DataType.INTEGER, allowNull: false, defaultValue: 0 })
  declare at_rally: CreationOptional<number>;

  @Column({ type: DataType.BOOLEAN, allowNull: false, defaultValue: false })
  declare is_libero: CreationOptional<boolean>;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare created_at: CreationOptional<Date>;

  @Column({ type: DataType.DATE, allowNull: true })
  declare undone_at: Date | null;

  @BelongsTo(() => MatchSidePlayer, { foreignKey: 'in_side_player_id' })
  declare in_side_player: NonAttribute<MatchSidePlayer>;

  @BelongsTo(() => Match, { foreignKey: 'match_id' })
  declare matches: NonAttribute<Match>;

  @BelongsTo(() => MatchSidePlayer, { foreignKey: 'out_side_player_id' })
  declare out_side_player: NonAttribute<MatchSidePlayer>;
}
