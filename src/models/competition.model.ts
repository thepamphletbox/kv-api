import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, HasMany, Model, Table } from 'sequelize-typescript';
import { DATE_UTC } from '../database/column-types';
import { City } from './city.model';
import { CompetitionCategory } from './competition-category.model';
import { CompetitionEntry } from './competition-entry.model';
import { FixtureRound } from './fixture-round.model';
import { Match } from './match.model';
import { Sport } from './sport.model';
import { User } from './user.model';

@Table({ tableName: 'competitions', timestamps: false })
export class Competition extends Model<InferAttributes<Competition>, InferCreationAttributes<Competition>> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare id: string;

  @Column({ type: DataType.UUID, allowNull: false })
  declare organiser_user_id: string;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare name: string;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare description: string | null;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare sport_code: string;

  @Column({ type: DataType.TEXT, allowNull: false, defaultValue: 'DRAFT' })
  declare status: CreationOptional<string>;

  @Column({ type: DataType.UUID, allowNull: true })
  declare city_id: string | null;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare venue_name: string | null;

  @Column({ type: DATE_UTC, allowNull: true })
  declare starts_on: Date | null;

  @Column({ type: DATE_UTC, allowNull: true })
  declare ends_on: Date | null;

  @Column({ type: DataType.BOOLEAN, allowNull: false, defaultValue: false })
  declare fun_commentary: CreationOptional<boolean>;

  @Column({ type: DataType.ARRAY(DataType.UUID), allowNull: false, defaultValue: [] })
  declare scorer_user_ids: CreationOptional<string[]>;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare created_at: CreationOptional<Date>;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare updated_at: CreationOptional<Date>;

  @HasMany(() => CompetitionCategory, { foreignKey: 'competition_id' })
  declare competition_categories: NonAttribute<CompetitionCategory[]>;

  @HasMany(() => CompetitionEntry, { foreignKey: 'competition_id' })
  declare competition_entries: NonAttribute<CompetitionEntry[]>;

  @BelongsTo(() => City, { foreignKey: 'city_id' })
  declare cities: NonAttribute<City | null>;

  @BelongsTo(() => User, { foreignKey: 'organiser_user_id' })
  declare users: NonAttribute<User>;

  @BelongsTo(() => Sport, { foreignKey: 'sport_code', targetKey: 'code' })
  declare sports: NonAttribute<Sport>;

  @HasMany(() => FixtureRound, { foreignKey: 'competition_id' })
  declare fixtures_rounds: NonAttribute<FixtureRound[]>;

  @HasMany(() => Match, { foreignKey: 'competition_id' })
  declare matches: NonAttribute<Match[]>;
}
