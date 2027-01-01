import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, Model, Table } from 'sequelize-typescript';
import { Player } from './player.model';
import { Shortlist } from './shortlist.model';

@Table({ tableName: 'shortlist_players', timestamps: false })
export class ShortlistPlayer extends Model<InferAttributes<ShortlistPlayer>, InferCreationAttributes<ShortlistPlayer>> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare shortlist_id: string;

  @Column({ type: DataType.UUID, primaryKey: true })
  declare player_id: string;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare note: string | null;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare added_at: CreationOptional<Date>;

  @BelongsTo(() => Player, { foreignKey: 'player_id' })
  declare players: NonAttribute<Player>;

  @BelongsTo(() => Shortlist, { foreignKey: 'shortlist_id' })
  declare shortlists: NonAttribute<Shortlist>;
}
