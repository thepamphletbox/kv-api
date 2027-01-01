import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, Model, Table } from 'sequelize-typescript';
import { City } from './city.model';
import { Sport } from './sport.model';
import { User } from './user.model';

@Table({ tableName: 'sport_requests', timestamps: false })
export class SportRequest extends Model<InferAttributes<SportRequest>, InferCreationAttributes<SportRequest>> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare id: string;

  @Column({ type: DataType.UUID, allowNull: true })
  declare user_id: string | null;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare sport_code: string | null;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare sport_name: string | null;

  @Column({ type: DataType.UUID, allowNull: true })
  declare city_id: string | null;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare created_at: CreationOptional<Date>;

  @BelongsTo(() => City, { foreignKey: 'city_id' })
  declare cities: NonAttribute<City | null>;

  @BelongsTo(() => Sport, { foreignKey: 'sport_code', targetKey: 'code' })
  declare sports: NonAttribute<Sport | null>;

  @BelongsTo(() => User, { foreignKey: 'user_id' })
  declare users: NonAttribute<User | null>;
}
