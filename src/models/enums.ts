/**
 * The Postgres enum types created by the starting migration, as value lists
 * (for the models' columns) and as TypeScript unions.
 */
export const ATTENDANCE_SOURCE = ['COACH', 'QR', 'ADMIN'] as const;
export type AttendanceSource = (typeof ATTENDANCE_SOURCE)[number];

export const ATTENDANCE_STATUS = ['PRESENT', 'ABSENT', 'EXCUSED'] as const;
export type AttendanceStatus = (typeof ATTENDANCE_STATUS)[number];

export const BATCH_GENDER = ['OPEN', 'GIRLS', 'BOYS', 'WOMEN', 'MEN'] as const;
export type BatchGender = (typeof BATCH_GENDER)[number];

export const BATCH_STATUS = ['DRAFT', 'ACTIVE', 'PAUSED', 'CLOSED'] as const;
export type BatchStatus = (typeof BATCH_STATUS)[number];

export const BOOKING_STATUS = [
  'HELD',
  'CONFIRMED',
  'COMPLETED',
  'NO_SHOW',
  'CANCELLED_BY_STUDENT',
  'CANCELLED_BY_COACH',
  'EXPIRED',
] as const;
export type BookingStatus = (typeof BOOKING_STATUS)[number];

export const BOOKING_TYPE = ['TRIAL', 'ONE_ON_ONE'] as const;
export type BookingType = (typeof BOOKING_TYPE)[number];

export const CONSENT_TYPE = ['DATA_PROCESSING', 'LEADERBOARD_PUBLIC', 'MEDIA_PUBLIC'] as const;
export type ConsentType = (typeof CONSENT_TYPE)[number];

export const CREDENTIAL_TYPE = [
  'NIS',
  'SAI',
  'FEDERATION_LICENCE',
  'PLAYING_CERTIFICATE',
  'FIRST_AID',
  'POLICE_VERIFICATION',
  'OTHER',
] as const;
export type CredentialType = (typeof CREDENTIAL_TYPE)[number];

export const ENROLMENT_STATUS = [
  'WAITLISTED',
  'OFFERED',
  'PENDING_PAYMENT',
  'ACTIVE',
  'RENEWAL_DUE',
  'LAPSED',
  'CANCELLED',
  'EXPIRED',
] as const;
export type EnrolmentStatus = (typeof ENROLMENT_STATUS)[number];

export const FEE_TYPE = ['MONTHLY', 'PER_SESSION', 'PACKAGE'] as const;
export type FeeType = (typeof FEE_TYPE)[number];

export const GENDER_TYPE = ['MALE', 'FEMALE', 'OTHER', 'UNDISCLOSED'] as const;
export type GenderType = (typeof GENDER_TYPE)[number];

export const KYC_STATUS = ['NOT_STARTED', 'PENDING', 'PASSED', 'FAILED'] as const;
export type KycStatus = (typeof KYC_STATUS)[number];

export const LEADERBOARD_TYPE = ['COACH', 'PLAYER', 'ACADEMY', 'PLAYER_RATING'] as const;
export type LeaderboardType = (typeof LEADERBOARD_TYPE)[number];

export const LEVEL_TYPE = ['BEGINNER', 'INTERMEDIATE', 'ADVANCED', 'ELITE'] as const;
export type LevelType = (typeof LEVEL_TYPE)[number];

export const NOTIF_CHANNEL = ['PUSH', 'SMS', 'WHATSAPP', 'INBOX'] as const;
export type NotifChannel = (typeof NOTIF_CHANNEL)[number];

export const PAYMENT_PURPOSE = ['ENROLMENT', 'TRIAL', 'ONE_ON_ONE', 'RENEWAL'] as const;
export type PaymentPurpose = (typeof PAYMENT_PURPOSE)[number];

export const PAYMENT_STATUS = [
  'CREATED',
  'AUTHORIZED',
  'CAPTURED',
  'FAILED',
  'REFUNDED',
  'PARTIALLY_REFUNDED',
] as const;
export type PaymentStatus = (typeof PAYMENT_STATUS)[number];

export const PAYOUT_STATUS = ['PENDING', 'APPROVED', 'PROCESSING', 'PAID', 'FAILED'] as const;
export type PayoutStatus = (typeof PAYOUT_STATUS)[number];

export const REFUND_STATUS = [
  'REQUESTED',
  'PENDING_COACH',
  'PENDING_ADMIN',
  'APPROVED',
  'REJECTED',
  'PROCESSED',
  'FAILED',
] as const;
export type RefundStatus = (typeof REFUND_STATUS)[number];

export const REPORT_STATUS = ['OPEN', 'ACTIONED', 'DISMISSED'] as const;
export type ReportStatus = (typeof REPORT_STATUS)[number];

export const REVIEW_STATUS = ['PUBLISHED', 'FLAGGED', 'HIDDEN'] as const;
export type ReviewStatus = (typeof REVIEW_STATUS)[number];

export const ROLE_TYPE = ['STUDENT', 'PARENT', 'COACH', 'ACADEMY_ADMIN', 'PLATFORM_ADMIN', 'SELECTOR'] as const;
export type RoleType = (typeof ROLE_TYPE)[number];

export const SCOPE_TYPE = ['CITY', 'STATE', 'INDIA'] as const;
export type ScopeType = (typeof SCOPE_TYPE)[number];

export const SESSION_KIND = ['BATCH', 'ONE_ON_ONE'] as const;
export type SessionKind = (typeof SESSION_KIND)[number];

export const SESSION_STATUS = ['SCHEDULED', 'CANCELLED', 'COMPLETED'] as const;
export type SessionStatus = (typeof SESSION_STATUS)[number];

export const SLOT_STATUS = ['OPEN', 'HELD', 'BOOKED', 'BLOCKED', 'CANCELLED'] as const;
export type SlotStatus = (typeof SLOT_STATUS)[number];

export const VERIFICATION_STATUS = ['DRAFT', 'SUBMITTED', 'VERIFIED', 'REJECTED', 'SUSPENDED'] as const;
export type VerificationStatus = (typeof VERIFICATION_STATUS)[number];
