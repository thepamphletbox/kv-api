import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, HasMany, Model, Table } from 'sequelize-typescript';
import { CompetitionEntryPlayer } from './competition-entry-player.model';
import { Competition } from './competition.model';
import { Match } from './match.model';
import { Team } from './team.model';
import { User } from './user.model';

@Table({ tableName: 'competition_entries', timestamps: false })
export class CompetitionEntry extends Model<
  InferAttributes<CompetitionEntry>,
  InferCreationAttributes<CompetitionEntry>
> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare id: string;

  @Column({ type: DataType.UUID, allowNull: false })
  declare competition_id: string;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare category: string;

  @Column({ type: DataType.TEXT, allowNull: false, defaultValue: 'CONFIRMED' })
  declare status: CreationOptional<string>;

  @Column({ type: DataType.INTEGER, allowNull: true })
  declare seed: number | null;

  @Column({ type: DataType.UUID, allowNull: false })
  declare created_by_user_id: string;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare created_at: CreationOptional<Date>;

  @Column({ type: DataType.UUID, allowNull: true })
  declare team_id: string | null;

  @Column({ type: DataType.SMALLINT, allowNull: true })
  declare pool_no: number | null;

  @BelongsTo(() => Competition, { foreignKey: 'competition_id' })
  declare competitions: NonAttribute<Competition>;

  @BelongsTo(() => User, { foreignKey: 'created_by_user_id' })
  declare users: NonAttribute<User>;

  @BelongsTo(() => Team, { foreignKey: 'team_id' })
  declare teams: NonAttribute<Team | null>;

  @HasMany(() => CompetitionEntryPlayer, { foreignKey: 'entry_id' })
  declare competition_entry_players: NonAttribute<CompetitionEntryPlayer[]>;

  @HasMany(() => Match, { foreignKey: 'entry1_id' })
  declare matches_as_entry1: NonAttribute<Match[]>;

  @HasMany(() => Match, { foreignKey: 'entry2_id' })
  declare matches_as_entry2: NonAttribute<Match[]>;
}
