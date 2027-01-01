import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, Model, Table } from 'sequelize-typescript';
import { City } from './city.model';
import { Sport } from './sport.model';

@Table({ tableName: 'sport_city_overrides', timestamps: false })
export class SportCityOverride extends Model<
  InferAttributes<SportCityOverride>,
  InferCreationAttributes<SportCityOverride>
> {
  @Column({ type: DataType.TEXT, primaryKey: true })
  declare sport_code: string;

  @Column({ type: DataType.UUID, primaryKey: true })
  declare city_id: string;

  @Column({ type: DataType.BOOLEAN, allowNull: false, defaultValue: true })
  declare force_enabled: CreationOptional<boolean>;

  @BelongsTo(() => City, { foreignKey: 'city_id' })
  declare cities: NonAttribute<City>;

  @BelongsTo(() => Sport, { foreignKey: 'sport_code', targetKey: 'code' })
  declare sports: NonAttribute<Sport>;
}
