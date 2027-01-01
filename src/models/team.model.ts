import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, HasMany, Model, Table } from 'sequelize-typescript';
import { City } from './city.model';
import { CompetitionEntry } from './competition-entry.model';
import { MatchSide } from './match-side.model';
import { Sport } from './sport.model';
import { TeamMember } from './team-member.model';
import { User } from './user.model';

@Table({ tableName: 'teams', timestamps: false })
export class Team extends Model<InferAttributes<Team>, InferCreationAttributes<Team>> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare id: string;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare name: string;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare sport_code: string;

  @Column({ type: DataType.UUID, allowNull: true })
  declare city_id: string | null;

  @Column({ type: DataType.UUID, allowNull: false })
  declare owner_user_id: string;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare created_at: CreationOptional<Date>;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare updated_at: CreationOptional<Date>;

  @Column({ type: DataType.DATE, allowNull: true })
  declare deleted_at: Date | null;

  @HasMany(() => CompetitionEntry, { foreignKey: 'team_id' })
  declare competition_entries: NonAttribute<CompetitionEntry[]>;

  @HasMany(() => MatchSide, { foreignKey: 'team_id' })
  declare match_sides: NonAttribute<MatchSide[]>;

  @HasMany(() => TeamMember, { foreignKey: 'team_id' })
  declare team_members: NonAttribute<TeamMember[]>;

  @BelongsTo(() => City, { foreignKey: 'city_id' })
  declare cities: NonAttribute<City | null>;

  @BelongsTo(() => User, { foreignKey: 'owner_user_id' })
  declare users: NonAttribute<User>;

  @BelongsTo(() => Sport, { foreignKey: 'sport_code', targetKey: 'code' })
  declare sports: NonAttribute<Sport>;
}
