import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, Model, Table } from 'sequelize-typescript';
import { CompetitionEntry } from './competition-entry.model';
import { Player } from './player.model';

@Table({ tableName: 'competition_entry_players', timestamps: false })
export class CompetitionEntryPlayer extends Model<
  InferAttributes<CompetitionEntryPlayer>,
  InferCreationAttributes<CompetitionEntryPlayer>
> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare entry_id: string;

  @Column({ type: DataType.SMALLINT, primaryKey: true })
  declare slot_no: number;

  @Column({ type: DataType.UUID, allowNull: false })
  declare player_id: string;

  @Column({ type: DataType.BOOLEAN, allowNull: false, defaultValue: false })
  declare accepted: CreationOptional<boolean>;

  @Column({ type: DataType.TEXT, allowNull: false, defaultValue: 'STARTER' })
  declare role: CreationOptional<string>;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare playing_position: string | null;

  @BelongsTo(() => CompetitionEntry, { foreignKey: 'entry_id' })
  declare competition_entries: NonAttribute<CompetitionEntry>;

  @BelongsTo(() => Player, { foreignKey: 'player_id' })
  declare players: NonAttribute<Player>;
}
