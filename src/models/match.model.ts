import { CreationOptional, InferAttributes, InferCreationAttributes, NonAttribute } from 'sequelize';
import { BelongsTo, Column, DataType, HasMany, Model, Table } from 'sequelize-typescript';
import { CommentaryLine } from './commentary-line.model';
import { CompetitionEntry } from './competition-entry.model';
import { Competition } from './competition.model';
import { FixtureRound } from './fixture-round.model';
import { MatchAward } from './match-award.model';
import { MatchConfirmation } from './match-confirmation.model';
import { MatchGame } from './match-game.model';
import { MatchSetLineup } from './match-set-lineup.model';
import { MatchSidePlayer } from './match-side-player.model';
import { MatchSide } from './match-side.model';
import { MatchSubstitution } from './match-substitution.model';
import { MatchTimeout } from './match-timeout.model';
import { PlaySession } from './play-session.model';
import { PlayerMatchStats } from './player-match-stats.model';
import { Player } from './player.model';
import { RallyAuditLog } from './rally-audit-log.model';
import { RallyEvent } from './rally-event.model';
import { RallyTouch } from './rally-touch.model';
import { RatingHistory } from './rating-history.model';
import { Sport } from './sport.model';
import { User } from './user.model';
import { VbMatchStats } from './vb-match-stats.model';

@Table({ tableName: 'matches', timestamps: false })
export class Match extends Model<InferAttributes<Match>, InferCreationAttributes<Match>> {
  @Column({ type: DataType.UUID, primaryKey: true })
  declare id: string;

  @Column({ type: DataType.TEXT, allowNull: false, defaultValue: 'FRIENDLY' })
  declare kind: CreationOptional<string>;

  @Column({ type: DataType.UUID, allowNull: true })
  declare competition_id: string | null;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare sport_code: string;

  @Column({ type: DataType.TEXT, allowNull: false })
  declare category: string;

  @Column({ type: DataType.TEXT, allowNull: false, defaultValue: 'SCHEDULED' })
  declare status: CreationOptional<string>;

  @Column({ type: DataType.UUID, allowNull: false })
  declare created_by_user_id: string;

  @Column({ type: DataType.UUID, allowNull: true })
  declare scorer_user_id: string | null;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare court: string | null;

  @Column({ type: DataType.DATE, allowNull: true })
  declare scheduled_at: Date | null;

  @Column({ type: DataType.DATE, allowNull: true })
  declare started_at: Date | null;

  @Column({ type: DataType.DATE, allowNull: true })
  declare ended_at: Date | null;

  @Column({ type: DataType.DATE, allowNull: true })
  declare submitted_at: Date | null;

  @Column({ type: DataType.UUID, allowNull: true })
  declare submitted_by_user_id: string | null;

  @Column({ type: DataType.DATE, allowNull: true })
  declare confirmed_at: Date | null;

  @Column({ type: DataType.SMALLINT, allowNull: true })
  declare winner_side: number | null;

  @Column({ type: DataType.TEXT, allowNull: false, defaultValue: 'COMPLETED' })
  declare result_reason: CreationOptional<string>;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare result_note: string | null;

  @Column({ type: DataType.TEXT, allowNull: false, defaultValue: 'BEST_OF_3' })
  declare format: CreationOptional<string>;

  @Column({ type: DataType.SMALLINT, allowNull: false, defaultValue: 21 })
  declare points_per_game: CreationOptional<number>;

  @Column({ type: DataType.BOOLEAN, allowNull: false, defaultValue: true })
  declare deuce_enabled: CreationOptional<boolean>;

  @Column({ type: DataType.BOOLEAN, allowNull: false, defaultValue: true })
  declare fun_commentary: CreationOptional<boolean>;

  @Column({ type: DataType.TEXT, allowNull: false, defaultValue: 'en' })
  declare locale: CreationOptional<string>;

  @Column({ type: DataType.BOOLEAN, allowNull: false, defaultValue: false })
  declare rated: CreationOptional<boolean>;

  @Column({ type: DataType.UUID, allowNull: true })
  declare player_of_match_id: string | null;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare dispute_reason: string | null;

  @Column({ type: DataType.UUID, allowNull: true })
  declare disputed_by_user_id: string | null;

  @Column({ type: DataType.UUID, allowNull: true })
  declare resolved_by_user_id: string | null;

  @Column({ type: DataType.INTEGER, allowNull: false, defaultValue: 0 })
  declare rally_version: CreationOptional<number>;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare created_at: CreationOptional<Date>;

  @Column({ type: DataType.DATE, allowNull: false, defaultValue: DataType.NOW })
  declare updated_at: CreationOptional<Date>;

  @Column({ type: DataType.UUID, allowNull: true })
  declare round_id: string | null;

  @Column({ type: DataType.SMALLINT, allowNull: true })
  declare position: number | null;

  @Column({ type: DataType.UUID, allowNull: true })
  declare next_match_id: string | null;

  @Column({ type: DataType.SMALLINT, allowNull: true })
  declare next_side_no: number | null;

  @Column({ type: DataType.UUID, allowNull: true })
  declare entry1_id: string | null;

  @Column({ type: DataType.UUID, allowNull: true })
  declare entry2_id: string | null;

  @Column({ type: DataType.UUID, allowNull: true })
  declare session_id: string | null;

  @Column({ type: DataType.INTEGER, allowNull: true })
  declare queue_pos: number | null;

  @Column({ type: DataType.UUID, allowNull: true })
  declare pending_scorer_user_id: string | null;

  @Column({ type: DataType.UUID, allowNull: true })
  declare pending_scorer_by: string | null;

  @Column({ type: DataType.TEXT, allowNull: false, defaultValue: 'DETAILED' })
  declare scoring_mode: CreationOptional<string>;

  @Column({ type: DataType.SMALLINT, allowNull: true })
  declare pool_no: number | null;

  @Column({ type: DataType.TEXT, allowNull: false, defaultValue: 'FOLLOWERS' })
  declare visibility: CreationOptional<string>;

  @Column({ type: DataType.SMALLINT, allowNull: true })
  declare team_size: number | null;

  @Column({ type: DataType.TEXT, allowNull: true })
  declare vb_mode: string | null;

  @Column({ type: DataType.SMALLINT, allowNull: true })
  declare sets_to_win: number | null;

  @Column({ type: DataType.SMALLINT, allowNull: true })
  declare points_per_set: number | null;

  @Column({ type: DataType.SMALLINT, allowNull: true })
  declare deciding_set_points: number | null;

  @Column({ type: DataType.BOOLEAN, allowNull: false, defaultValue: false })
  declare libero_enabled: CreationOptional<boolean>;

  @HasMany(() => VbMatchStats, { foreignKey: 'match_id' })
  declare vb_match_stats: NonAttribute<VbMatchStats[]>;

  @HasMany(() => MatchAward, { foreignKey: 'match_id' })
  declare match_awards: NonAttribute<MatchAward[]>;

  @HasMany(() => CommentaryLine, { foreignKey: 'match_id' })
  declare commentary_lines: NonAttribute<CommentaryLine[]>;

  @HasMany(() => MatchConfirmation, { foreignKey: 'match_id' })
  declare match_confirmations: NonAttribute<MatchConfirmation[]>;

  @HasMany(() => MatchGame, { foreignKey: 'match_id' })
  declare match_games: NonAttribute<MatchGame[]>;

  @HasMany(() => MatchSetLineup, { foreignKey: 'match_id' })
  declare match_set_lineups: NonAttribute<MatchSetLineup[]>;

  @HasMany(() => MatchSidePlayer, { foreignKey: 'match_id' })
  declare match_side_players: NonAttribute<MatchSidePlayer[]>;

  @HasMany(() => MatchSide, { foreignKey: 'match_id' })
  declare match_sides: NonAttribute<MatchSide[]>;

  @HasMany(() => MatchSubstitution, { foreignKey: 'match_id' })
  declare match_substitutions: NonAttribute<MatchSubstitution[]>;

  @HasMany(() => MatchTimeout, { foreignKey: 'match_id' })
  declare match_timeouts: NonAttribute<MatchTimeout[]>;

  @BelongsTo(() => Competition, { foreignKey: 'competition_id' })
  declare competitions: NonAttribute<Competition | null>;

  @BelongsTo(() => User, { foreignKey: 'created_by_user_id' })
  declare created_by_user: NonAttribute<User>;

  @BelongsTo(() => User, { foreignKey: 'disputed_by_user_id' })
  declare disputed_by_user: NonAttribute<User | null>;

  @BelongsTo(() => CompetitionEntry, { foreignKey: 'entry1_id' })
  declare entry1: NonAttribute<CompetitionEntry | null>;

  @BelongsTo(() => CompetitionEntry, { foreignKey: 'entry2_id' })
  declare entry2: NonAttribute<CompetitionEntry | null>;

  @BelongsTo(() => Match, { foreignKey: 'next_match_id' })
  declare matches: NonAttribute<Match | null>;

  @HasMany(() => Match, { foreignKey: 'next_match_id' })
  declare other_matches: NonAttribute<Match[]>;

  @BelongsTo(() => User, { foreignKey: 'pending_scorer_by' })
  declare pending_scorer_by_user: NonAttribute<User | null>;

  @BelongsTo(() => User, { foreignKey: 'pending_scorer_user_id' })
  declare pending_scorer_user: NonAttribute<User | null>;

  @BelongsTo(() => Player, { foreignKey: 'player_of_match_id' })
  declare players: NonAttribute<Player | null>;

  @BelongsTo(() => User, { foreignKey: 'resolved_by_user_id' })
  declare resolved_by_user: NonAttribute<User | null>;

  @BelongsTo(() => FixtureRound, { foreignKey: 'round_id' })
  declare fixtures_rounds: NonAttribute<FixtureRound | null>;

  @BelongsTo(() => User, { foreignKey: 'scorer_user_id' })
  declare scorer_user: NonAttribute<User | null>;

  @BelongsTo(() => PlaySession, { foreignKey: 'session_id' })
  declare play_sessions: NonAttribute<PlaySession | null>;

  @BelongsTo(() => Sport, { foreignKey: 'sport_code', targetKey: 'code' })
  declare sports: NonAttribute<Sport>;

  @BelongsTo(() => User, { foreignKey: 'submitted_by_user_id' })
  declare submitted_by_user: NonAttribute<User | null>;

  @HasMany(() => PlayerMatchStats, { foreignKey: 'match_id' })
  declare player_match_stats: NonAttribute<PlayerMatchStats[]>;

  @HasMany(() => RallyAuditLog, { foreignKey: 'match_id' })
  declare rally_audit_log: NonAttribute<RallyAuditLog[]>;

  @HasMany(() => RallyEvent, { foreignKey: 'match_id' })
  declare rally_events: NonAttribute<RallyEvent[]>;

  @HasMany(() => RallyTouch, { foreignKey: 'match_id' })
  declare rally_touches: NonAttribute<RallyTouch[]>;

  @HasMany(() => RatingHistory, { foreignKey: 'match_id' })
  declare rating_history: NonAttribute<RatingHistory[]>;
}
