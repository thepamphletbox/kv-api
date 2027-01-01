import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, Model, Table } from 'sequelize-typescript';
import { Match } from './match.model';
import { RallyEvent } from './rally-event.model';

@Table({ tableName: 'commentary_lines', timestamps: false })
export class CommentaryLine extends Model<InferAttributes<CommentaryLine>, InferCreationAttributes<CommentaryLine>> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare id: string;

  @Column({ type: DataType.UUID, allowNull: false })
  declare match_id: string;

  @Column({ type: DataType.UUID, allowNull: true })
  declare rally_id: string | null;

  @Column({ type: DataType.INTEGER, allowNull: false })
  declare seq: number;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare kind: string;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare tone: string;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare text_en: string;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare text_hi: string | null;

  @Column({ type: DataType.DATE, allowNull: true })
  declare retracted_at: Date | null;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare created_at: CreationOptional<Date>;

  @BelongsTo(() => Match, { foreignKey: 'match_id' })
  declare matches: NonAttribute<Match>;

  @BelongsTo(() => RallyEvent, { foreignKey: 'rally_id' })
  declare rally_events: NonAttribute<RallyEvent | null>;
}
