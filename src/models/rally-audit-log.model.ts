import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, Model, Table } from 'sequelize-typescript';
import { Match } from './match.model';
import { RallyEvent } from './rally-event.model';
import { User } from './user.model';

@Table({ tableName: 'rally_audit_log', timestamps: false })
export class RallyAuditLog extends Model<InferAttributes<RallyAuditLog>, InferCreationAttributes<RallyAuditLog>> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare id: string;

  @Column({ type: DataType.UUID, allowNull: true })
  declare rally_id: string | null;

  @Column({ type: DataType.UUID, allowNull: false })
  declare match_id: string;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare action: string;

  @Column({ type: DataType.UUID, allowNull: false })
  declare actor_id: string;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare at: CreationOptional<Date>;

  @Column({ type: DataType.JSONB, allowNull: true })
  declare before: any | null;

  @Column({ type: DataType.JSONB, allowNull: true })
  declare after: any | null;

  @BelongsTo(() => User, { foreignKey: 'actor_id' })
  declare users: NonAttribute<User>;

  @BelongsTo(() => Match, { foreignKey: 'match_id' })
  declare matches: NonAttribute<Match>;

  @BelongsTo(() => RallyEvent, { foreignKey: 'rally_id' })
  declare rally_events: NonAttribute<RallyEvent | null>;
}
