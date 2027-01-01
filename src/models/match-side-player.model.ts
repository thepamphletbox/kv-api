import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, HasMany, Model, Table } from 'sequelize-typescript';
import { MatchSetLineup } from './match-set-lineup.model';
import { MatchSubstitution } from './match-substitution.model';
import { Match } from './match.model';
import { Player } from './player.model';
import { User } from './user.model';

@Table({ tableName: 'match_side_players', timestamps: false })
export class MatchSidePlayer extends Model<InferAttributes<MatchSidePlayer>, InferCreationAttributes<MatchSidePlayer>> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare id: string;

  @Column({ type: DataType.UUID, allowNull: false })
  declare match_id: string;

  @Column({ type: DataType.SMALLINT, allowNull: false })
  declare side_no: number;

  @Column({ type: DataType.SMALLINT, allowNull: false })
  declare slot_no: number;

  @Column({ type: DataType.UUID, allowNull: true })
  declare player_id: string | null;

  @Column({ type: DataType.TEXT, allowNull: false, defaultValue: 'INVITED' })
  declare status: CreationOptional<string>;

  @Column({ type: DataType.TEXT, allowNull: false, defaultValue: 'NOT_REQUIRED' })
  declare parent_approval: CreationOptional<string>;

  @Column({ type: DataType.UUID, allowNull: true })
  declare parent_user_id: string | null;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare invite_token: string | null;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare invite_phone: string | null;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare invite_name: string | null;

  @Column({ type: DataType.DATE, allowNull: true })
  declare accepted_at: Date | null;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare created_at: CreationOptional<Date>;

  @Column({ type: DataType.BOOLEAN, allowNull: false, defaultValue: false })
  declare public_ok: CreationOptional<boolean>;

  @Column({ type: DataType.TEXT, allowNull: false, defaultValue: 'STARTER' })
  declare role: CreationOptional<string>;

  @Column({ type: DataType.BOOLEAN, allowNull: false, defaultValue: false })
  declare is_guest: CreationOptional<boolean>;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare guest_name: string | null;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare playing_position: string | null;

  @HasMany(() => MatchSetLineup, { foreignKey: 'side_player_id' })
  declare match_set_lineups: NonAttribute<MatchSetLineup[]>;

  @BelongsTo(() => Match, { foreignKey: 'match_id' })
  declare matches: NonAttribute<Match>;

  @BelongsTo(() => User, { foreignKey: 'parent_user_id' })
  declare users: NonAttribute<User | null>;

  @BelongsTo(() => Player, { foreignKey: 'player_id' })
  declare players: NonAttribute<Player | null>;

  @HasMany(() => MatchSubstitution, { foreignKey: 'in_side_player_id' })
  declare match_substitutions_as_in_side_player: NonAttribute<MatchSubstitution[]>;

  @HasMany(() => MatchSubstitution, { foreignKey: 'out_side_player_id' })
  declare match_substitutions_as_out_side_player: NonAttribute<MatchSubstitution[]>;
}
