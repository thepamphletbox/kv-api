import { InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, Model, Table } from 'sequelize-typescript';
import { Sport } from './sport.model';
import { Venue } from './venue.model';

@Table({ tableName: 'venue_sports', timestamps: false })
export class VenueSport extends Model<InferAttributes<VenueSport>, InferCreationAttributes<VenueSport>> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare venue_id: string;

  @Column({ type: DataType.TEXT, primaryKey: true })
  declare sport_code: string;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare venue_type: string;

  @BelongsTo(() => Sport, { foreignKey: 'sport_code', targetKey: 'code' })
  declare sports: NonAttribute<Sport>;

  @BelongsTo(() => Venue, { foreignKey: 'venue_id' })
  declare venues: NonAttribute<Venue>;
}
