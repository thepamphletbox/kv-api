import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, Model, Table } from 'sequelize-typescript';
import { Booking } from './booking.model';
import { Coach } from './coach.model';
import { Enrolment } from './enrolment.model';
import { REVIEW_STATUS, ReviewStatus } from './enums';
import { Player } from './player.model';
import { Sport } from './sport.model';
import { User } from './user.model';

@Table({ tableName: 'reviews', timestamps: false })
export class Review extends Model<InferAttributes<Review>, InferCreationAttributes<Review>> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare id: string;

  @Column({ type: DataType.UUID, allowNull: false })
  declare coach_id: string;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare sport_code: string;

  @Column({ type: DataType.UUID, allowNull: false })
  declare player_id: string;

  @Column({ type: DataType.UUID, allowNull: false })
  declare author_user_id: string;

  @Column({ type: DataType.UUID, allowNull: true })
  declare enrolment_id: string | null;

  @Column({ type: DataType.UUID, allowNull: true })
  declare booking_id: string | null;

  @Column({ type: DataType.SMALLINT, allowNull: false })
  declare stars: number;

  @Column({ type: DataType.ARRAY(DataType.TEXT), allowNull: false, defaultValue: [] })
  declare tags: CreationOptional<string[]>;

  @Column({ type: DataType.STRING(500), allowNull: true })
  declare body: string | null;

  @Column({ type: DataType.STRING(300), allowNull: true })
  declare coach_reply: string | null;

  @Column({ type: DataType.ENUM(...REVIEW_STATUS), allowNull: false, defaultValue: 'PUBLISHED' })
  declare status: CreationOptional<ReviewStatus>;

  @Column({ type: DataType.DATE, allowNull: false })
  declare editable_until: Date;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare created_at: CreationOptional<Date>;

  @BelongsTo(() => User, { foreignKey: 'author_user_id' })
  declare users: NonAttribute<User>;

  @BelongsTo(() => Booking, { foreignKey: 'booking_id' })
  declare bookings: NonAttribute<Booking | null>;

  @BelongsTo(() => Coach, { foreignKey: 'coach_id' })
  declare coaches: NonAttribute<Coach>;

  @BelongsTo(() => Enrolment, { foreignKey: 'enrolment_id' })
  declare enrolments: NonAttribute<Enrolment | null>;

  @BelongsTo(() => Player, { foreignKey: 'player_id' })
  declare players: NonAttribute<Player>;

  @BelongsTo(() => Sport, { foreignKey: 'sport_code', targetKey: 'code' })
  declare sports: NonAttribute<Sport>;
}
