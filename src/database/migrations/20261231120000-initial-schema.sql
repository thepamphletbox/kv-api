-- WhistleUp's full schema, as one starting migration.
--
-- It replaces the 20 numbered Prisma migrations (0001_init to 0020_u18_teens)
-- used until the move to Sequelize, whose SQL and comments follow in order.
-- Two differences, with the same resulting schema: enum values added later sit
-- in their CREATE TYPE, and backfills of rows that can't exist yet are gone.
-- Never edit this file once applied: add a migration (src/database/README.md).

-- ---------- 0001_init ----------
-- KhelVeer Phase 1 · PostgreSQL 16 schema (reference DDL)
-- Source of truth for table/column names. The backend may express this via an ORM (e.g. Prisma),
-- but names, types, enums and constraints must match. Money = integer paise. Timestamps = timestamptz (UTC).
-- IDs = uuid (generate UUIDv7 in the application layer).

CREATE EXTENSION IF NOT EXISTS citext;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
-- Geo: PostGIS recommended in production. This file uses plain lat/lng + a btree index so it runs anywhere;
-- if PostGIS is available, add: geography(Point,4326) columns on venues.

------------------------------------------------------------
-- Enums
------------------------------------------------------------
CREATE TYPE role_type        AS ENUM ('STUDENT','PARENT','COACH','ACADEMY_ADMIN','PLATFORM_ADMIN','SELECTOR');
CREATE TYPE gender_type      AS ENUM ('MALE','FEMALE','OTHER','UNDISCLOSED');
CREATE TYPE batch_gender     AS ENUM ('OPEN','GIRLS','BOYS','WOMEN','MEN');
CREATE TYPE level_type       AS ENUM ('BEGINNER','INTERMEDIATE','ADVANCED','ELITE');
CREATE TYPE fee_type         AS ENUM ('MONTHLY','PER_SESSION','PACKAGE');
CREATE TYPE verification_status AS ENUM ('DRAFT','SUBMITTED','VERIFIED','REJECTED','SUSPENDED');
CREATE TYPE kyc_status       AS ENUM ('NOT_STARTED','PENDING','PASSED','FAILED');
CREATE TYPE credential_type  AS ENUM ('NIS','SAI','FEDERATION_LICENCE','PLAYING_CERTIFICATE','FIRST_AID','POLICE_VERIFICATION','OTHER');
CREATE TYPE batch_status     AS ENUM ('DRAFT','ACTIVE','PAUSED','CLOSED');
CREATE TYPE session_kind     AS ENUM ('BATCH','ONE_ON_ONE');
CREATE TYPE session_status   AS ENUM ('SCHEDULED','CANCELLED','COMPLETED');
CREATE TYPE slot_status      AS ENUM ('OPEN','HELD','BOOKED','BLOCKED','CANCELLED');
CREATE TYPE booking_type     AS ENUM ('TRIAL','ONE_ON_ONE');
CREATE TYPE booking_status   AS ENUM ('HELD','CONFIRMED','COMPLETED','NO_SHOW','CANCELLED_BY_STUDENT','CANCELLED_BY_COACH','EXPIRED');
CREATE TYPE enrolment_status AS ENUM ('WAITLISTED','OFFERED','PENDING_PAYMENT','ACTIVE','RENEWAL_DUE','LAPSED','CANCELLED','EXPIRED');
CREATE TYPE attendance_status AS ENUM ('PRESENT','ABSENT','EXCUSED');
CREATE TYPE attendance_source AS ENUM ('COACH','QR','ADMIN');
CREATE TYPE payment_status   AS ENUM ('CREATED','AUTHORIZED','CAPTURED','FAILED','REFUNDED','PARTIALLY_REFUNDED');
CREATE TYPE payment_purpose  AS ENUM ('ENROLMENT','TRIAL','ONE_ON_ONE','RENEWAL');
CREATE TYPE refund_status    AS ENUM ('REQUESTED','PENDING_COACH','PENDING_ADMIN','APPROVED','REJECTED','PROCESSED','FAILED');
CREATE TYPE payout_status    AS ENUM ('PENDING','APPROVED','PROCESSING','PAID','FAILED');
CREATE TYPE consent_type     AS ENUM ('DATA_PROCESSING','LEADERBOARD_PUBLIC','MEDIA_PUBLIC');
CREATE TYPE review_status    AS ENUM ('PUBLISHED','FLAGGED','HIDDEN');
CREATE TYPE report_status    AS ENUM ('OPEN','ACTIONED','DISMISSED');
CREATE TYPE leaderboard_type AS ENUM ('COACH','PLAYER','ACADEMY','PLAYER_RATING');
CREATE TYPE scope_type       AS ENUM ('CITY','STATE','INDIA');
CREATE TYPE notif_channel    AS ENUM ('PUSH','SMS','WHATSAPP','INBOX');

------------------------------------------------------------
-- Reference data
------------------------------------------------------------
CREATE TABLE cities (
  id           uuid PRIMARY KEY,
  name         text NOT NULL,
  state        text NOT NULL,
  lat          numeric(9,6) NOT NULL,
  lng          numeric(9,6) NOT NULL,
  is_active    boolean NOT NULL DEFAULT true,
  UNIQUE (name, state)
);

CREATE TABLE sports (
  code         text PRIMARY KEY,                -- e.g. 'VOLLEYBALL'
  name         text NOT NULL,
  name_hi      text,
  abbr         varchar(3) NOT NULL,
  color        char(7) NOT NULL,                 -- hex
  sort_order   int NOT NULL,
  enabled      boolean NOT NULL DEFAULT true,
  venue_types  jsonb NOT NULL DEFAULT '[]',      -- [{code,label}]
  attributes   jsonb NOT NULL DEFAULT '[]',      -- [{code,label,type,options[]}]
  updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sport_skills (
  sport_code   text NOT NULL REFERENCES sports(code),
  code         text NOT NULL,
  label        text NOT NULL,
  label_hi     text,
  sort_order   int NOT NULL,
  optional     boolean NOT NULL DEFAULT false,
  active       boolean NOT NULL DEFAULT true,
  PRIMARY KEY (sport_code, code)
);

CREATE TABLE sport_city_overrides (            -- BR-01 force enable
  sport_code   text NOT NULL REFERENCES sports(code),
  city_id      uuid NOT NULL REFERENCES cities(id),
  force_enabled boolean NOT NULL DEFAULT true,
  PRIMARY KEY (sport_code, city_id)
);

CREATE TABLE app_config (                      -- seed/config.json keys
  key          text PRIMARY KEY,
  value        jsonb NOT NULL,
  updated_by   uuid,
  updated_at   timestamptz NOT NULL DEFAULT now()
);

------------------------------------------------------------
-- Accounts
------------------------------------------------------------
CREATE TABLE users (
  id             uuid PRIMARY KEY,
  phone_e164     varchar(16) NOT NULL UNIQUE,     -- +91XXXXXXXXXX
  name           text,
  email          citext,
  avatar_key     text,                            -- object storage key
  language       varchar(5) NOT NULL DEFAULT 'en',
  city_id        uuid REFERENCES cities(id),
  last_active_role role_type,
  kyc_status     kyc_status NOT NULL DEFAULT 'NOT_STARTED',
  kyc_ref        text,                            -- provider reference only, never Aadhaar number
  whatsapp_opt_in boolean NOT NULL DEFAULT false,
  is_suspended   boolean NOT NULL DEFAULT false,
  deleted_at     timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE user_roles (
  user_id      uuid NOT NULL REFERENCES users(id),
  role         role_type NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, role)
);

CREATE TABLE refresh_tokens (
  id           uuid PRIMARY KEY,
  user_id      uuid NOT NULL REFERENCES users(id),
  token_hash   text NOT NULL,
  device_id    text,
  expires_at   timestamptz NOT NULL,
  revoked_at   timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE devices (                         -- push tokens
  id           uuid PRIMARY KEY,
  user_id      uuid NOT NULL REFERENCES users(id),
  platform     text NOT NULL CHECK (platform IN ('android','ios','web')),
  push_token   text NOT NULL,
  app_version  text,
  updated_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, push_token)
);

CREATE TABLE user_sports (                     -- S02 selection
  user_id      uuid NOT NULL REFERENCES users(id),
  sport_code   text NOT NULL REFERENCES sports(code),
  PRIMARY KEY (user_id, sport_code)
);

CREATE TABLE sport_requests (
  id           uuid PRIMARY KEY,
  user_id      uuid REFERENCES users(id),
  sport_code   text REFERENCES sports(code),     -- null if free-text sport
  sport_name   text,
  city_id      uuid REFERENCES cities(id),
  created_at   timestamptz NOT NULL DEFAULT now()
);

------------------------------------------------------------
-- Players (adults and children)
------------------------------------------------------------
CREATE TABLE players (
  id             uuid PRIMARY KEY,
  owner_user_id  uuid NOT NULL REFERENCES users(id),  -- adult themself, or parent for a child
  is_self        boolean NOT NULL,                     -- true = the account holder's own profile
  first_name     text NOT NULL,
  last_name      text NOT NULL,
  dob            date NOT NULL,
  gender         gender_type NOT NULL,
  city_id        uuid REFERENCES cities(id),
  avatar_key     text,
  height_cm      int,
  weight_kg      int,
  deleted_at     timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX one_self_player_per_user ON players(owner_user_id) WHERE is_self AND deleted_at IS NULL;

CREATE TABLE player_sports (
  player_id    uuid NOT NULL REFERENCES players(id),
  sport_code   text NOT NULL REFERENCES sports(code),
  level        level_type,
  attributes   jsonb NOT NULL DEFAULT '{}',          -- {POSITION:'Setter', ...} per sports.attributes
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (player_id, sport_code)
);

CREATE TABLE consents (                         -- BR-40
  id             uuid PRIMARY KEY,
  player_id      uuid NOT NULL REFERENCES players(id),
  parent_user_id uuid NOT NULL REFERENCES users(id),
  type           consent_type NOT NULL,
  granted        boolean NOT NULL,
  text_version   text NOT NULL,
  method         text NOT NULL,                     -- e.g. 'IN_APP_CHECKBOX_AFTER_KYC'
  ip             inet,
  device_id      text,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX consents_player_type ON consents(player_id, type, created_at DESC);

------------------------------------------------------------
-- Coaches, academies, venues
------------------------------------------------------------
CREATE TABLE academies (
  id             uuid PRIMARY KEY,
  name           text NOT NULL,
  admin_user_id  uuid NOT NULL REFERENCES users(id),
  city_id        uuid REFERENCES cities(id),
  logo_key       text,
  payout_to_academy boolean NOT NULL DEFAULT false,
  created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE coaches (
  id             uuid PRIMARY KEY,
  user_id        uuid NOT NULL UNIQUE REFERENCES users(id),
  display_name   text NOT NULL,
  bio            text,
  languages      text[] NOT NULL DEFAULT '{}',
  photo_key      text,
  police_verified boolean NOT NULL DEFAULT false,
  first_verified_at timestamptz,                    -- for BR-37 commission-free window
  academy_id     uuid REFERENCES academies(id),
  gstin          varchar(15),
  payout_method  text CHECK (payout_method IN ('UPI','BANK')),
  payout_masked  text,                              -- e.g. 'ravi@okhdfc' masked / 'XXXX1234'
  payout_ref     text,                              -- provider fund-account id
  payout_verified boolean NOT NULL DEFAULT false,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE coach_sports (
  coach_id       uuid NOT NULL REFERENCES coaches(id),
  sport_code     text NOT NULL REFERENCES sports(code),
  years_coaching int NOT NULL CHECK (years_coaching BETWEEN 0 AND 60),
  playing_level  text,                              -- CLUB/DISTRICT/STATE/NATIONAL/PRO/INTERNATIONAL
  specialisations text[] NOT NULL DEFAULT '{}',
  headline       text,                              -- e.g. 'Setter & serve specialist'
  min_age        int, max_age int,
  status         verification_status NOT NULL DEFAULT 'DRAFT',
  rejection_reason text,
  verified_at    timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (coach_id, sport_code)
);

CREATE TABLE credentials (
  id             uuid PRIMARY KEY,
  coach_id       uuid NOT NULL REFERENCES coaches(id),
  sport_code     text REFERENCES sports(code),     -- null = applies to all sports (e.g. police, first aid)
  type           credential_type NOT NULL,
  issuer         text,
  year           int,
  file_key       text NOT NULL,
  verified       boolean NOT NULL DEFAULT false,
  created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE venues (
  id             uuid PRIMARY KEY,
  owner_coach_id uuid REFERENCES coaches(id),
  academy_id     uuid REFERENCES academies(id),
  name           text NOT NULL,
  address        text NOT NULL,
  area           text,                              -- locality shown on cards
  city_id        uuid NOT NULL REFERENCES cities(id),
  pincode        varchar(6),
  lat            numeric(9,6) NOT NULL,
  lng            numeric(9,6) NOT NULL,
  facilities     text[] NOT NULL DEFAULT '{}',
  photo_keys     text[] NOT NULL DEFAULT '{}',
  created_at     timestamptz NOT NULL DEFAULT now(),
  CHECK (owner_coach_id IS NOT NULL OR academy_id IS NOT NULL)
);
CREATE INDEX venues_city_latlng ON venues(city_id, lat, lng);

CREATE TABLE venue_sports (
  venue_id       uuid NOT NULL REFERENCES venues(id),
  sport_code     text NOT NULL REFERENCES sports(code),
  venue_type     text NOT NULL,                     -- one of sports.venue_types[].code
  PRIMARY KEY (venue_id, sport_code)
);

------------------------------------------------------------
-- Batches, sessions, slots
------------------------------------------------------------
CREATE TABLE batches (
  id             uuid PRIMARY KEY,
  coach_id       uuid NOT NULL REFERENCES coaches(id),
  sport_code     text NOT NULL REFERENCES sports(code),
  venue_id       uuid NOT NULL REFERENCES venues(id),
  title          varchar(40) NOT NULL,
  level          level_type NOT NULL,
  min_age        int NOT NULL CHECK (min_age BETWEEN 3 AND 90),
  max_age        int NOT NULL CHECK (max_age BETWEEN 3 AND 99),
  gender         batch_gender NOT NULL DEFAULT 'OPEN',
  capacity       int NOT NULL CHECK (capacity BETWEEN 1 AND 60),
  fee_type       fee_type NOT NULL,
  fee_paise      int NOT NULL CHECK (fee_paise BETWEEN 0 AND 5000000),
  package_sessions int,                             -- PACKAGE only
  package_valid_days int,                           -- PACKAGE only
  quarterly_enabled boolean NOT NULL DEFAULT false,
  quarterly_discount_pct int NOT NULL DEFAULT 0 CHECK (quarterly_discount_pct BETWEEN 0 AND 30),
  trial_allowed  boolean NOT NULL DEFAULT true,
  trial_fee_paise int NOT NULL DEFAULT 0,
  custom_skills  jsonb NOT NULL DEFAULT '[]',       -- BR-13: [{code,label}] max 3
  start_date     date NOT NULL,
  end_date       date,
  status         batch_status NOT NULL DEFAULT 'DRAFT',
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CHECK (max_age >= min_age),
  CHECK (jsonb_array_length(custom_skills) <= 3)
);
CREATE INDEX batches_search ON batches(sport_code, status);

CREATE TABLE batch_schedule (                    -- weekly pattern
  id             uuid PRIMARY KEY,
  batch_id       uuid NOT NULL REFERENCES batches(id),
  weekday        smallint NOT NULL CHECK (weekday BETWEEN 1 AND 7),  -- ISO: 1=Mon
  start_time     time NOT NULL,                     -- IST wall clock
  duration_min   int NOT NULL CHECK (duration_min BETWEEN 30 AND 240)
);

CREATE TABLE sessions (
  id             uuid PRIMARY KEY,
  kind           session_kind NOT NULL,
  batch_id       uuid REFERENCES batches(id),
  coach_id       uuid NOT NULL REFERENCES coaches(id),
  sport_code     text NOT NULL REFERENCES sports(code),
  venue_id       uuid NOT NULL REFERENCES venues(id),
  starts_at      timestamptz NOT NULL,
  ends_at        timestamptz NOT NULL,
  status         session_status NOT NULL DEFAULT 'SCHEDULED',
  cancel_reason  text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at),
  CHECK ((kind = 'BATCH') = (batch_id IS NOT NULL))
);
CREATE INDEX sessions_coach_time ON sessions(coach_id, starts_at);
CREATE UNIQUE INDEX sessions_batch_start ON sessions(batch_id, starts_at) WHERE batch_id IS NOT NULL;

CREATE TABLE slots (                            -- 1-on-1 availability (BR-18)
  id             uuid PRIMARY KEY,
  coach_id       uuid NOT NULL REFERENCES coaches(id),
  sport_code     text NOT NULL REFERENCES sports(code),
  venue_id       uuid NOT NULL REFERENCES venues(id),
  starts_at      timestamptz NOT NULL,
  duration_min   int NOT NULL CHECK (duration_min IN (30,45,60,90)),
  buffer_min     int NOT NULL DEFAULT 0 CHECK (buffer_min BETWEEN 0 AND 30),
  price_paise    int NOT NULL CHECK (price_paise >= 0),
  status         slot_status NOT NULL DEFAULT 'OPEN',
  repeat_group_id uuid,                             -- slots created by one weekly-repeat request
  block_reason   text,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX slots_coach_time ON slots(coach_id, starts_at);

------------------------------------------------------------
-- Bookings & enrolments
------------------------------------------------------------
CREATE TABLE bookings (                         -- trials and 1-on-1
  id             uuid PRIMARY KEY,
  type           booking_type NOT NULL,
  player_id      uuid NOT NULL REFERENCES players(id),
  booked_by_user_id uuid NOT NULL REFERENCES users(id),
  coach_id       uuid NOT NULL REFERENCES coaches(id),
  sport_code     text NOT NULL REFERENCES sports(code),
  session_id     uuid REFERENCES sessions(id),     -- trial on a batch session
  slot_id        uuid REFERENCES slots(id),        -- trial or 1-on-1 on a slot
  price_paise    int NOT NULL DEFAULT 0,
  status         booking_status NOT NULL DEFAULT 'HELD',
  hold_expires_at timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  CHECK (session_id IS NOT NULL OR slot_id IS NOT NULL)
);
-- BR-32: one trial per player per coach per sport (excluding expired/cancelled)
CREATE UNIQUE INDEX one_trial_per_player_coach_sport ON bookings(player_id, coach_id, sport_code)
  WHERE type = 'TRIAL' AND status IN ('HELD','CONFIRMED','COMPLETED','NO_SHOW');

CREATE TABLE enrolments (
  id             uuid PRIMARY KEY,
  batch_id       uuid NOT NULL REFERENCES batches(id),
  player_id      uuid NOT NULL REFERENCES players(id),
  enrolled_by_user_id uuid NOT NULL REFERENCES users(id),
  status         enrolment_status NOT NULL,
  plan           text NOT NULL CHECK (plan IN ('MONTHLY','QUARTERLY','PER_SESSION','PACKAGE')),
  cycle_start    date,
  cycle_end      date,
  sessions_remaining int,                           -- PACKAGE
  waitlist_position int,
  offer_expires_at timestamptz,
  hold_expires_at timestamptz,
  autopay_mandate_id text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX one_live_enrolment ON enrolments(batch_id, player_id)
  WHERE status IN ('WAITLISTED','OFFERED','PENDING_PAYMENT','ACTIVE','RENEWAL_DUE');
CREATE INDEX enrolments_batch_status ON enrolments(batch_id, status);

CREATE TABLE session_participants (            -- who is expected at a session (materialised for roster)
  session_id     uuid NOT NULL REFERENCES sessions(id),
  player_id      uuid NOT NULL REFERENCES players(id),
  enrolment_id   uuid REFERENCES enrolments(id),
  booking_id     uuid REFERENCES bookings(id),
  is_trial       boolean NOT NULL DEFAULT false,
  PRIMARY KEY (session_id, player_id)
);

CREATE TABLE attendance (
  session_id     uuid NOT NULL REFERENCES sessions(id),
  player_id      uuid NOT NULL REFERENCES players(id),
  status         attendance_status NOT NULL,
  source         attendance_source NOT NULL,
  marked_by_user_id uuid REFERENCES users(id),
  marked_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (session_id, player_id)
);

------------------------------------------------------------
-- Money
------------------------------------------------------------
CREATE TABLE payments (
  id             uuid PRIMARY KEY,
  payer_user_id  uuid NOT NULL REFERENCES users(id),
  purpose        payment_purpose NOT NULL,
  enrolment_id   uuid REFERENCES enrolments(id),
  booking_id     uuid REFERENCES bookings(id),
  coach_id       uuid NOT NULL REFERENCES coaches(id),
  amount_paise   int NOT NULL CHECK (amount_paise > 0),
  commission_paise int NOT NULL DEFAULT 0,
  status         payment_status NOT NULL DEFAULT 'CREATED',
  gateway        text NOT NULL,                     -- e.g. 'razorpay'
  gateway_order_id text UNIQUE,
  gateway_payment_id text UNIQUE,
  method         text,                              -- upi/card/netbanking
  failure_reason text,
  idempotency_key text NOT NULL UNIQUE,
  captured_at    timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CHECK (enrolment_id IS NOT NULL OR booking_id IS NOT NULL)
);
CREATE INDEX payments_coach_captured ON payments(coach_id, captured_at);

CREATE TABLE invoices (
  id             uuid PRIMARY KEY,
  payment_id     uuid NOT NULL UNIQUE REFERENCES payments(id),
  number         text NOT NULL UNIQUE,              -- KV/2026-27/000123
  coach_gstin    varchar(15),
  amount_paise   int NOT NULL,
  pdf_key        text,
  issued_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE refunds (
  id             uuid PRIMARY KEY,
  payment_id     uuid NOT NULL REFERENCES payments(id),
  requested_by_user_id uuid REFERENCES users(id),
  computed_paise int NOT NULL,                      -- BR-38 computed
  approved_paise int,
  status         refund_status NOT NULL DEFAULT 'REQUESTED',
  reason         text,
  decision_note  text,
  gateway_refund_id text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE payouts (
  id             uuid PRIMARY KEY,
  coach_id       uuid REFERENCES coaches(id),
  academy_id     uuid REFERENCES academies(id),
  period_start   date NOT NULL,
  period_end     date NOT NULL,
  gross_paise    int NOT NULL,
  commission_paise int NOT NULL,
  gst_on_commission_paise int NOT NULL,
  refunds_paise  int NOT NULL,
  net_paise      int NOT NULL,
  status         payout_status NOT NULL DEFAULT 'PENDING',
  gateway_payout_id text,
  statement_key  text,
  scheduled_for  date NOT NULL,
  paid_at        timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  CHECK (coach_id IS NOT NULL OR academy_id IS NOT NULL)
);

CREATE TABLE payout_items (
  payout_id      uuid NOT NULL REFERENCES payouts(id),
  payment_id     uuid REFERENCES payments(id),
  refund_id      uuid REFERENCES refunds(id),
  amount_paise   int NOT NULL,                      -- negative for refunds
  CHECK (payment_id IS NOT NULL OR refund_id IS NOT NULL)
);

------------------------------------------------------------
-- Skills, ratings, reviews, leaderboards
------------------------------------------------------------
CREATE TABLE assessments (
  id             uuid PRIMARY KEY,
  player_id      uuid NOT NULL REFERENCES players(id),
  coach_id       uuid NOT NULL REFERENCES coaches(id),
  sport_code     text NOT NULL REFERENCES sports(code),
  batch_id       uuid REFERENCES batches(id),
  period_month   date NOT NULL,                     -- first day of month (BR-47)
  note           varchar(300),
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (player_id, sport_code, coach_id, period_month)
);

CREATE TABLE assessment_scores (
  assessment_id  uuid NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
  skill_code     text NOT NULL,                     -- template skill code or custom skill code
  is_custom      boolean NOT NULL DEFAULT false,
  score          smallint NOT NULL CHECK (score BETWEEN 1 AND 10),
  PRIMARY KEY (assessment_id, skill_code)
);

CREATE TABLE player_ratings (                   -- BR-22, latest value per player-sport
  player_id      uuid NOT NULL REFERENCES players(id),
  sport_code     text NOT NULL REFERENCES sports(code),
  rating         int,                               -- null = not yet eligible
  mean_skill     numeric(4,2),
  verified_factor numeric(3,2),
  attendance_factor numeric(3,2),
  computed_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (player_id, sport_code)
);

CREATE TABLE coach_scores (                     -- BR-20, latest value per coach-sport
  coach_id       uuid NOT NULL REFERENCES coaches(id),
  sport_code     text NOT NULL REFERENCES sports(code),
  score          int NOT NULL CHECK (score BETWEEN 0 AND 1000),
  r_reviews      numeric(5,4) NOT NULL,
  r_retention    numeric(5,4) NOT NULL,
  r_improvement  numeric(5,4) NOT NULL,
  r_verification numeric(5,4) NOT NULL,
  r_responsiveness numeric(5,4) NOT NULL,
  review_count   int NOT NULL,
  review_avg     numeric(3,2),
  active_students int NOT NULL,
  retention_pct  int,
  computed_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (coach_id, sport_code)
);

CREATE TABLE leaderboard_snapshots (            -- BR-23 weekly
  id             uuid PRIMARY KEY,
  type           leaderboard_type NOT NULL,
  sport_code     text NOT NULL REFERENCES sports(code),
  scope          scope_type NOT NULL,
  scope_value    text,                              -- city id / state name / null for India
  segment        text NOT NULL DEFAULT 'ALL',       -- e.g. 'F:U23' for player boards
  taken_at       timestamptz NOT NULL,
  entries        jsonb NOT NULL                     -- [{entityId, rank, score}]
);
CREATE INDEX leaderboard_lookup ON leaderboard_snapshots(type, sport_code, scope, scope_value, segment, taken_at DESC);

CREATE TABLE badges (
  code           text PRIMARY KEY,
  sport_code     text REFERENCES sports(code),
  label          text NOT NULL,
  rule           jsonb NOT NULL
);

CREATE TABLE player_badges (
  player_id      uuid NOT NULL REFERENCES players(id),
  badge_code     text NOT NULL REFERENCES badges(code),
  sport_code     text REFERENCES sports(code),
  awarded_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (player_id, badge_code)
);

CREATE TABLE reviews (
  id             uuid PRIMARY KEY,
  coach_id       uuid NOT NULL REFERENCES coaches(id),
  sport_code     text NOT NULL REFERENCES sports(code),
  player_id      uuid NOT NULL REFERENCES players(id),
  author_user_id uuid NOT NULL REFERENCES users(id),
  enrolment_id   uuid REFERENCES enrolments(id),
  booking_id     uuid REFERENCES bookings(id),
  stars          smallint NOT NULL CHECK (stars BETWEEN 1 AND 5),
  tags           text[] NOT NULL DEFAULT '{}',
  body           varchar(500),
  coach_reply    varchar(300),
  status         review_status NOT NULL DEFAULT 'PUBLISHED',
  editable_until timestamptz NOT NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  CHECK (enrolment_id IS NOT NULL OR booking_id IS NOT NULL)
);
CREATE UNIQUE INDEX one_review_per_enrolment ON reviews(enrolment_id) WHERE enrolment_id IS NOT NULL;

CREATE TABLE favourites (
  user_id        uuid NOT NULL REFERENCES users(id),
  coach_id       uuid NOT NULL REFERENCES coaches(id),
  seat_alert_batch_id uuid REFERENCES batches(id),
  created_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, coach_id)
);

------------------------------------------------------------
-- Chat, notifications, moderation, audit
------------------------------------------------------------
CREATE TABLE chat_threads (
  id             uuid PRIMARY KEY,
  coach_id       uuid NOT NULL REFERENCES coaches(id),
  member_user_id uuid NOT NULL REFERENCES users(id),     -- student or parent
  sport_code     text REFERENCES sports(code),
  started_by_user_id uuid NOT NULL REFERENCES users(id),
  first_response_at timestamptz,                         -- for BR-20 RESP
  last_message_at timestamptz,
  blocked_by_user_id uuid REFERENCES users(id),
  created_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (coach_id, member_user_id)
);

CREATE TABLE chat_messages (
  id             uuid PRIMARY KEY,
  thread_id      uuid NOT NULL REFERENCES chat_threads(id),
  sender_user_id uuid NOT NULL REFERENCES users(id),
  body           text,
  image_key      text,
  masked         boolean NOT NULL DEFAULT false,         -- BR-50 contact masking applied
  created_at     timestamptz NOT NULL DEFAULT now(),
  read_at        timestamptz,
  CHECK (body IS NOT NULL OR image_key IS NOT NULL)
);
CREATE INDEX chat_messages_thread ON chat_messages(thread_id, created_at);

CREATE TABLE notifications (
  id             uuid PRIMARY KEY,
  user_id        uuid NOT NULL REFERENCES users(id),
  event          text NOT NULL,                          -- e.g. SESSION_CANCELLED
  title          text NOT NULL,
  body           text NOT NULL,
  deep_link      text,                                   -- khelveer://sessions/{id}
  channels       notif_channel[] NOT NULL,
  read_at        timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notifications_user ON notifications(user_id, created_at DESC);

CREATE TABLE notification_prefs (
  user_id        uuid NOT NULL REFERENCES users(id),
  category       text NOT NULL,                          -- REMINDERS, PAYMENTS, ATTENDANCE, MARKETING...
  enabled        boolean NOT NULL DEFAULT true,
  PRIMARY KEY (user_id, category)
);

CREATE TABLE reports (
  id             uuid PRIMARY KEY,
  reporter_user_id uuid NOT NULL REFERENCES users(id),
  target_type    text NOT NULL CHECK (target_type IN ('REVIEW','CHAT_THREAD','COACH','USER')),
  target_id      uuid NOT NULL,
  reason         text NOT NULL,
  status         report_status NOT NULL DEFAULT 'OPEN',
  resolution_note text,
  created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE uploads (
  key            text PRIMARY KEY,
  owner_user_id  uuid NOT NULL REFERENCES users(id),
  purpose        text NOT NULL,                          -- AVATAR, CREDENTIAL, VENUE_PHOTO, CHAT_IMAGE
  content_type   text NOT NULL,
  size_bytes     int NOT NULL,
  scanned        boolean NOT NULL DEFAULT false,
  created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE idempotency_keys (
  key            text PRIMARY KEY,
  user_id        uuid NOT NULL,
  request_hash   text NOT NULL,
  response_status int,
  response_body  jsonb,
  created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE audit_log (
  id             bigserial PRIMARY KEY,
  actor_user_id  uuid,
  action         text NOT NULL,                          -- e.g. COACH_VERIFIED, REFUND_APPROVED, CONFIG_UPDATED
  entity_type    text NOT NULL,
  entity_id      text NOT NULL,
  before         jsonb,
  after          jsonb,
  created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE analytics_events (
  id             bigserial PRIMARY KEY,
  user_hash      text,
  name           text NOT NULL,
  props          jsonb NOT NULL DEFAULT '{}',
  occurred_at    timestamptz NOT NULL,
  received_at    timestamptz NOT NULL DEFAULT now()
);

-- ---------- 0002_coach_time_off ----------
-- Time off blocks (US-SLOT-01, BR-17). Additive to the reference DDL: the spec has no table for blocked ranges.
CREATE TABLE coach_time_off (
  id          uuid PRIMARY KEY,
  coach_id    uuid NOT NULL REFERENCES coaches(id),
  venue_id    uuid REFERENCES venues(id),          -- null = all venues
  starts_at   timestamptz NOT NULL,
  ends_at     timestamptz NOT NULL,
  reason      text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at)
);
CREATE INDEX coach_time_off_coach_time ON coach_time_off(coach_id, starts_at);

-- ---------- 0003_enrolment_end_flag ----------
-- "Stop renewal" (US-PAY-02/BR-35): the enrolment stays ACTIVE until cycle end, then closes. Additive to the reference DDL.
ALTER TABLE enrolments ADD COLUMN ends_at_cycle_end boolean NOT NULL DEFAULT false;

-- ---------- 0004_payment_autopay_flag ----------
-- Remember that the payer opted into UPI AutoPay when the order was created, so capture can create the mandate (US-PAY-02).
ALTER TABLE payments ADD COLUMN autopay_requested boolean NOT NULL DEFAULT false;

-- ---------- 0005_academy_invites ----------
-- US-ACAD-01: an academy invites a coach by phone; the coach accepts or declines from their own account.
CREATE TABLE academy_invites (
  id          uuid PRIMARY KEY,
  academy_id  uuid NOT NULL REFERENCES academies(id),
  phone_e164  varchar(16) NOT NULL,
  status      text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','ACCEPTED','DECLINED','CANCELLED')),
  invited_by_user_id uuid NOT NULL REFERENCES users(id),
  created_at  timestamptz NOT NULL DEFAULT now(),
  decided_at  timestamptz
);
CREATE UNIQUE INDEX academy_invites_pending ON academy_invites(academy_id, phone_e164) WHERE status = 'PENDING';
CREATE INDEX academy_invites_phone ON academy_invites(phone_e164, status);

-- ---------- 0006_user_location ----------
-- Onboarding location capture: coarse (2 decimals, ~1 km) coordinates for privacy; city_id stays the source of truth.
ALTER TABLE users ADD COLUMN lat numeric(5,2), ADD COLUMN lng numeric(5,2);

-- ---------- 0007_phase2_matches ----------
-- Phase 2 (P2-A): friendly matches, rallies, commentary, confirmations, rating and career stats.
-- Statuses and enums are text + CHECK (easy to extend). competition_id has no FK until P2-B adds competitions.

CREATE TABLE matches (
  id uuid PRIMARY KEY,
  kind text NOT NULL DEFAULT 'FRIENDLY' CHECK (kind IN ('FRIENDLY','TOURNAMENT')),
  competition_id uuid,
  sport_code text NOT NULL REFERENCES sports(code),
  category text NOT NULL CHECK (category IN ('SINGLES','DOUBLES','MIXED_DOUBLES')),
  status text NOT NULL DEFAULT 'SCHEDULED' CHECK (status IN ('SCHEDULED','LIVE','SUBMITTED','CONFIRMED','DISPUTED','VOIDED')),
  created_by_user_id uuid NOT NULL REFERENCES users(id),
  scorer_user_id uuid REFERENCES users(id),
  court text,
  scheduled_at timestamptz,
  started_at timestamptz,
  ended_at timestamptz,
  submitted_at timestamptz,
  submitted_by_user_id uuid REFERENCES users(id),
  confirmed_at timestamptz,
  winner_side smallint CHECK (winner_side IN (1,2)),
  result_reason text NOT NULL DEFAULT 'COMPLETED' CHECK (result_reason IN ('COMPLETED','RETIREMENT','WALKOVER')),
  result_note text,
  format text NOT NULL DEFAULT 'BEST_OF_3' CHECK (format IN ('SINGLE_GAME','BEST_OF_3','BEST_OF_5')),
  points_per_game smallint NOT NULL DEFAULT 21 CHECK (points_per_game IN (11,15,21)),
  deuce_enabled boolean NOT NULL DEFAULT true,
  fun_commentary boolean NOT NULL DEFAULT true,
  locale text NOT NULL DEFAULT 'en' CHECK (locale IN ('en','hi')),
  rated boolean NOT NULL DEFAULT false,
  player_of_match_id uuid REFERENCES players(id),
  dispute_reason text,
  disputed_by_user_id uuid REFERENCES users(id),
  resolved_by_user_id uuid REFERENCES users(id),
  rally_version integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX matches_status_idx ON matches(status, started_at DESC);
CREATE INDEX matches_creator_idx ON matches(created_by_user_id, created_at DESC);
CREATE INDEX matches_scorer_idx ON matches(scorer_user_id) WHERE scorer_user_id IS NOT NULL;

CREATE TABLE match_sides (
  match_id uuid NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  side_no smallint NOT NULL CHECK (side_no IN (1,2)),
  games_won smallint NOT NULL DEFAULT 0,
  points_won integer NOT NULL DEFAULT 0,
  PRIMARY KEY (match_id, side_no)
);

CREATE TABLE match_side_players (
  id uuid PRIMARY KEY,
  match_id uuid NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  side_no smallint NOT NULL CHECK (side_no IN (1,2)),
  slot_no smallint NOT NULL CHECK (slot_no IN (1,2)),
  player_id uuid REFERENCES players(id),
  status text NOT NULL DEFAULT 'INVITED' CHECK (status IN ('INVITED','ACCEPTED','DECLINED')),
  parent_approval text NOT NULL DEFAULT 'NOT_REQUIRED' CHECK (parent_approval IN ('NOT_REQUIRED','PENDING','APPROVED','DECLINED')),
  parent_user_id uuid REFERENCES users(id),
  invite_token text UNIQUE,
  invite_phone text,
  invite_name text,
  accepted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (match_id, side_no, slot_no)
);
CREATE UNIQUE INDEX match_side_players_player_uq ON match_side_players(match_id, player_id) WHERE player_id IS NOT NULL;
CREATE INDEX match_side_players_player_idx ON match_side_players(player_id);

CREATE TABLE match_games (
  match_id uuid NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  game_no smallint NOT NULL,
  side1_points smallint NOT NULL DEFAULT 0,
  side2_points smallint NOT NULL DEFAULT 0,
  winner_side smallint CHECK (winner_side IN (1,2)),
  PRIMARY KEY (match_id, game_no)
);

CREATE TABLE rally_events (
  id uuid PRIMARY KEY,
  match_id uuid NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  game_no smallint NOT NULL,
  seq integer NOT NULL,
  server_player_id uuid REFERENCES players(id),
  last_hitter_player_id uuid REFERENCES players(id),
  shot_type text CHECK (shot_type IN ('SMASH','CLEAR','DROP','NET','DRIVE','LIFT','SERVE')),
  zone_row text CHECK (zone_row IN ('FRONT','MID','BACK')),
  zone_col text CHECK (zone_col IN ('LEFT','CENTRE','RIGHT')),
  result text CHECK (result IN ('WINNER','UNFORCED_ERROR','FORCED_ERROR','SERVICE_FAULT')),
  point_winner_side smallint NOT NULL CHECK (point_winner_side IN (1,2)),
  score_after jsonb NOT NULL,
  undone_at timestamptz,
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (match_id, seq)
);

CREATE TABLE rally_audit_log (
  id uuid PRIMARY KEY,
  rally_id uuid NOT NULL REFERENCES rally_events(id) ON DELETE CASCADE,
  match_id uuid NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  action text NOT NULL CHECK (action IN ('ADD','UNDO','EDIT')),
  actor_id uuid NOT NULL REFERENCES users(id),
  at timestamptz NOT NULL DEFAULT now(),
  before jsonb,
  after jsonb
);
CREATE INDEX rally_audit_match_idx ON rally_audit_log(match_id, at);

CREATE TABLE commentary_lines (
  id uuid PRIMARY KEY,
  match_id uuid NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  rally_id uuid REFERENCES rally_events(id) ON DELETE CASCADE,
  seq integer NOT NULL,
  kind text NOT NULL CHECK (kind IN ('RALLY','GAME_POINT','MATCH_POINT','DEUCE','STREAK','COMEBACK','GAME_END','MATCH_END')),
  tone text NOT NULL CHECK (tone IN ('NEUTRAL','FUN','KIND')),
  text_en text NOT NULL,
  text_hi text,
  retracted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (match_id, seq)
);

CREATE TABLE match_confirmations (
  id uuid PRIMARY KEY,
  match_id uuid NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  side_no smallint NOT NULL CHECK (side_no IN (1,2)),
  user_id uuid NOT NULL REFERENCES users(id),
  player_id uuid REFERENCES players(id),
  decision text NOT NULL CHECK (decision IN ('CONFIRM','DISPUTE')),
  reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (match_id, side_no)
);

CREATE TABLE player_match_stats (
  match_id uuid NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  player_id uuid NOT NULL REFERENCES players(id),
  side_no smallint NOT NULL,
  won boolean NOT NULL,
  games_won smallint NOT NULL DEFAULT 0,
  games_lost smallint NOT NULL DEFAULT 0,
  points_won integer NOT NULL DEFAULT 0,
  points_lost integer NOT NULL DEFAULT 0,
  winners integer NOT NULL DEFAULT 0,
  smashes integer NOT NULL DEFAULT 0,
  unforced_errors integer NOT NULL DEFAULT 0,
  forced_errors integer NOT NULL DEFAULT 0,
  service_faults integer NOT NULL DEFAULT 0,
  longest_streak integer NOT NULL DEFAULT 0,
  PRIMARY KEY (match_id, player_id)
);
CREATE INDEX player_match_stats_player_idx ON player_match_stats(player_id);

CREATE TABLE rating_history (
  id uuid PRIMARY KEY,
  player_id uuid NOT NULL REFERENCES players(id),
  sport_code text NOT NULL REFERENCES sports(code),
  match_id uuid NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  rating_before double precision NOT NULL,
  rating_after double precision NOT NULL,
  delta double precision NOT NULL,
  k integer NOT NULL,
  expected double precision NOT NULL,
  margin_mult double precision NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (match_id, player_id)
);
CREATE INDEX rating_history_player_idx ON rating_history(player_id, sport_code, created_at DESC);

CREATE TABLE player_career_stats (
  player_id uuid NOT NULL REFERENCES players(id),
  sport_code text NOT NULL REFERENCES sports(code),
  matches integer NOT NULL DEFAULT 0,
  wins integer NOT NULL DEFAULT 0,
  losses integer NOT NULL DEFAULT 0,
  games_for integer NOT NULL DEFAULT 0,
  games_against integer NOT NULL DEFAULT 0,
  points_for integer NOT NULL DEFAULT 0,
  points_against integer NOT NULL DEFAULT 0,
  smashes integer NOT NULL DEFAULT 0,
  unforced_errors integer NOT NULL DEFAULT 0,
  service_faults integer NOT NULL DEFAULT 0,
  rating double precision NOT NULL DEFAULT 1000,
  rated_matches integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (player_id, sport_code)
);
CREATE INDEX player_career_board_idx ON player_career_stats(sport_code, rated_matches, rating DESC);

-- ---------- 0008_phase2_tournaments_selector ----------
-- Phase 2 (P2-B tournaments, P2-C selector)

CREATE TABLE competitions (
  id uuid PRIMARY KEY,
  organiser_user_id uuid NOT NULL REFERENCES users(id),
  name text NOT NULL,
  description text,
  sport_code text NOT NULL REFERENCES sports(code),
  status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','ENTRIES_OPEN','ENTRIES_CLOSED','LIVE','COMPLETED','CANCELLED')),
  city_id uuid REFERENCES cities(id),
  venue_name text,
  starts_on date,
  ends_on date,
  fun_commentary boolean NOT NULL DEFAULT false,
  scorer_user_ids uuid[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX competitions_status_idx ON competitions(status, starts_on);

CREATE TABLE competition_categories (
  id uuid PRIMARY KEY,
  competition_id uuid NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
  category text NOT NULL CHECK (category IN ('SINGLES','DOUBLES','MIXED_DOUBLES')),
  fixture_type text NOT NULL DEFAULT 'KNOCKOUT' CHECK (fixture_type IN ('KNOCKOUT','ROUND_ROBIN')),
  format text NOT NULL DEFAULT 'BEST_OF_3' CHECK (format IN ('SINGLE_GAME','BEST_OF_3','BEST_OF_5')),
  points_per_game smallint NOT NULL DEFAULT 21 CHECK (points_per_game IN (11,15,21)),
  deuce boolean NOT NULL DEFAULT true,
  max_entries integer,
  fixture_generated boolean NOT NULL DEFAULT false,
  UNIQUE (competition_id, category)
);

CREATE TABLE competition_entries (
  id uuid PRIMARY KEY,
  competition_id uuid NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
  category text NOT NULL,
  status text NOT NULL DEFAULT 'CONFIRMED' CHECK (status IN ('PENDING_PARTNER','PENDING_PARENT','CONFIRMED','WITHDRAWN')),
  seed integer,
  created_by_user_id uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX competition_entries_idx ON competition_entries(competition_id, category);

CREATE TABLE competition_entry_players (
  entry_id uuid NOT NULL REFERENCES competition_entries(id) ON DELETE CASCADE,
  slot_no smallint NOT NULL CHECK (slot_no IN (1,2)),
  player_id uuid NOT NULL REFERENCES players(id),
  accepted boolean NOT NULL DEFAULT false,
  PRIMARY KEY (entry_id, slot_no)
);
CREATE INDEX competition_entry_players_player_idx ON competition_entry_players(player_id);

CREATE TABLE fixtures_rounds (
  id uuid PRIMARY KEY,
  competition_id uuid NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
  category text NOT NULL,
  round_no smallint NOT NULL,
  name text NOT NULL,
  UNIQUE (competition_id, category, round_no)
);

ALTER TABLE matches
  ADD COLUMN round_id uuid REFERENCES fixtures_rounds(id),
  ADD COLUMN position smallint,
  ADD COLUMN next_match_id uuid REFERENCES matches(id),
  ADD COLUMN next_side_no smallint CHECK (next_side_no IN (1,2)),
  ADD COLUMN entry1_id uuid REFERENCES competition_entries(id),
  ADD COLUMN entry2_id uuid REFERENCES competition_entries(id),
  ADD CONSTRAINT matches_competition_fk FOREIGN KEY (competition_id) REFERENCES competitions(id);
CREATE INDEX matches_competition_idx ON matches(competition_id, round_id, position);

CREATE TABLE selector_profiles (
  user_id uuid PRIMARY KEY REFERENCES users(id),
  org_name text NOT NULL,
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','VERIFIED','REJECTED')),
  verified_by uuid REFERENCES users(id),
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE shortlists (
  id uuid PRIMARY KEY,
  selector_user_id uuid NOT NULL REFERENCES users(id),
  name text NOT NULL,
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX shortlists_user_idx ON shortlists(selector_user_id);
CREATE TABLE shortlist_players (
  shortlist_id uuid NOT NULL REFERENCES shortlists(id) ON DELETE CASCADE,
  player_id uuid NOT NULL REFERENCES players(id),
  note text,
  added_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (shortlist_id, player_id)
);

-- ---------- 0009_contact_requests ----------
-- Selector contact requests: contact only via an in-app request accepted by the player (or the parent of a minor)
CREATE TABLE contact_requests (
  id uuid PRIMARY KEY,
  selector_user_id uuid NOT NULL REFERENCES users(id),
  player_id uuid NOT NULL REFERENCES players(id),
  message text,
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','ACCEPTED','DECLINED')),
  decided_by uuid REFERENCES users(id),
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (selector_user_id, player_id)
);
CREATE INDEX contact_requests_player_idx ON contact_requests(player_id, status);

-- ---------- 0010_play_sessions ----------
-- Play sessions (TOURNAMENTS.md section 12), follows, scorer nomination and handover
CREATE TABLE play_sessions (
  id uuid PRIMARY KEY,
  creator_id uuid NOT NULL REFERENCES users(id),
  name text NOT NULL,
  sport_code text NOT NULL REFERENCES sports(code),
  venue text,
  starts_at timestamptz,
  status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','CLOSED')),
  visibility text NOT NULL DEFAULT 'PRIVATE' CHECK (visibility IN ('PRIVATE','PUBLIC')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX play_sessions_creator_idx ON play_sessions(creator_id, created_at DESC);

CREATE TABLE session_members (
  session_id uuid NOT NULL REFERENCES play_sessions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id),
  role text NOT NULL DEFAULT 'MEMBER' CHECK (role IN ('MEMBER','SCORER')),
  status text NOT NULL DEFAULT 'INVITED' CHECK (status IN ('INVITED','ACCEPTED','DECLINED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (session_id, user_id)
);
CREATE INDEX session_members_user_idx ON session_members(user_id);

CREATE TABLE follows (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id),
  target_type text NOT NULL CHECK (target_type IN ('SESSION','TOURNAMENT')),
  target_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, target_type, target_id)
);
CREATE INDEX follows_target_idx ON follows(target_type, target_id);

ALTER TABLE matches
  ADD COLUMN session_id uuid REFERENCES play_sessions(id),
  ADD COLUMN queue_pos integer,
  ADD COLUMN pending_scorer_user_id uuid REFERENCES users(id),
  ADD COLUMN pending_scorer_by uuid REFERENCES users(id);
CREATE INDEX matches_session_idx ON matches(session_id, queue_pos);

ALTER TABLE rally_audit_log ALTER COLUMN rally_id DROP NOT NULL;
ALTER TABLE rally_audit_log DROP CONSTRAINT rally_audit_log_action_check;
ALTER TABLE rally_audit_log ADD CONSTRAINT rally_audit_log_action_check CHECK (action IN ('ADD','UNDO','EDIT','HANDOVER'));

-- ---------- 0011_player_only ----------
-- CC-21: a user may choose "Player (matches only)" at onboarding (D-161)
ALTER TABLE users ADD COLUMN player_only boolean NOT NULL DEFAULT false;

-- ---------- 0012_scoring_mode ----------
-- CC-23 / D-93: QUICK (score only) or DETAILED (shots, zones, commentary). Existing matches stay DETAILED.
ALTER TABLE matches ADD COLUMN scoring_mode text NOT NULL DEFAULT 'DETAILED' CHECK (scoring_mode IN ('QUICK','DETAILED'));

-- ---------- 0013_landing ----------
-- CC-24 / D-94: error landing zones around the 3x3 grid
ALTER TABLE rally_events ADD COLUMN landing text CHECK (landing IN ('NET','OUT_LEFT','OUT_RIGHT','OUT_LONG','SHORT_SERVE'));

-- ---------- 0014_match_visibility ----------
-- CC-25 / D-96: match visibility, parent opt-in for minors going public, follow a user (player)
ALTER TABLE matches ADD COLUMN visibility text NOT NULL DEFAULT 'FOLLOWERS' CHECK (visibility IN ('PUBLIC','FOLLOWERS','PRIVATE'));
ALTER TABLE match_side_players ADD COLUMN public_ok boolean NOT NULL DEFAULT false;
ALTER TABLE follows DROP CONSTRAINT follows_target_type_check;
ALTER TABLE follows ADD CONSTRAINT follows_target_type_check CHECK (target_type IN ('SESSION','TOURNAMENT','USER'));

-- ---------- 0015_volleyball_foundation ----------
-- CC-31 / VB-BE-01, VB-BE-02 (V-M1): volleyball foundation. Additive; badminton rows and behaviour unchanged.
ALTER TABLE sports ADD COLUMN scoring_enabled boolean NOT NULL DEFAULT false;

-- matches: team category, 25-point sets, volleyball format
ALTER TABLE matches DROP CONSTRAINT IF EXISTS matches_category_check;
ALTER TABLE matches ADD CONSTRAINT matches_category_check CHECK (category IN ('SINGLES','DOUBLES','MIXED_DOUBLES','TEAM'));
ALTER TABLE matches DROP CONSTRAINT IF EXISTS matches_points_per_game_check;
ALTER TABLE matches ADD CONSTRAINT matches_points_per_game_check CHECK (points_per_game IN (11,15,21,25));
ALTER TABLE matches ADD COLUMN vb_variant text CHECK (vb_variant IN ('INDOOR','BEACH'));
ALTER TABLE matches ADD COLUMN team_size smallint CHECK (team_size BETWEEN 1 AND 9);
ALTER TABLE matches ADD COLUMN vb_mode text CHECK (vb_mode IN ('ROTATION','FIXED'));
ALTER TABLE matches ADD COLUMN sets_to_win smallint CHECK (sets_to_win IN (1,2,3));
ALTER TABLE matches ADD COLUMN points_per_set smallint CHECK (points_per_set IN (15,21,25));
ALTER TABLE matches ADD COLUMN deciding_set_points smallint CHECK (deciding_set_points BETWEEN 11 AND 25);
ALTER TABLE matches ADD COLUMN libero_enabled boolean NOT NULL DEFAULT false;

-- rosters: roles, guests, team names
ALTER TABLE match_side_players DROP CONSTRAINT IF EXISTS match_side_players_slot_no_check;
ALTER TABLE match_side_players ADD CONSTRAINT match_side_players_slot_no_check CHECK (slot_no BETWEEN 1 AND 14);
ALTER TABLE match_side_players ADD COLUMN role text NOT NULL DEFAULT 'STARTER' CHECK (role IN ('STARTER','BENCH','LIBERO'));
ALTER TABLE match_side_players ADD COLUMN is_guest boolean NOT NULL DEFAULT false;
ALTER TABLE match_side_players ADD COLUMN guest_name text;
ALTER TABLE match_sides ADD COLUMN team_name text;

-- lineups (rotation mode): who stands where at the start of each set
CREATE TABLE match_set_lineups (
  match_id uuid NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  set_no smallint NOT NULL CHECK (set_no BETWEEN 1 AND 5),
  side_no smallint NOT NULL CHECK (side_no IN (1,2)),
  position smallint NOT NULL CHECK (position BETWEEN 1 AND 6),
  side_player_id uuid NOT NULL REFERENCES match_side_players(id) ON DELETE CASCADE,
  PRIMARY KEY (match_id, set_no, side_no, position),
  UNIQUE (match_id, set_no, side_no, side_player_id)
);

-- substitutions (written by the V-M2 scoring engine)
CREATE TABLE match_substitutions (
  id uuid PRIMARY KEY,
  match_id uuid NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  set_no smallint NOT NULL CHECK (set_no BETWEEN 1 AND 5),
  side_no smallint NOT NULL CHECK (side_no IN (1,2)),
  out_side_player_id uuid NOT NULL REFERENCES match_side_players(id) ON DELETE CASCADE,
  in_side_player_id uuid NOT NULL REFERENCES match_side_players(id) ON DELETE CASCADE,
  at_rally integer NOT NULL DEFAULT 0,
  is_libero boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX match_substitutions_match_idx ON match_substitutions(match_id, set_no);

-- rally detail for volleyball (used from V-M2)
ALTER TABLE rally_events ADD COLUMN vb_action text;
ALTER TABLE rally_events ADD COLUMN actor_player_id uuid REFERENCES players(id);
ALTER TABLE rally_events ADD COLUMN assist_player_id uuid REFERENCES players(id);
ALTER TABLE rally_events ADD COLUMN dig_player_id uuid REFERENCES players(id);
ALTER TABLE rally_events ADD COLUMN reception_quality smallint CHECK (reception_quality BETWEEN 0 AND 3);
ALTER TABLE rally_events ADD COLUMN rotation jsonb;

-- ---------- 0016_teams_indoor_only ----------
-- CC-31..: volleyball is indoor only (D-176): the variant column from 0015 was never exposed, drop it.
ALTER TABLE matches DROP COLUMN vb_variant;

-- VB-BE-06 / V2b: saved teams (reusable rosters)
CREATE TABLE teams (
  id uuid PRIMARY KEY,
  name text NOT NULL,
  sport_code text NOT NULL REFERENCES sports(code),
  city_id uuid REFERENCES cities(id),
  owner_user_id uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
CREATE INDEX teams_owner_idx ON teams(owner_user_id) WHERE deleted_at IS NULL;
CREATE INDEX teams_sport_idx ON teams(sport_code) WHERE deleted_at IS NULL;
CREATE TABLE team_members (
  id uuid PRIMARY KEY,
  team_id uuid NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  player_id uuid REFERENCES players(id),
  is_guest boolean NOT NULL DEFAULT false,
  guest_name text,
  role text NOT NULL DEFAULT 'STARTER' CHECK (role IN ('STARTER','BENCH','LIBERO')),
  jersey_no smallint CHECK (jersey_no BETWEEN 0 AND 99),
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((is_guest AND guest_name IS NOT NULL AND player_id IS NULL) OR (NOT is_guest AND player_id IS NOT NULL))
);
CREATE UNIQUE INDEX team_members_player_uq ON team_members(team_id, player_id) WHERE player_id IS NOT NULL;
CREATE INDEX team_members_team_idx ON team_members(team_id, sort_order);

ALTER TABLE match_sides ADD COLUMN team_id uuid REFERENCES teams(id);
ALTER TABLE competition_entries ADD COLUMN team_id uuid REFERENCES teams(id);

-- ---------- 0017_volleyball_scoring ----------
-- CC-35..37 / VB-BE-10..15 (V-M2): volleyball scoring. Additive; badminton rows and behaviour unchanged.
-- playing positions (D-182): informational, optional, separate from the roster role
ALTER TABLE team_members ADD COLUMN playing_position text CHECK (playing_position IN ('SETTER','OUTSIDE_HITTER','MIDDLE_BLOCKER','OPPOSITE','DEFENSIVE_SPECIALIST','LIBERO'));
ALTER TABLE match_side_players ADD COLUMN playing_position text CHECK (playing_position IN ('SETTER','OUTSIDE_HITTER','MIDDLE_BLOCKER','OPPOSITE','DEFENSIVE_SPECIALIST','LIBERO'));

-- rally detail keyed by roster slot (guests have no player row): {server, actor, assist, dig, receiver} as {s: side, n: slotNo}
ALTER TABLE rally_events ADD COLUMN vb jsonb;

-- rally chain (D-183): ordered touches; rally_id is null while the rally is still open
CREATE TABLE rally_touches (
  id uuid PRIMARY KEY,
  match_id uuid NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  rally_id uuid REFERENCES rally_events(id) ON DELETE CASCADE,
  seq integer NOT NULL,
  type text NOT NULL CHECK (type IN ('DIG','SET','RECEPTION','ATTACK','BLOCK_TOUCH')),
  side_no smallint NOT NULL CHECK (side_no IN (1,2)),
  slot_no smallint NOT NULL CHECK (slot_no BETWEEN 1 AND 14),
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  undone_at timestamptz,
  UNIQUE (match_id, seq)
);
CREATE INDEX rally_touches_rally_idx ON rally_touches(rally_id);

-- timeouts (D-184): 2 per team per set, logged with set, score and time
CREATE TABLE match_timeouts (
  id uuid PRIMARY KEY,
  match_id uuid NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  set_no smallint NOT NULL CHECK (set_no BETWEEN 1 AND 5),
  side_no smallint NOT NULL CHECK (side_no IN (1,2)),
  score_side1 smallint NOT NULL,
  score_side2 smallint NOT NULL,
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX match_timeouts_match_idx ON match_timeouts(match_id, set_no);

-- substitutions are undone together with the rallies they follow
ALTER TABLE match_substitutions ADD COLUMN undone_at timestamptz;

-- volleyball commentary moments (D-185)
ALTER TABLE commentary_lines DROP CONSTRAINT IF EXISTS commentary_lines_kind_check;
ALTER TABLE commentary_lines ADD CONSTRAINT commentary_lines_kind_check CHECK (kind IN ('RALLY','GAME_POINT','MATCH_POINT','DEUCE','STREAK','COMEBACK','GAME_END','MATCH_END','SET_POINT','SET_END','LONG_RALLY','TIMEOUT','SUBSTITUTION','LIBERO_SWAP','SIDE_SWITCH'));

-- ---------- 0018_volleyball_awards ----------
-- CC-38 / VB-BE-20..23 (V-M3): volleyball per-match rally stats and awards. Additive; badminton tables and rows unchanged.
CREATE TABLE vb_match_stats (
  match_id uuid NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  player_id uuid NOT NULL REFERENCES players(id),
  side_no smallint NOT NULL CHECK (side_no IN (1,2)),
  slot_no smallint NOT NULL,
  is_libero boolean NOT NULL DEFAULT false,
  rallies integer NOT NULL DEFAULT 0,
  kills integer NOT NULL DEFAULT 0,
  attack_errors integer NOT NULL DEFAULT 0,
  aces integer NOT NULL DEFAULT 0,
  service_errors integer NOT NULL DEFAULT 0,
  blocks integer NOT NULL DEFAULT 0,
  digs integer NOT NULL DEFAULT 0,
  assists integer NOT NULL DEFAULT 0,
  ball_handling_errors integer NOT NULL DEFAULT 0,
  net_faults integer NOT NULL DEFAULT 0,
  reception_perfect integer NOT NULL DEFAULT 0,
  reception_errors integer NOT NULL DEFAULT 0,
  PRIMARY KEY (match_id, player_id)
);
CREATE INDEX vb_match_stats_player_idx ON vb_match_stats(player_id);

CREATE TABLE match_awards (
  id uuid PRIMARY KEY,
  match_id uuid NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  award text NOT NULL CHECK (award IN ('MVP','BEST_SMASHER','BEST_BLOCKER','BEST_DEFENDER','BEST_LIBERO','BEST_SETTER')),
  player_id uuid NOT NULL REFERENCES players(id),
  side_no smallint NOT NULL CHECK (side_no IN (1,2)),
  score numeric(8,3) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (match_id, award)
);
CREATE INDEX match_awards_player_idx ON match_awards(player_id, created_at DESC);

-- ---------- 0019_volleyball_tournaments ----------
-- CC-40 / VB-BE-30 (V-M4): volleyball team tournaments. Additive; badminton rows and behaviour unchanged.
ALTER TABLE competition_categories DROP CONSTRAINT IF EXISTS competition_categories_category_check;
ALTER TABLE competition_categories ADD CONSTRAINT competition_categories_category_check CHECK (category IN ('SINGLES','DOUBLES','MIXED_DOUBLES','TEAM'));
ALTER TABLE competition_categories DROP CONSTRAINT IF EXISTS competition_categories_fixture_type_check;
ALTER TABLE competition_categories ADD CONSTRAINT competition_categories_fixture_type_check CHECK (fixture_type IN ('KNOCKOUT','ROUND_ROBIN','POOLS_KO'));
ALTER TABLE competition_categories DROP CONSTRAINT IF EXISTS competition_categories_points_per_game_check;
ALTER TABLE competition_categories ADD CONSTRAINT competition_categories_points_per_game_check CHECK (points_per_game IN (11,15,21,25));
ALTER TABLE competition_categories ADD COLUMN vb_settings jsonb;
ALTER TABLE competition_categories ADD COLUMN pool_count smallint CHECK (pool_count BETWEEN 2 AND 8);
ALTER TABLE competition_categories ADD COLUMN advance_per_pool smallint CHECK (advance_per_pool BETWEEN 1 AND 8);
-- the roster snapshot of a team entry keeps its role and playing position
ALTER TABLE competition_entry_players ADD COLUMN role text NOT NULL DEFAULT 'STARTER' CHECK (role IN ('STARTER','BENCH','LIBERO'));
ALTER TABLE competition_entry_players ADD COLUMN playing_position text;
ALTER TABLE competition_entry_players DROP CONSTRAINT IF EXISTS competition_entry_players_slot_no_check;
ALTER TABLE competition_entry_players ADD CONSTRAINT competition_entry_players_slot_no_check CHECK (slot_no BETWEEN 1 AND 14);
-- pools
ALTER TABLE competition_entries ADD COLUMN pool_no smallint;
ALTER TABLE matches ADD COLUMN pool_no smallint;

-- ---------- 0020_u18_teens ----------
-- CC-42/43 / U-BE-01 (U-M1): teen logins with parent consent (D-203..D-208). Additive; adults and existing children are unchanged.
ALTER TABLE users ADD COLUMN age_status text NOT NULL DEFAULT 'ADULT' CHECK (age_status IN ('ADULT','TEEN_PENDING','TEEN_ACTIVE','TEEN_SUSPENDED'));
ALTER TABLE users ADD COLUMN age_declared_adult boolean;

CREATE TABLE parent_links (
  id uuid PRIMARY KEY,
  teen_user_id uuid NOT NULL REFERENCES users(id),
  parent_user_id uuid NOT NULL REFERENCES users(id),
  status text NOT NULL CHECK (status IN ('ACTIVE','REVOKED','ENDED')),
  consent_version text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  ended_at timestamptz,
  CHECK (teen_user_id <> parent_user_id)
);
-- exactly one active parent per teen
CREATE UNIQUE INDEX parent_links_one_active ON parent_links (teen_user_id) WHERE status = 'ACTIVE';
CREATE INDEX parent_links_parent ON parent_links (parent_user_id, status);

CREATE TABLE parent_link_invites (
  id uuid PRIMARY KEY,
  token text NOT NULL UNIQUE,
  kind text NOT NULL DEFAULT 'TEEN_SIGNUP' CHECK (kind IN ('TEEN_SIGNUP','GIVE_LOGIN')),
  teen_user_id uuid REFERENCES users(id),      -- TEEN_SIGNUP: the pending teen account
  parent_user_id uuid REFERENCES users(id),    -- GIVE_LOGIN: the parent who issued it
  player_id uuid REFERENCES players(id),       -- GIVE_LOGIN: the managed child to attach
  phone text NOT NULL,                          -- TEEN_SIGNUP: the parent's phone; GIVE_LOGIN: the teen's phone (E.164)
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','EXPIRED','CANCELLED')),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX parent_link_invites_open ON parent_link_invites (status, expires_at);

ALTER TABLE players ADD COLUMN user_id uuid REFERENCES users(id);
CREATE INDEX players_user ON players (user_id) WHERE user_id IS NOT NULL;

ALTER TABLE payments ADD COLUMN on_behalf_of_user_id uuid REFERENCES users(id);
-- a chat with a teen is held by the parent; the teen is an extra participant (BR-42, D-204)
ALTER TABLE chat_threads ADD COLUMN participant_user_ids uuid[] NOT NULL DEFAULT '{}';
