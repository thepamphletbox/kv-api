import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, Model, Table } from 'sequelize-typescript';
import { Match } from './match.model';
import { RallyEvent } from './rally-event.model';
import { User } from './user.model';

@Table({ tableName: 'rally_touches', timestamps: false })
export class RallyTouch extends Model<InferAttributes<RallyTouch>, InferCreationAttributes<RallyTouch>> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare id: string;

  @Column({ type: DataType.UUID, allowNull: false })
  declare match_id: string;

  @Column({ type: DataType.UUID, allowNull: true })
  declare rally_id: string | null;

  @Column({ type: DataType.INTEGER, allowNull: false })
  declare seq: number;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare type: string;

  @Column({ type: DataType.SMALLINT, allowNull: false })
  declare side_no: number;

  @Column({ type: DataType.SMALLINT, allowNull: false })
  declare slot_no: number;

  @Column({ type: DataType.UUID, allowNull: false })
  declare created_by: string;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare created_at: CreationOptional<Date>;

  @Column({ type: DataType.DATE, allowNull: true })
  declare undone_at: Date | null;

  @BelongsTo(() => User, { foreignKey: 'created_by' })
  declare users: NonAttribute<User>;

  @BelongsTo(() => Match, { foreignKey: 'match_id' })
  declare matches: NonAttribute<Match>;

  @BelongsTo(() => RallyEvent, { foreignKey: 'rally_id' })
  declare rally_events: NonAttribute<RallyEvent | null>;
}
