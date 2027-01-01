import { InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, Model, Table } from 'sequelize-typescript';
import { Sport } from './sport.model';
import { User } from './user.model';

@Table({ tableName: 'user_sports', timestamps: false })
export class UserSport extends Model<InferAttributes<UserSport>, InferCreationAttributes<UserSport>> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare user_id: string;

  @Column({ type: DataType.TEXT, primaryKey: true })
  declare sport_code: string;

  @BelongsTo(() => Sport, { foreignKey: 'sport_code', targetKey: 'code' })
  declare sports: NonAttribute<Sport>;

  @BelongsTo(() => User, { foreignKey: 'user_id' })
  declare users: NonAttribute<User>;
}
