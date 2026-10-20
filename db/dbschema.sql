-- MySQL 8.0+ relational mirror of db/schema.js (MongoDB source of truth).
-- Reference schema only: the Express API uses MongoDB, not these tables.
-- MongoDB ObjectIds map to CHAR(24); nested objects/arrays map to JSON unless
-- flattened below. MongoDB optional fields are nullable here. No foreign keys
-- are imposed: MongoDB does not enforce references or cascading deletes.
-- Monetary BSON double/int/decimal fields map to DECIMAL(18,2), not binary float.
CREATE DATABASE IF NOT EXISTS `shuddle-arena` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE `shuddle-arena`;

CREATE TABLE IF NOT EXISTS `users` (
  `id` CHAR(24) NOT NULL PRIMARY KEY,
  `email` VARCHAR(255) NOT NULL,
  `password_hash` VARCHAR(255) NOT NULL,
  `google_id` VARCHAR(255) NULL,
  `password_set_at` DATETIME(3) NULL,
  `roles` JSON NOT NULL,
  `profile_first_name` VARCHAR(255) NOT NULL,
  `profile_last_name` VARCHAR(255) NOT NULL,
  `profile_phone` VARCHAR(255) NULL,
  `profile_avatar_url` TEXT NULL,
  `status` ENUM('pending','active','suspended','deleted') NOT NULL,
  `email_verified_at` DATETIME(3) NULL,
  `last_login_at` DATETIME(3) NULL,
  `request_revision` INT NULL,
  `created_at` DATETIME(3) NOT NULL,
  `updated_at` DATETIME(3) NOT NULL,
  UNIQUE KEY `uq_users_email` (`email`),
  UNIQUE KEY `uq_users_google_id` (`google_id`),
  CHECK (JSON_TYPE(`roles`) = 'ARRAY' AND JSON_LENGTH(`roles`) >= 1)
);

CREATE TABLE IF NOT EXISTS `admin_audit` (
  `id` CHAR(24) NOT NULL PRIMARY KEY,
  `actor_id` CHAR(24) NOT NULL,
  `target_id` CHAR(24) NOT NULL,
  `target_type` ENUM('user','facility','staff','refund','issue') NOT NULL,
  `action` VARCHAR(255) NOT NULL,
  `reason` TEXT NOT NULL,
  `before` TEXT NOT NULL,
  `after` TEXT NOT NULL,
  `created_at` DATETIME(3) NOT NULL,
  KEY `idx_admin_audit_created` (`created_at` DESC)
);

CREATE TABLE IF NOT EXISTS `password_resets` (
  `id` CHAR(24) NOT NULL PRIMARY KEY,
  `user_id` CHAR(24) NOT NULL,
  `token_hash` VARCHAR(255) NOT NULL,
  `expires_at` DATETIME(3) NOT NULL,
  `used_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL,
  UNIQUE KEY `uq_password_resets_token` (`token_hash`),
  KEY `idx_password_resets_expires` (`expires_at`)
);
-- MongoDB expiresAt has a TTL index (expireAfterSeconds: 0).
-- MySQL does not expire rows automatically; schedule a cleanup job if needed.

CREATE TABLE IF NOT EXISTS `integration_settings` (
  `id` CHAR(24) NOT NULL PRIMARY KEY,
  `key` ENUM('google_auth','leaflet','resend') NOT NULL,
  `enabled` BOOLEAN NOT NULL,
  `updated_at` DATETIME(3) NOT NULL,
  `updated_by` CHAR(24) NOT NULL,
  UNIQUE KEY `uq_integration_settings_key` (`key`)
);

CREATE TABLE IF NOT EXISTS `integration_audit` (
  `id` CHAR(24) NOT NULL PRIMARY KEY,
  `key` ENUM('google_auth','leaflet','resend') NOT NULL,
  `previous_enabled` BOOLEAN NOT NULL,
  `enabled` BOOLEAN NOT NULL,
  `changed_at` DATETIME(3) NOT NULL,
  `changed_by` CHAR(24) NOT NULL,
  `changed_by_name` VARCHAR(255) NOT NULL,
  `changed_by_email` VARCHAR(255) NOT NULL,
  KEY `idx_integration_audit_changed` (`changed_at` DESC, `id` DESC)
);

CREATE TABLE IF NOT EXISTS `notifications` (
  `id` CHAR(24) NOT NULL PRIMARY KEY,
  `user_id` CHAR(24) NOT NULL,
  `type` ENUM('booking','match','schedule_change','payment','system') NOT NULL,
  `channel` ENUM('in_app','email','push') NULL,
  `title` VARCHAR(255) NOT NULL,
  `message` TEXT NOT NULL,
  `related` JSON NULL,
  `action_url` TEXT NULL,
  `read_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL,
  KEY `idx_notifications_user_created` (`user_id`, `created_at` DESC),
  KEY `idx_notifications_user_read` (`user_id`, `read_at`)
);

CREATE TABLE IF NOT EXISTS `facilities` (
  `id` CHAR(24) NOT NULL PRIMARY KEY,
  `owner_id` CHAR(24) NOT NULL,
  `name` VARCHAR(255) NOT NULL,
  `description` TEXT NULL,
  `location_address` VARCHAR(255) NOT NULL,
  `location_city` VARCHAR(255) NOT NULL,
  `location_latitude` DECIMAL(12,8) NULL,
  `location_longitude` DECIMAL(12,8) NULL,
  `contact_phone` VARCHAR(255) NULL,
  `opening_hours` VARCHAR(255) NULL,
  `cover_image_url` TEXT NULL,
  `gcash_qr_code_url` TEXT NULL,
  `amenities` JSON NULL,
  `status` ENUM('pending_review','corrections_requested','rejected','active','suspended','archived') NOT NULL,
  `created_at` DATETIME(3) NOT NULL,
  `updated_at` DATETIME(3) NOT NULL,
  KEY `idx_facilities_owner_status` (`owner_id`, `status`),
  KEY `idx_facilities_city_status` (`location_city`, `status`)
);

CREATE TABLE IF NOT EXISTS `courts` (
  `id` CHAR(24) NOT NULL PRIMARY KEY,
  `facility_id` CHAR(24) NOT NULL,
  `name` VARCHAR(255) NOT NULL,
  `court_number` VARCHAR(255) NOT NULL,
  `booking_revision` INT NULL,
  `type` ENUM('standard','tournament','vip') NULL,
  `hourly_rate` DECIMAL(18,2) NULL,
  `status` ENUM('available','booked','maintenance','inactive') NOT NULL,
  `status_note` TEXT NULL,
  `created_at` DATETIME(3) NOT NULL,
  `updated_at` DATETIME(3) NOT NULL,
  KEY `idx_courts_facility_status` (`facility_id`, `status`),
  UNIQUE KEY `uq_courts_facility_name` (`facility_id`, `name`)
);

CREATE TABLE IF NOT EXISTS `facility_staff` (
  `id` CHAR(24) NOT NULL PRIMARY KEY,
  `facility_id` CHAR(24) NOT NULL,
  `user_id` CHAR(24) NULL,
  `invite_email` VARCHAR(255) NULL,
  `permissions` JSON NULL,
  `status` ENUM('invited','active','inactive') NOT NULL,
  `created_at` DATETIME(3) NOT NULL,
  `updated_at` DATETIME(3) NULL,
  UNIQUE KEY `uq_staff_facility_user` (`facility_id`, `user_id`),
  KEY `idx_staff_invite_email` (`invite_email`)
);

CREATE TABLE IF NOT EXISTS `bookings` (
  `id` CHAR(24) NOT NULL PRIMARY KEY,
  `court_id` CHAR(24) NOT NULL,
  `facility_id` CHAR(24) NOT NULL,
  `player_id` CHAR(24) NOT NULL,
  `start_at` DATETIME(3) NOT NULL,
  `end_at` DATETIME(3) NOT NULL,
  `duration_minutes` INT NULL,
  `amount` DECIMAL(18,2) NULL,
  `status` ENUM('pending','confirmed','checked_in','completed','cancelled','no_show') NOT NULL,
  `payment_status` ENUM('unpaid','pending','paid','refunded','partially_refunded') NOT NULL,
  `source` ENUM('online','walk_in','counter','tournament') NULL,
  `cancellation_reason` TEXT NULL,
  `notes` TEXT NULL,
  `checked_in_at` DATETIME(3) NULL,
  `checked_out_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL,
  `updated_at` DATETIME(3) NOT NULL,
  KEY `idx_bookings_court_time` (`court_id`, `start_at`, `end_at`),
  KEY `idx_bookings_player_time` (`player_id`, `start_at` DESC),
  KEY `idx_bookings_facility_time_status` (`facility_id`, `start_at`, `status`)
);

CREATE TABLE IF NOT EXISTS `payments` (
  `id` CHAR(24) NOT NULL PRIMARY KEY,
  `user_id` CHAR(24) NOT NULL,
  `type` ENUM('booking','tournament') NOT NULL,
  `booking_id` CHAR(24) NULL,
  `registration_id` CHAR(24) NULL,
  `amount` DECIMAL(18,2) NOT NULL,
  `currency` VARCHAR(255) NOT NULL,
  `method` ENUM('gcash','maya','card','cash','bank','other') NOT NULL,
  `provider` VARCHAR(255) NULL,
  `provider_reference` VARCHAR(255) NULL,
  `receipt_url` TEXT NULL,
  `status` ENUM('pending','paid','failed','refunded','partially_refunded') NOT NULL,
  `created_at` DATETIME(3) NOT NULL,
  `paid_at` DATETIME(3) NULL,
  KEY `idx_payments_user_created` (`user_id`, `created_at` DESC),
  KEY `idx_payments_booking` (`booking_id`),
  KEY `idx_payments_registration` (`registration_id`),
  UNIQUE KEY `uq_payments_provider_reference` (`provider_reference`)
);

CREATE TABLE IF NOT EXISTS `refund_requests` (
  `id` CHAR(24) NOT NULL PRIMARY KEY,
  `booking_id` CHAR(24) NOT NULL,
  `payment_id` CHAR(24) NULL,
  `requested_by` CHAR(24) NOT NULL,
  `reviewed_by` CHAR(24) NULL,
  `amount` DECIMAL(18,2) NOT NULL,
  `reason` TEXT NOT NULL,
  `admin_note` TEXT NULL,
  `status` ENUM('pending','approved','rejected','processed') NOT NULL,
  `created_at` DATETIME(3) NOT NULL,
  `resolved_at` DATETIME(3) NULL,
  KEY `idx_refunds_booking_status` (`booking_id`, `status`),
  KEY `idx_refunds_requester_created` (`requested_by`, `created_at` DESC)
);

CREATE TABLE IF NOT EXISTS `tournaments` (
  `id` CHAR(24) NOT NULL PRIMARY KEY,
  `organizer_id` CHAR(24) NOT NULL,
  `facility_id` CHAR(24) NULL,
  `name` VARCHAR(255) NOT NULL,
  `description` TEXT NULL,
  `format` ENUM('singles','doubles','team') NOT NULL,
  `category` VARCHAR(255) NULL,
  `bracket_type` VARCHAR(255) NULL,
  `registration_revision` INT NULL,
  `rules` TEXT NULL,
  `prize_pool` VARCHAR(255) NULL,
  `banner_url` TEXT NULL,
  `registration_opens_at` DATETIME(3) NOT NULL,
  `registration_closes_at` DATETIME(3) NOT NULL,
  `registration_fee` DECIMAL(18,2) NOT NULL,
  `registration_capacity` INT NULL,
  `status` ENUM('draft','published','registration_open','in_progress','completed','cancelled') NOT NULL,
  `starts_at` DATETIME(3) NULL,
  `ends_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL,
  `updated_at` DATETIME(3) NOT NULL,
  KEY `idx_tournaments_organizer_status` (`organizer_id`, `status`),
  KEY `idx_tournaments_status_starts` (`status`, `starts_at`)
);

CREATE TABLE IF NOT EXISTS `tournament_registrations` (
  `id` CHAR(24) NOT NULL PRIMARY KEY,
  `tournament_id` CHAR(24) NOT NULL,
  `player_ids` JSON NOT NULL,
  `registered_by` CHAR(24) NOT NULL,
  `amount` DECIMAL(18,2) NULL,
  `currency` VARCHAR(255) NULL,
  `team_name` VARCHAR(255) NULL,
  `seed` INT NULL,
  `status` ENUM('pending','confirmed','waitlisted','withdrawn') NOT NULL,
  `payment_status` ENUM('unpaid','pending','paid','refunded') NOT NULL,
  `created_at` DATETIME(3) NOT NULL,
  `updated_at` DATETIME(3) NULL,
  KEY `idx_registrations_tournament_status` (`tournament_id`, `status`),
  CHECK (JSON_TYPE(`player_ids`) = 'ARRAY' AND JSON_LENGTH(`player_ids`) >= 1)
);
-- MongoDB also indexes { tournamentId: 1, playerIds: 1 } (multikey).
-- MySQL cannot create an equivalent ordinary B-tree index over JSON array values.

CREATE TABLE IF NOT EXISTS `organizer_requests` (
  `id` CHAR(24) NOT NULL PRIMARY KEY,
  `player_id` CHAR(24) NOT NULL,
  `message` TEXT NULL,
  `status` ENUM('pending','approved','rejected') NOT NULL,
  `reviewed_by` CHAR(24) NULL,
  `created_at` DATETIME(3) NOT NULL,
  `resolved_at` DATETIME(3) NULL,
  KEY `idx_org_requests_status_created` (`status`, `created_at` DESC),
  KEY `idx_org_requests_player` (`player_id`)
);

CREATE TABLE IF NOT EXISTS `organizer_invites` (
  `id` CHAR(24) NOT NULL PRIMARY KEY,
  `tournament_id` CHAR(24) NOT NULL,
  `created_by` CHAR(24) NOT NULL,
  `code` VARCHAR(255) NOT NULL,
  `status` ENUM('active','redeemed','expired','revoked') NOT NULL,
  `redeemed_by` CHAR(24) NULL,
  `expires_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL,
  `redeemed_at` DATETIME(3) NULL,
  UNIQUE KEY `uq_org_invites_code` (`code`),
  KEY `idx_org_invites_tournament_status` (`tournament_id`, `status`)
);

CREATE TABLE IF NOT EXISTS `tournament_organizers` (
  `id` CHAR(24) NOT NULL PRIMARY KEY,
  `tournament_id` CHAR(24) NOT NULL,
  `user_id` CHAR(24) NOT NULL,
  `role` ENUM('main','co') NOT NULL,
  `created_at` DATETIME(3) NOT NULL,
  UNIQUE KEY `uq_tournament_organizers_pair` (`tournament_id`, `user_id`),
  KEY `idx_tournament_organizers_user` (`user_id`)
);

CREATE TABLE IF NOT EXISTS `matches` (
  `id` CHAR(24) NOT NULL PRIMARY KEY,
  `tournament_id` CHAR(24) NOT NULL,
  `round` VARCHAR(255) NOT NULL,
  `match_number` VARCHAR(255) NOT NULL,
  `court_id` CHAR(24) NULL,
  `registration_ids` JSON NULL,
  `scheduled_at` DATETIME(3) NOT NULL,
  `status` ENUM('scheduled','live','completed','walkover','cancelled') NOT NULL,
  `score` JSON NULL,
  `winner_registration_id` CHAR(24) NULL,
  `live_updated_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL,
  `updated_at` DATETIME(3) NULL,
  KEY `idx_matches_bracket` (`tournament_id`, `round`, `match_number`),
  KEY `idx_matches_tournament_scheduled` (`tournament_id`, `scheduled_at`),
  KEY `idx_matches_court_scheduled` (`court_id`, `scheduled_at`),
  KEY `idx_matches_status_scheduled` (`status`, `scheduled_at`)
);

CREATE TABLE IF NOT EXISTS `court_reviews` (
  `id` CHAR(24) NOT NULL PRIMARY KEY,
  `court_id` CHAR(24) NOT NULL,
  `facility_id` CHAR(24) NOT NULL,
  `player_id` CHAR(24) NOT NULL,
  `booking_id` CHAR(24) NOT NULL,
  `rating` INT NOT NULL,
  `category_ratings_court` INT NULL,
  `category_ratings_lighting` INT NULL,
  `category_ratings_facilities` INT NULL,
  `comment` TEXT NULL,
  `helpful_votes` INT NULL,
  `created_at` DATETIME(3) NOT NULL,
  `updated_at` DATETIME(3) NULL,
  CHECK (`rating` BETWEEN 1 AND 5),
  CHECK (`category_ratings_court` BETWEEN 1 AND 5),
  CHECK (`category_ratings_lighting` BETWEEN 1 AND 5),
  CHECK (`category_ratings_facilities` BETWEEN 1 AND 5),
  KEY `idx_reviews_court_created` (`court_id`, `created_at` DESC),
  KEY `idx_reviews_facility_rating` (`facility_id`, `rating` DESC),
  UNIQUE KEY `uq_reviews_player_booking` (`player_id`, `booking_id`)
);

CREATE TABLE IF NOT EXISTS `player_rankings` (
  `id` CHAR(24) NOT NULL PRIMARY KEY,
  `player_id` CHAR(24) NOT NULL,
  `category` VARCHAR(255) NOT NULL,
  `season` VARCHAR(255) NULL,
  `rating` INT NOT NULL,
  `rank` INT NOT NULL,
  `matches_played` INT NULL,
  `wins` INT NULL,
  `losses` INT NULL,
  `updated_at` DATETIME(3) NOT NULL,
  KEY `idx_rankings_category_rank` (`category`, `rank`),
  UNIQUE KEY `uq_rankings_player_category` (`player_id`, `category`)
);

CREATE TABLE IF NOT EXISTS `issue_reports` (
  `id` CHAR(24) NOT NULL PRIMARY KEY,
  `facility_id` CHAR(24) NOT NULL,
  `court_id` CHAR(24) NULL,
  `reported_by` CHAR(24) NOT NULL,
  `assigned_to` CHAR(24) NULL,
  `title` VARCHAR(255) NOT NULL,
  `description` TEXT NOT NULL,
  `priority` ENUM('low','medium','high','critical') NOT NULL,
  `status` ENUM('open','in_progress','resolved','closed') NOT NULL,
  `created_at` DATETIME(3) NOT NULL,
  `resolved_at` DATETIME(3) NULL,
  KEY `idx_issues_facility_status_priority` (`facility_id`, `status`, `priority` DESC)
);

CREATE TABLE IF NOT EXISTS `reports` (
  `id` CHAR(24) NOT NULL PRIMARY KEY,
  `requested_by` CHAR(24) NOT NULL,
  `facility_id` CHAR(24) NULL,
  `tournament_id` CHAR(24) NULL,
  `type` ENUM('platform','facility','booking','revenue','tournament','user_activity') NOT NULL,
  `period_from` DATETIME(3) NULL,
  `period_to` DATETIME(3) NULL,
  `period_label` VARCHAR(255) NULL,
  `format` ENUM('pdf','csv','xlsx') NULL,
  `status` ENUM('queued','processing','ready','failed') NOT NULL,
  `file_url` TEXT NULL,
  `created_at` DATETIME(3) NOT NULL,
  KEY `idx_reports_requester_created` (`requested_by`, `created_at` DESC)
);
