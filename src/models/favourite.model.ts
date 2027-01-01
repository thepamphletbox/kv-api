import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, Model, Table } from 'sequelize-typescript';
import { Batch } from './batch.model';
import { Coach } from './coach.model';
import { User } from './user.model';

@Table({ tableName: 'favourites', timestamps: false })
export class Favourite extends Model<InferAttributes<Favourite>, InferCreationAttributes<Favourite>> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare user_id: string;

  @Column({ type: DataType.UUID, primaryKey: true })
  declare coach_id: string;

  @Column({ type: DataType.UUID, allowNull: true })
  declare seat_alert_batch_id: string | null;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare created_at: CreationOptional<Date>;

  @BelongsTo(() => Coach, { foreignKey: 'coach_id' })
  declare coaches: NonAttribute<Coach>;

  @BelongsTo(() => Batch, { foreignKey: 'seat_alert_batch_id' })
  declare batches: NonAttribute<Batch | null>;

  @BelongsTo(() => User, { foreignKey: 'user_id' })
  declare users: NonAttribute<User>;
}
