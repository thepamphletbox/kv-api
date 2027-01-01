import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, Model, Table } from 'sequelize-typescript';
import { Player } from './player.model';
import { Team } from './team.model';

@Table({ tableName: 'team_members', timestamps: false })
export class TeamMember extends Model<InferAttributes<TeamMember>, InferCreationAttributes<TeamMember>> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare id: string;

  @Column({ type: DataType.UUID, allowNull: false })
  declare team_id: string;

  @Column({ type: DataType.UUID, allowNull: true })
  declare player_id: string | null;

  @Column({ type: DataType.BOOLEAN, allowNull: false, defaultValue: false })
  declare is_guest: CreationOptional<boolean>;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare guest_name: string | null;

  @Column({ type: DataType.TEXT, allowNull: false, defaultValue: 'STARTER' })
  declare role: CreationOptional<string>;

  @Column({ type: DataType.SMALLINT, allowNull: true })
  declare jersey_no: number | null;

  @Column({ type: DataType.INTEGER, allowNull: false, defaultValue: 0 })
  declare sort_order: CreationOptional<number>;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare created_at: CreationOptional<Date>;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare playing_position: string | null;

  @BelongsTo(() => Player, { foreignKey: 'player_id' })
  declare players: NonAttribute<Player | null>;

  @BelongsTo(() => Team, { foreignKey: 'team_id' })
  declare teams: NonAttribute<Team>;
}
