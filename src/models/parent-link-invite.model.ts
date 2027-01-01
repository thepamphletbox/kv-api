import { CreationOptional, InferAttributes, InferCreationAttributes } from 'sequelize';
import { Column, DataType, Model, Table } from 'sequelize-typescript';

@Table({ tableName: 'parent_link_invites', timestamps: false })
export class ParentLinkInvite extends Model<
  InferAttributes<ParentLinkInvite>,
  InferCreationAttributes<ParentLinkInvite>
> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare id: string;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare token: string;

  @Column({ type: DataType.TEXT, allowNull: false, defaultValue: 'TEEN_SIGNUP' })
  declare kind: CreationOptional<string>;

  @Column({ type: DataType.UUID, allowNull: true })
  declare teen_user_id: string | null;

  @Column({ type: DataType.UUID, allowNull: true })
  declare parent_user_id: string | null;

  @Column({ type: DataType.UUID, allowNull: true })
  declare player_id: string | null;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare phone: string;

  @Column({ type: DataType.TEXT, allowNull: false, defaultValue: 'PENDING' })
  declare status: CreationOptional<string>;

  @Column({ type: DataType.DATE, allowNull: false })
  declare expires_at: Date;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare created_at: CreationOptional<Date>;
}
