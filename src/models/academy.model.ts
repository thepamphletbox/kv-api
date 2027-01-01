import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, HasMany, Model, Table } from 'sequelize-typescript';
import { AcademyInvite } from './academy-invite.model';
import { City } from './city.model';
import { Coach } from './coach.model';
import { Payout } from './payout.model';
import { User } from './user.model';
import { Venue } from './venue.model';

@Table({ tableName: 'academies', timestamps: false })
export class Academy extends Model<InferAttributes<Academy>, InferCreationAttributes<Academy>> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare id: string;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare name: string;

  @Column({ type: DataType.UUID, allowNull: false })
  declare admin_user_id: string;

  @Column({ type: DataType.UUID, allowNull: true })
  declare city_id: string | null;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare logo_key: string | null;

  @Column({ type: DataType.BOOLEAN, allowNull: false, defaultValue: false })
  declare payout_to_academy: CreationOptional<boolean>;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare created_at: CreationOptional<Date>;

  @BelongsTo(() => User, { foreignKey: 'admin_user_id' })
  declare users: NonAttribute<User>;

  @BelongsTo(() => City, { foreignKey: 'city_id' })
  declare cities: NonAttribute<City | null>;

  @HasMany(() => AcademyInvite, { foreignKey: 'academy_id' })
  declare academy_invites: NonAttribute<AcademyInvite[]>;

  @HasMany(() => Coach, { foreignKey: 'academy_id' })
  declare coaches: NonAttribute<Coach[]>;

  @HasMany(() => Payout, { foreignKey: 'academy_id' })
  declare payouts: NonAttribute<Payout[]>;

  @HasMany(() => Venue, { foreignKey: 'academy_id' })
  declare venues: NonAttribute<Venue[]>;
}
