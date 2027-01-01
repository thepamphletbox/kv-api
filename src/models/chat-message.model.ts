import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, Model, Table } from 'sequelize-typescript';
import { ChatThread } from './chat-thread.model';
import { User } from './user.model';

@Table({ tableName: 'chat_messages', timestamps: false })
export class ChatMessage extends Model<InferAttributes<ChatMessage>, InferCreationAttributes<ChatMessage>> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare id: string;

  @Column({ type: DataType.UUID, allowNull: false })
  declare thread_id: string;

  @Column({ type: DataType.UUID, allowNull: false })
  declare sender_user_id: string;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare body: string | null;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare image_key: string | null;

  @Column({ type: DataType.BOOLEAN, allowNull: false, defaultValue: false })
  declare masked: CreationOptional<boolean>;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare created_at: CreationOptional<Date>;

  @Column({ type: DataType.DATE, allowNull: true })
  declare read_at: Date | null;

  @BelongsTo(() => User, { foreignKey: 'sender_user_id' })
  declare users: NonAttribute<User>;

  @BelongsTo(() => ChatThread, { foreignKey: 'thread_id' })
  declare chat_threads: NonAttribute<ChatThread>;
}
