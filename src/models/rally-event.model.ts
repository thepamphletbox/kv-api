import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, HasMany, Model, Table } from 'sequelize-typescript';
import { CommentaryLine } from './commentary-line.model';
import { Match } from './match.model';
import { Player } from './player.model';
import { RallyAuditLog } from './rally-audit-log.model';
import { RallyTouch } from './rally-touch.model';
import { User } from './user.model';

@Table({ tableName: 'rally_events', timestamps: false })
export class RallyEvent extends Model<InferAttributes<RallyEvent>, InferCreationAttributes<RallyEvent>> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare id: string;

  @Column({ type: DataType.UUID, allowNull: false })
  declare match_id: string;

  @Column({ type: DataType.SMALLINT, allowNull: false })
  declare game_no: number;

  @Column({ type: DataType.INTEGER, allowNull: false })
  declare seq: number;

  @Column({ type: DataType.UUID, allowNull: true })
  declare server_player_id: string | null;

  @Column({ type: DataType.UUID, allowNull: true })
  declare last_hitter_player_id: string | null;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare shot_type: string | null;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare zone_row: string | null;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare zone_col: string | null;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare result: string | null;

  @Column({ type: DataType.SMALLINT, allowNull: false })
  declare point_winner_side: number;

  @Column({ type: DataType.JSONB, allowNull: false })
  declare score_after: any;

  @Column({ type: DataType.DATE, allowNull: true })
  declare undone_at: Date | null;

  @Column({ type: DataType.UUID, allowNull: false })
  declare created_by: string;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare created_at: CreationOptional<Date>;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare landing: string | null;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare vb_action: string | null;

  @Column({ type: DataType.UUID, allowNull: true })
  declare actor_player_id: string | null;

  @Column({ type: DataType.UUID, allowNull: true })
  declare assist_player_id: string | null;

  @Column({ type: DataType.UUID, allowNull: true })
  declare dig_player_id: string | null;

  @Column({ type: DataType.SMALLINT, allowNull: true })
  declare reception_quality: number | null;

  @Column({ type: DataType.JSONB, allowNull: true })
  declare rotation: any | null;

  @Column({ type: DataType.JSONB, allowNull: true })
  declare vb: any | null;

  @HasMany(() => CommentaryLine, { foreignKey: 'rally_id' })
  declare commentary_lines: NonAttribute<CommentaryLine[]>;

  @HasMany(() => RallyAuditLog, { foreignKey: 'rally_id' })
  declare rally_audit_log: NonAttribute<RallyAuditLog[]>;

  @BelongsTo(() => Player, { foreignKey: 'actor_player_id' })
  declare actor_player: NonAttribute<Player | null>;

  @BelongsTo(() => Player, { foreignKey: 'assist_player_id' })
  declare assist_player: NonAttribute<Player | null>;

  @BelongsTo(() => User, { foreignKey: 'created_by' })
  declare users: NonAttribute<User>;

  @BelongsTo(() => Player, { foreignKey: 'dig_player_id' })
  declare dig_player: NonAttribute<Player | null>;

  @BelongsTo(() => Player, { foreignKey: 'last_hitter_player_id' })
  declare last_hitter_player: NonAttribute<Player | null>;

  @BelongsTo(() => Match, { foreignKey: 'match_id' })
  declare matches: NonAttribute<Match>;

  @BelongsTo(() => Player, { foreignKey: 'server_player_id' })
  declare server_player: NonAttribute<Player | null>;

  @HasMany(() => RallyTouch, { foreignKey: 'rally_id' })
  declare rally_touches: NonAttribute<RallyTouch[]>;
}
