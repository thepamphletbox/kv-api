import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, Model, Table } from 'sequelize-typescript';
import { Match } from './match.model';
import { Player } from './player.model';

@Table({ tableName: 'vb_match_stats', timestamps: false })
export class VbMatchStats extends Model<InferAttributes<VbMatchStats>, InferCreationAttributes<VbMatchStats>> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare match_id: string;

  @Column({ type: DataType.UUID, primaryKey: true })
  declare player_id: string;

  @Column({ type: DataType.SMALLINT, allowNull: false })
  declare side_no: number;

  @Column({ type: DataType.SMALLINT, allowNull: false })
  declare slot_no: number;

  @Column({ type: DataType.BOOLEAN, allowNull: false, defaultValue: false })
  declare is_libero: CreationOptional<boolean>;

  @Column({ type: DataType.INTEGER, allowNull: false, defaultValue: 0 })
  declare rallies: CreationOptional<number>;

  @Column({ type: DataType.INTEGER, allowNull: false, defaultValue: 0 })
  declare kills: CreationOptional<number>;

  @Column({ type: DataType.INTEGER, allowNull: false, defaultValue: 0 })
  declare attack_errors: CreationOptional<number>;

  @Column({ type: DataType.INTEGER, allowNull: false, defaultValue: 0 })
  declare aces: CreationOptional<number>;

  @Column({ type: DataType.INTEGER, allowNull: false, defaultValue: 0 })
  declare service_errors: CreationOptional<number>;

  @Column({ type: DataType.INTEGER, allowNull: false, defaultValue: 0 })
  declare blocks: CreationOptional<number>;

  @Column({ type: DataType.INTEGER, allowNull: false, defaultValue: 0 })
  declare digs: CreationOptional<number>;

  @Column({ type: DataType.INTEGER, allowNull: false, defaultValue: 0 })
  declare assists: CreationOptional<number>;

  @Column({ type: DataType.INTEGER, allowNull: false, defaultValue: 0 })
  declare ball_handling_errors: CreationOptional<number>;

  @Column({ type: DataType.INTEGER, allowNull: false, defaultValue: 0 })
  declare net_faults: CreationOptional<number>;

  @Column({ type: DataType.INTEGER, allowNull: false, defaultValue: 0 })
  declare reception_perfect: CreationOptional<number>;

  @Column({ type: DataType.INTEGER, allowNull: false, defaultValue: 0 })
  declare reception_errors: CreationOptional<number>;

  @BelongsTo(() => Match, { foreignKey: 'match_id' })
  declare matches: NonAttribute<Match>;

  @BelongsTo(() => Player, { foreignKey: 'player_id' })
  declare players: NonAttribute<Player>;
}
