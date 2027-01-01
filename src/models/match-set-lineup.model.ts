import { InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, Model, Table } from 'sequelize-typescript';
import { MatchSidePlayer } from './match-side-player.model';
import { Match } from './match.model';

@Table({ tableName: 'match_set_lineups', timestamps: false })
export class MatchSetLineup extends Model<InferAttributes<MatchSetLineup>, InferCreationAttributes<MatchSetLineup>> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare match_id: string;

  @Column({ type: DataType.SMALLINT, primaryKey: true })
  declare set_no: number;

  @Column({ type: DataType.SMALLINT, primaryKey: true })
  declare side_no: number;

  @Column({ type: DataType.SMALLINT, primaryKey: true })
  declare position: number;

  @Column({ type: DataType.UUID, allowNull: false })
  declare side_player_id: string;

  @BelongsTo(() => Match, { foreignKey: 'match_id' })
  declare matches: NonAttribute<Match>;

  @BelongsTo(() => MatchSidePlayer, { foreignKey: 'side_player_id' })
  declare match_side_players: NonAttribute<MatchSidePlayer>;
}
