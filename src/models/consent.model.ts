import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, Model, Table } from 'sequelize-typescript';
import { CONSENT_TYPE, ConsentType } from './enums';
import { Player } from './player.model';
import { User } from './user.model';

@Table({ tableName: 'consents', timestamps: false })
export class Consent extends Model<InferAttributes<Consent>, InferCreationAttributes<Consent>> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare id: string;

  @Column({ type: DataType.UUID, allowNull: false })
  declare player_id: string;

  @Column({ type: DataType.UUID, allowNull: false })
  declare parent_user_id: string;

  @Column({ type: DataType.ENUM(...CONSENT_TYPE), allowNull: false })
  declare type: ConsentType;

  @Column({ type: DataType.BOOLEAN, allowNull: false })
  declare granted: boolean;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare text_version: string;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare method: string;

  @Column({ type: DataType.INET, allowNull: true })
  declare ip: string | null;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare device_id: string | null;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare created_at: CreationOptional<Date>;

  @BelongsTo(() => User, { foreignKey: 'parent_user_id' })
  declare users: NonAttribute<User>;

  @BelongsTo(() => Player, { foreignKey: 'player_id' })
  declare players: NonAttribute<Player>;
}
