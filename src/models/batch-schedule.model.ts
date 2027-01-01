import { InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, Model, Table } from 'sequelize-typescript';
import { TIME_UTC } from '../database/column-types';
import { Batch } from './batch.model';

@Table({ tableName: 'batch_schedule', timestamps: false })
export class BatchSchedule extends Model<InferAttributes<BatchSchedule>, InferCreationAttributes<BatchSchedule>> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare id: string;

  @Column({ type: DataType.UUID, allowNull: false })
  declare batch_id: string;

  @Column({ type: DataType.SMALLINT, allowNull: false })
  declare weekday: number;

  @Column({ type: TIME_UTC, allowNull: false })
  declare start_time: Date;

  @Column({ type: DataType.INTEGER, allowNull: false })
  declare duration_min: number;

  @BelongsTo(() => Batch, { foreignKey: 'batch_id' })
  declare batches: NonAttribute<Batch>;
}
