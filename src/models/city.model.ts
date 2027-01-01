import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { Column, DataType, HasMany, Model, Table } from 'sequelize-typescript';
import { Academy } from './academy.model';
import { Competition } from './competition.model';
import { Player } from './player.model';
import { SportCityOverride } from './sport-city-override.model';
import { SportRequest } from './sport-request.model';
import { Team } from './team.model';
import { User } from './user.model';
import { Venue } from './venue.model';

@Table({ tableName: 'cities', timestamps: false })
export class City extends Model<InferAttributes<City>, InferCreationAttributes<City>> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare id: string;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare name: string;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare state: string;

  @Column({ type: DataType.DECIMAL(9, 6), allowNull: false })
  declare lat: number;

  @Column({ type: DataType.DECIMAL(9, 6), allowNull: false })
  declare lng: number;

  @Column({ type: DataType.BOOLEAN, allowNull: false, defaultValue: true })
  declare is_active: CreationOptional<boolean>;

  @HasMany(() => Academy, { foreignKey: 'city_id' })
  declare academies: NonAttribute<Academy[]>;

  @HasMany(() => Competition, { foreignKey: 'city_id' })
  declare competitions: NonAttribute<Competition[]>;

  @HasMany(() => Player, { foreignKey: 'city_id' })
  declare players: NonAttribute<Player[]>;

  @HasMany(() => SportCityOverride, { foreignKey: 'city_id' })
  declare sport_city_overrides: NonAttribute<SportCityOverride[]>;

  @HasMany(() => SportRequest, { foreignKey: 'city_id' })
  declare sport_requests: NonAttribute<SportRequest[]>;

  @HasMany(() => Team, { foreignKey: 'city_id' })
  declare teams: NonAttribute<Team[]>;

  @HasMany(() => User, { foreignKey: 'city_id' })
  declare users: NonAttribute<User[]>;

  @HasMany(() => Venue, { foreignKey: 'city_id' })
  declare venues: NonAttribute<Venue[]>;
}
