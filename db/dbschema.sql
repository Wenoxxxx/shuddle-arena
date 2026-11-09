-- MySQL 8.0+ relational mirror of db/schema.js (MongoDB source of truth).
-- Reference schema only: the Express API uses MongoDB, not these tables.
-- MongoDB ObjectIds map to CHAR(24); nested objects/arrays map to JSON unless
-- flattened below. MongoDB optional fields are nullable here. MongoDB does not
-- enforce references or cascading deletes, so foreign keys (ON DELETE RESTRICT)
-- and CHECK constraints are declared here to validate the relational model.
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
  `key` ENUM('google_auth','leaflet','resend','recaptcha','calcom') NOT NULL,
  `enabled` BOOLEAN NOT NULL,
  `google_client_id` VARCHAR(300) NULL,
  `google_client_secret` TEXT NULL,
  `calcom_api_key` TEXT NULL,
  `calcom_event_type_id` VARCHAR(255) NULL,
  `resend_api_key` TEXT NULL,
  `resend_from_email` VARCHAR(320) NULL,
  `recaptcha_site_key` VARCHAR(500) NULL,
  `recaptcha_secret_key` TEXT NULL,
  `updated_at` DATETIME(3) NOT NULL,
  `updated_by` CHAR(24) NOT NULL,
  UNIQUE KEY `uq_integration_settings_key` (`key`)
);
-- Secret columns hold AES-256-GCM envelopes (enc:v1:...), never plaintext.

CREATE TABLE IF NOT EXISTS `integration_audit` (
  `id` CHAR(24) NOT NULL PRIMARY KEY,
  `key` ENUM('google_auth','leaflet','resend','recaptcha','calcom') NOT NULL,
  `previous_enabled` BOOLEAN NOT NULL,
  `enabled` BOOLEAN NOT NULL,
  `changed_at` DATETIME(3) NOT NULL,
  `changed_by` CHAR(24) NOT NULL,
  `changed_by_name` VARCHAR(255) NOT NULL,
  `changed_by_email` VARCHAR(255) NOT NULL,
  `action` ENUM('enabled_changed','credentials_updated') NULL,
  `changed_fields` JSON NULL,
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
  `invitation_revision` INT NULL,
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
  `open_time` CHAR(5) NULL COMMENT 'HH:mm, Asia/Manila; default 08:00',
  `close_time` CHAR(5) NULL COMMENT 'HH:mm, Asia/Manila; default 22:00',
  `created_at` DATETIME(3) NOT NULL,
  `updated_at` DATETIME(3) NOT NULL,
  KEY `idx_courts_facility_status` (`facility_id`, `status`),
  UNIQUE KEY `uq_courts_facility_name` (`facility_id`, `name`),
  CHECK (`hourly_rate` IS NULL OR `hourly_rate` >= 0),
  CHECK (`open_time` IS NULL OR `close_time` IS NULL OR `close_time` > `open_time`)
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

CREATE TABLE IF NOT EXISTS `staff_invitations` (
  `id` CHAR(24) NOT NULL PRIMARY KEY,
  `facility_id` CHAR(24) NOT NULL,
  `invitee_id` CHAR(24) NOT NULL,
  `invited_by` CHAR(24) NOT NULL,
  `permissions` JSON NOT NULL,
  `status` ENUM('pending','accepted','declined','revoked','expired') NOT NULL,
  `expires_at` DATETIME(3) NOT NULL,
  `responded_at` DATETIME(3) NULL,
  `revoked_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL,
  `updated_at` DATETIME(3) NOT NULL,
  KEY `idx_staff_invitations_facility_invitee_status` (`facility_id`, `invitee_id`, `status`),
  KEY `idx_staff_invitations_invitee_created` (`invitee_id`, `created_at` DESC),
  CHECK (JSON_TYPE(`permissions`) = 'ARRAY' AND JSON_LENGTH(`permissions`) >= 1)
);

CREATE TABLE IF NOT EXISTS `bookings` (
  `id` CHAR(24) NOT NULL PRIMARY KEY,
  `court_id` CHAR(24) NOT NULL,
  `facility_id` CHAR(24) NOT NULL,
  `player_id` CHAR(24) NULL COMMENT 'Absent for walk-ins, which use guest_name instead',
  `guest_name` VARCHAR(100) NULL,
  `start_at` DATETIME(3) NOT NULL,
  `end_at` DATETIME(3) NOT NULL,
  `duration_minutes` INT NULL,
  `amount` DECIMAL(18,2) NULL,
  `status` ENUM('pending','confirmed','checked_in','completed','cancelled','no_show') NOT NULL,
  `payment_status` ENUM('unpaid','pending','paid','refunded','partially_refunded') NOT NULL,
  `calcom_booking_uid` VARCHAR(255) NULL,
  `calcom_sync_status` ENUM('synced','failed') NULL,
  `source` ENUM('online','walk_in','counter','tournament') NULL,
  `cancellation_reason` TEXT NULL,
  `notes` VARCHAR(500) NULL,
  `checked_in_at` DATETIME(3) NULL,
  `checked_out_at` DATETIME(3) NULL,
  `created_at` DATETIME(3) NOT NULL,
  `updated_at` DATETIME(3) NOT NULL,
  KEY `idx_bookings_court_time` (`court_id`, `start_at`, `end_at`),
  KEY `idx_bookings_player_time` (`player_id`, `start_at` DESC),
  KEY `idx_bookings_facility_time_status` (`facility_id`, `start_at`, `status`),
  CHECK (`end_at` > `start_at`),
  CHECK (`duration_minutes` IS NULL OR `duration_minutes` BETWEEN 30 AND 480),
  CHECK (`amount` IS NULL OR `amount` >= 0),
  CHECK (`player_id` IS NOT NULL OR `guest_name` IS NOT NULL)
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
  UNIQUE KEY `uq_payments_provider_reference` (`provider_reference`),
  CHECK (`amount` >= 0)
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
  KEY `idx_refunds_requester_created` (`requested_by`, `created_at` DESC),
  CHECK (`amount` > 0)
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
  KEY `idx_tournaments_status_starts` (`status`, `starts_at`),
  CHECK (`registration_fee` >= 0),
  CHECK (`registration_closes_at` > `registration_opens_at`),
  CHECK (`registration_capacity` IS NULL OR `registration_capacity` > 0),
  CHECK (`starts_at` IS NULL OR `ends_at` IS NULL OR `ends_at` >= `starts_at`)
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
  CHECK (JSON_TYPE(`player_ids`) = 'ARRAY' AND JSON_LENGTH(`player_ids`) >= 1),
  CHECK (`amount` IS NULL OR `amount` >= 0)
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

-- Referential integrity. Columns are CHAR(24) ObjectId references; nullable
-- columns allow NULL. RESTRICT keeps booking, payment and review history intact.
ALTER TABLE `facilities` ADD CONSTRAINT `fk_facilities_owner` FOREIGN KEY (`owner_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT;
ALTER TABLE `courts` ADD CONSTRAINT `fk_courts_facility` FOREIGN KEY (`facility_id`) REFERENCES `facilities` (`id`) ON DELETE RESTRICT;
ALTER TABLE `facility_staff` ADD CONSTRAINT `fk_staff_facility` FOREIGN KEY (`facility_id`) REFERENCES `facilities` (`id`) ON DELETE RESTRICT;
ALTER TABLE `facility_staff` ADD CONSTRAINT `fk_staff_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT;
ALTER TABLE `staff_invitations` ADD CONSTRAINT `fk_invitations_facility` FOREIGN KEY (`facility_id`) REFERENCES `facilities` (`id`) ON DELETE RESTRICT;
ALTER TABLE `staff_invitations` ADD CONSTRAINT `fk_invitations_invitee` FOREIGN KEY (`invitee_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT;
ALTER TABLE `staff_invitations` ADD CONSTRAINT `fk_invitations_invited_by` FOREIGN KEY (`invited_by`) REFERENCES `users` (`id`) ON DELETE RESTRICT;
ALTER TABLE `bookings` ADD CONSTRAINT `fk_bookings_court` FOREIGN KEY (`court_id`) REFERENCES `courts` (`id`) ON DELETE RESTRICT;
ALTER TABLE `bookings` ADD CONSTRAINT `fk_bookings_facility` FOREIGN KEY (`facility_id`) REFERENCES `facilities` (`id`) ON DELETE RESTRICT;
ALTER TABLE `bookings` ADD CONSTRAINT `fk_bookings_player` FOREIGN KEY (`player_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT;
ALTER TABLE `payments` ADD CONSTRAINT `fk_payments_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT;
ALTER TABLE `payments` ADD CONSTRAINT `fk_payments_booking` FOREIGN KEY (`booking_id`) REFERENCES `bookings` (`id`) ON DELETE RESTRICT;
ALTER TABLE `payments` ADD CONSTRAINT `fk_payments_registration` FOREIGN KEY (`registration_id`) REFERENCES `tournament_registrations` (`id`) ON DELETE RESTRICT;
ALTER TABLE `refund_requests` ADD CONSTRAINT `fk_refunds_booking` FOREIGN KEY (`booking_id`) REFERENCES `bookings` (`id`) ON DELETE RESTRICT;
ALTER TABLE `refund_requests` ADD CONSTRAINT `fk_refunds_payment` FOREIGN KEY (`payment_id`) REFERENCES `payments` (`id`) ON DELETE RESTRICT;
ALTER TABLE `refund_requests` ADD CONSTRAINT `fk_refunds_requested_by` FOREIGN KEY (`requested_by`) REFERENCES `users` (`id`) ON DELETE RESTRICT;
ALTER TABLE `refund_requests` ADD CONSTRAINT `fk_refunds_reviewed_by` FOREIGN KEY (`reviewed_by`) REFERENCES `users` (`id`) ON DELETE RESTRICT;
ALTER TABLE `tournaments` ADD CONSTRAINT `fk_tournaments_organizer` FOREIGN KEY (`organizer_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT;
ALTER TABLE `tournaments` ADD CONSTRAINT `fk_tournaments_facility` FOREIGN KEY (`facility_id`) REFERENCES `facilities` (`id`) ON DELETE RESTRICT;
ALTER TABLE `tournament_registrations` ADD CONSTRAINT `fk_registrations_tournament` FOREIGN KEY (`tournament_id`) REFERENCES `tournaments` (`id`) ON DELETE RESTRICT;
ALTER TABLE `tournament_registrations` ADD CONSTRAINT `fk_registrations_registered_by` FOREIGN KEY (`registered_by`) REFERENCES `users` (`id`) ON DELETE RESTRICT;
ALTER TABLE `organizer_requests` ADD CONSTRAINT `fk_org_requests_player` FOREIGN KEY (`player_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT;
ALTER TABLE `organizer_requests` ADD CONSTRAINT `fk_org_requests_reviewed_by` FOREIGN KEY (`reviewed_by`) REFERENCES `users` (`id`) ON DELETE RESTRICT;
ALTER TABLE `organizer_invites` ADD CONSTRAINT `fk_org_invites_tournament` FOREIGN KEY (`tournament_id`) REFERENCES `tournaments` (`id`) ON DELETE RESTRICT;
ALTER TABLE `organizer_invites` ADD CONSTRAINT `fk_org_invites_created_by` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE RESTRICT;
ALTER TABLE `organizer_invites` ADD CONSTRAINT `fk_org_invites_redeemed_by` FOREIGN KEY (`redeemed_by`) REFERENCES `users` (`id`) ON DELETE RESTRICT;
ALTER TABLE `tournament_organizers` ADD CONSTRAINT `fk_tour_org_tournament` FOREIGN KEY (`tournament_id`) REFERENCES `tournaments` (`id`) ON DELETE RESTRICT;
ALTER TABLE `tournament_organizers` ADD CONSTRAINT `fk_tour_org_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT;
ALTER TABLE `matches` ADD CONSTRAINT `fk_matches_tournament` FOREIGN KEY (`tournament_id`) REFERENCES `tournaments` (`id`) ON DELETE RESTRICT;
ALTER TABLE `matches` ADD CONSTRAINT `fk_matches_court` FOREIGN KEY (`court_id`) REFERENCES `courts` (`id`) ON DELETE RESTRICT;
ALTER TABLE `matches` ADD CONSTRAINT `fk_matches_winner` FOREIGN KEY (`winner_registration_id`) REFERENCES `tournament_registrations` (`id`) ON DELETE RESTRICT;
ALTER TABLE `court_reviews` ADD CONSTRAINT `fk_reviews_court` FOREIGN KEY (`court_id`) REFERENCES `courts` (`id`) ON DELETE RESTRICT;
ALTER TABLE `court_reviews` ADD CONSTRAINT `fk_reviews_facility` FOREIGN KEY (`facility_id`) REFERENCES `facilities` (`id`) ON DELETE RESTRICT;
ALTER TABLE `court_reviews` ADD CONSTRAINT `fk_reviews_player` FOREIGN KEY (`player_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT;
ALTER TABLE `court_reviews` ADD CONSTRAINT `fk_reviews_booking` FOREIGN KEY (`booking_id`) REFERENCES `bookings` (`id`) ON DELETE RESTRICT;
ALTER TABLE `player_rankings` ADD CONSTRAINT `fk_rankings_player` FOREIGN KEY (`player_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT;
ALTER TABLE `issue_reports` ADD CONSTRAINT `fk_issues_facility` FOREIGN KEY (`facility_id`) REFERENCES `facilities` (`id`) ON DELETE RESTRICT;
ALTER TABLE `issue_reports` ADD CONSTRAINT `fk_issues_court` FOREIGN KEY (`court_id`) REFERENCES `courts` (`id`) ON DELETE RESTRICT;
ALTER TABLE `issue_reports` ADD CONSTRAINT `fk_issues_reported_by` FOREIGN KEY (`reported_by`) REFERENCES `users` (`id`) ON DELETE RESTRICT;
ALTER TABLE `issue_reports` ADD CONSTRAINT `fk_issues_assigned_to` FOREIGN KEY (`assigned_to`) REFERENCES `users` (`id`) ON DELETE RESTRICT;
ALTER TABLE `notifications` ADD CONSTRAINT `fk_notifications_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT;
ALTER TABLE `password_resets` ADD CONSTRAINT `fk_password_resets_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT;
ALTER TABLE `admin_audit` ADD CONSTRAINT `fk_admin_audit_actor` FOREIGN KEY (`actor_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT;
ALTER TABLE `integration_settings` ADD CONSTRAINT `fk_integration_settings_updated_by` FOREIGN KEY (`updated_by`) REFERENCES `users` (`id`) ON DELETE RESTRICT;
ALTER TABLE `integration_audit` ADD CONSTRAINT `fk_integration_audit_changed_by` FOREIGN KEY (`changed_by`) REFERENCES `users` (`id`) ON DELETE RESTRICT;
ALTER TABLE `reports` ADD CONSTRAINT `fk_reports_requested_by` FOREIGN KEY (`requested_by`) REFERENCES `users` (`id`) ON DELETE RESTRICT;
ALTER TABLE `reports` ADD CONSTRAINT `fk_reports_facility` FOREIGN KEY (`facility_id`) REFERENCES `facilities` (`id`) ON DELETE RESTRICT;
ALTER TABLE `reports` ADD CONSTRAINT `fk_reports_tournament` FOREIGN KEY (`tournament_id`) REFERENCES `tournaments` (`id`) ON DELETE RESTRICT;
