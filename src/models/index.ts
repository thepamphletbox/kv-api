import { AcademyInvite } from './academy-invite.model';
import { Academy } from './academy.model';
import { AnalyticsEvent } from './analytics-event.model';
import { AppConfigEntry } from './app-config-entry.model';
import { AssessmentScore } from './assessment-score.model';
import { Assessment } from './assessment.model';
import { Attendance } from './attendance.model';
import { AuditLog } from './audit-log.model';
import { Badge } from './badge.model';
import { BatchSchedule } from './batch-schedule.model';
import { Batch } from './batch.model';
import { Booking } from './booking.model';
import { ChatMessage } from './chat-message.model';
import { ChatThread } from './chat-thread.model';
import { City } from './city.model';
import { CoachScore } from './coach-score.model';
import { CoachSport } from './coach-sport.model';
import { CoachTimeOff } from './coach-time-off.model';
import { Coach } from './coach.model';
import { CommentaryLine } from './commentary-line.model';
import { CompetitionCategory } from './competition-category.model';
import { CompetitionEntryPlayer } from './competition-entry-player.model';
import { CompetitionEntry } from './competition-entry.model';
import { Competition } from './competition.model';
import { Consent } from './consent.model';
import { ContactRequest } from './contact-request.model';
import { Credential } from './credential.model';
import { Device } from './device.model';
import { Enrolment } from './enrolment.model';
import { Favourite } from './favourite.model';
import { FixtureRound } from './fixture-round.model';
import { Follow } from './follow.model';
import { IdempotencyKey } from './idempotency-key.model';
import { Invoice } from './invoice.model';
import { LeaderboardSnapshot } from './leaderboard-snapshot.model';
import { MatchAward } from './match-award.model';
import { MatchConfirmation } from './match-confirmation.model';
import { MatchGame } from './match-game.model';
import { MatchSetLineup } from './match-set-lineup.model';
import { MatchSidePlayer } from './match-side-player.model';
import { MatchSide } from './match-side.model';
import { MatchSubstitution } from './match-substitution.model';
import { MatchTimeout } from './match-timeout.model';
import { Match } from './match.model';
import { NotificationPref } from './notification-pref.model';
import { Notification } from './notification.model';
import { ParentLinkInvite } from './parent-link-invite.model';
import { ParentLink } from './parent-link.model';
import { Payment } from './payment.model';
import { Payout } from './payout.model';
import { PlaySession } from './play-session.model';
import { PlayerBadge } from './player-badge.model';
import { PlayerCareerStats } from './player-career-stats.model';
import { PlayerMatchStats } from './player-match-stats.model';
import { PlayerRating } from './player-rating.model';
import { PlayerSport } from './player-sport.model';
import { Player } from './player.model';
import { RallyAuditLog } from './rally-audit-log.model';
import { RallyEvent } from './rally-event.model';
import { RallyTouch } from './rally-touch.model';
import { RatingHistory } from './rating-history.model';
import { RefreshToken } from './refresh-token.model';
import { Refund } from './refund.model';
import { Report } from './report.model';
import { Review } from './review.model';
import { SelectorProfile } from './selector-profile.model';
import { SessionMember } from './session-member.model';
import { SessionParticipant } from './session-participant.model';
import { Session } from './session.model';
import { ShortlistPlayer } from './shortlist-player.model';
import { Shortlist } from './shortlist.model';
import { Slot } from './slot.model';
import { SportCityOverride } from './sport-city-override.model';
import { SportRequest } from './sport-request.model';
import { SportSkill } from './sport-skill.model';
import { Sport } from './sport.model';
import { TeamMember } from './team-member.model';
import { Team } from './team.model';
import { Upload } from './upload.model';
import { UserRole } from './user-role.model';
import { UserSport } from './user-sport.model';
import { User } from './user.model';
import { VbMatchStats } from './vb-match-stats.model';
import { VenueSport } from './venue-sport.model';
import { Venue } from './venue.model';

export * from './enums';
export {
  AcademyInvite,
  Academy,
  AnalyticsEvent,
  AppConfigEntry,
  AssessmentScore,
  Assessment,
  Attendance,
  AuditLog,
  Badge,
  BatchSchedule,
  Batch,
  Booking,
  ChatMessage,
  ChatThread,
  City,
  CoachScore,
  CoachSport,
  CoachTimeOff,
  Coach,
  CommentaryLine,
  CompetitionCategory,
  CompetitionEntryPlayer,
  CompetitionEntry,
  Competition,
  Consent,
  ContactRequest,
  Credential,
  Device,
  Enrolment,
  Favourite,
  FixtureRound,
  Follow,
  IdempotencyKey,
  Invoice,
  LeaderboardSnapshot,
  MatchAward,
  MatchConfirmation,
  MatchGame,
  MatchSetLineup,
  MatchSidePlayer,
  MatchSide,
  MatchSubstitution,
  MatchTimeout,
  Match,
  NotificationPref,
  Notification,
  ParentLinkInvite,
  ParentLink,
  Payment,
  Payout,
  PlaySession,
  PlayerBadge,
  PlayerCareerStats,
  PlayerMatchStats,
  PlayerRating,
  PlayerSport,
  Player,
  RallyAuditLog,
  RallyEvent,
  RallyTouch,
  RatingHistory,
  RefreshToken,
  Refund,
  Report,
  Review,
  SelectorProfile,
  SessionMember,
  SessionParticipant,
  Session,
  ShortlistPlayer,
  Shortlist,
  Slot,
  SportCityOverride,
  SportRequest,
  SportSkill,
  Sport,
  TeamMember,
  Team,
  Upload,
  UserRole,
  UserSport,
  User,
  VbMatchStats,
  VenueSport,
  Venue,
};

/** Every model, for the Sequelize connection (`src/config/database.config.ts`). */
export const models = [
  AcademyInvite,
  Academy,
  AnalyticsEvent,
  AppConfigEntry,
  AssessmentScore,
  Assessment,
  Attendance,
  AuditLog,
  Badge,
  BatchSchedule,
  Batch,
  Booking,
  ChatMessage,
  ChatThread,
  City,
  CoachScore,
  CoachSport,
  CoachTimeOff,
  Coach,
  CommentaryLine,
  CompetitionCategory,
  CompetitionEntryPlayer,
  CompetitionEntry,
  Competition,
  Consent,
  ContactRequest,
  Credential,
  Device,
  Enrolment,
  Favourite,
  FixtureRound,
  Follow,
  IdempotencyKey,
  Invoice,
  LeaderboardSnapshot,
  MatchAward,
  MatchConfirmation,
  MatchGame,
  MatchSetLineup,
  MatchSidePlayer,
  MatchSide,
  MatchSubstitution,
  MatchTimeout,
  Match,
  NotificationPref,
  Notification,
  ParentLinkInvite,
  ParentLink,
  Payment,
  Payout,
  PlaySession,
  PlayerBadge,
  PlayerCareerStats,
  PlayerMatchStats,
  PlayerRating,
  PlayerSport,
  Player,
  RallyAuditLog,
  RallyEvent,
  RallyTouch,
  RatingHistory,
  RefreshToken,
  Refund,
  Report,
  Review,
  SelectorProfile,
  SessionMember,
  SessionParticipant,
  Session,
  ShortlistPlayer,
  Shortlist,
  Slot,
  SportCityOverride,
  SportRequest,
  SportSkill,
  Sport,
  TeamMember,
  Team,
  Upload,
  UserRole,
  UserSport,
  User,
  VbMatchStats,
  VenueSport,
  Venue,
];
