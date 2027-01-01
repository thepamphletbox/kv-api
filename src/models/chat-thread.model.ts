import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, HasMany, Model, Table } from 'sequelize-typescript';
import { ChatMessage } from './chat-message.model';
import { Coach } from './coach.model';
import { Sport } from './sport.model';
import { User } from './user.model';

@Table({ tableName: 'chat_threads', timestamps: false })
export class ChatThread extends Model<InferAttributes<ChatThread>, InferCreationAttributes<ChatThread>> {
  @Column({ type: DataType.ARRAY(DataType.UUID), allowNull: false, defaultValue: [] })
  declare participant_user_ids: CreationOptional<string[]>;

  @Column({ type: DataType.UUID, primaryKey: true })
  declare id: string;

  @Column({ type: DataType.UUID, allowNull: false })
  declare coach_id: string;

  @Column({ type: DataType.UUID, allowNull: false })
  declare member_user_id: string;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare sport_code: string | null;

  @Column({ type: DataType.UUID, allowNull: false })
  declare started_by_user_id: string;

  @Column({ type: DataType.DATE, allowNull: true })
  declare first_response_at: Date | null;

  @Column({ type: DataType.DATE, allowNull: true })
  declare last_message_at: Date | null;

  @Column({ type: DataType.UUID, allowNull: true })
  declare blocked_by_user_id: string | null;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare created_at: CreationOptional<Date>;

  @HasMany(() => ChatMessage, { foreignKey: 'thread_id' })
  declare chat_messages: NonAttribute<ChatMessage[]>;

  @BelongsTo(() => User, { foreignKey: 'blocked_by_user_id' })
  declare blocked_by_user: NonAttribute<User | null>;

  @BelongsTo(() => Coach, { foreignKey: 'coach_id' })
  declare coaches: NonAttribute<Coach>;

  @BelongsTo(() => User, { foreignKey: 'member_user_id' })
  declare member_user: NonAttribute<User>;

  @BelongsTo(() => Sport, { foreignKey: 'sport_code', targetKey: 'code' })
  declare sports: NonAttribute<Sport | null>;

  @BelongsTo(() => User, { foreignKey: 'started_by_user_id' })
  declare started_by_user: NonAttribute<User>;
}
