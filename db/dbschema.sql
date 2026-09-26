-- Legacy relational reference only. The Express API uses db/schema.js (MongoDB).
-- Mongo-only serialization fields: users.requestRevision, courts.bookingRevision,
-- tournaments.registrationRevision. They coordinate transactional API writes.
CREATE DATABASE IF NOT EXISTS `shuddle-arena`;

USE `shuddle-arena`;

-- ---------------------------------------------------------------- users
CREATE TABLE IF NOT EXISTS `users` (
  `id` CHAR(36) NOT NULL DEFAULT (UUID()),
  `email` VARCHAR(255) NOT NULL,
  `password_hash` VARCHAR(255) NOT NULL,
  `status` ENUM('pending','active','suspended','deleted') NOT NULL,
  `first_name` VARCHAR(100) NOT NULL,          -- profile.firstName
  `last_name` VARCHAR(100) NOT NULL,           -- profile.lastName
  `phone` VARCHAR(50) NULL,                    -- profile.phone
  `avatar_url` TEXT NULL,                      -- profile.avatarUrl
  `email_verified_at` TIMESTAMP NULL DEFAULT NULL,
  `last_login_at` TIMESTAMP NULL DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_users_email` (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- users.roles[] array
CREATE TABLE IF NOT EXISTS `user_roles` (
  `user_id` CHAR(36) NOT NULL,
  `role` ENUM('player','staff','court_owner','tournament_organizer','superadmin') NOT NULL,
  PRIMARY KEY (`user_id`, `role`),
  CONSTRAINT `fk_user_roles_user` FOREIGN KEY (`user_id`)
    REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------- facilities
CREATE TABLE IF NOT EXISTS `facilities` (
  `id` CHAR(36) NOT NULL DEFAULT (UUID()),
  `owner_id` CHAR(36) NOT NULL,                -- ownerId -> users
  `name` VARCHAR(255) NOT NULL,
  `description` TEXT NULL,
  `address` VARCHAR(255) NOT NULL,             -- location.address
  `city` VARCHAR(100) NOT NULL,                -- location.city
  `latitude` DECIMAL(10,7) NULL,               -- location.latitude
  `longitude` DECIMAL(10,7) NULL,              -- location.longitude
  `status` ENUM('pending_review','active','suspended','archived') NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  CONSTRAINT `fk_facilities_owner` FOREIGN KEY (`owner_id`)
    REFERENCES `users` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  INDEX `idx_facilities_owner_status` (`owner_id`, `status`),
  INDEX `idx_facilities_city_status` (`city`, `status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- facilities.amenities[] array
CREATE TABLE IF NOT EXISTS `facility_amenities` (
  `facility_id` CHAR(36) NOT NULL,
  `amenity` VARCHAR(100) NOT NULL,
  PRIMARY KEY (`facility_id`, `amenity`),
  CONSTRAINT `fk_amenities_facility` FOREIGN KEY (`facility_id`)
    REFERENCES `facilities` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `courts` (
  `id` CHAR(36) NOT NULL DEFAULT (UUID()),
  `facility_id` CHAR(36) NOT NULL,
  `name` VARCHAR(255) NOT NULL,
  `court_number` VARCHAR(50) NULL,             -- was int|string in Mongo
  `type` ENUM('standard','tournament','vip') NULL,
  `hourly_rate` DECIMAL(10,2) NULL,
  `status` ENUM('available','booked','maintenance','inactive') NOT NULL,
  `status_note` TEXT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  CONSTRAINT `fk_courts_facility` FOREIGN KEY (`facility_id`)
    REFERENCES `facilities` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  INDEX `idx_courts_facility_status` (`facility_id`, `status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `facility_staff` (
  `id` CHAR(36) NOT NULL DEFAULT (UUID()),
  `facility_id` CHAR(36) NOT NULL,
  `user_id` CHAR(36) NOT NULL,
  `status` ENUM('invited','active','inactive') NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_staff_facility_user` (`facility_id`, `user_id`),
  CONSTRAINT `fk_staff_facility` FOREIGN KEY (`facility_id`)
    REFERENCES `facilities` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_staff_user` FOREIGN KEY (`user_id`)
    REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- facility_staff.permissions[] array
CREATE TABLE IF NOT EXISTS `facility_staff_permissions` (
  `staff_id` CHAR(36) NOT NULL,
  `permission` ENUM('bookings','check_ins','reports','issues','refunds') NOT NULL,
  PRIMARY KEY (`staff_id`, `permission`),
  CONSTRAINT `fk_staff_perm_staff` FOREIGN KEY (`staff_id`)
    REFERENCES `facility_staff` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------- tournaments
CREATE TABLE IF NOT EXISTS `tournaments` (
  `id` CHAR(36) NOT NULL DEFAULT (UUID()),
  `organizer_id` CHAR(36) NOT NULL,            -- organizerId -> users
  `facility_id` CHAR(36) NULL,
  `name` VARCHAR(255) NOT NULL,
  `description` TEXT NULL,
  `format` ENUM('singles','doubles','team') NOT NULL,
  `category` VARCHAR(100) NULL,
  `reg_opens_at` TIMESTAMP NOT NULL,           -- registration.opensAt
  `reg_closes_at` TIMESTAMP NOT NULL,          -- registration.closesAt
  `reg_fee` DECIMAL(10,2) NOT NULL,            -- registration.fee
  `reg_capacity` INT NULL,                     -- registration.capacity
  `status` ENUM('draft','published','registration_open','in_progress','completed','cancelled') NOT NULL,
  `starts_at` TIMESTAMP NULL DEFAULT NULL,
  `ends_at` TIMESTAMP NULL DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  CONSTRAINT `fk_tournaments_organizer` FOREIGN KEY (`organizer_id`)
    REFERENCES `users` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_tournaments_facility` FOREIGN KEY (`facility_id`)
    REFERENCES `facilities` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  INDEX `idx_tournaments_organizer_status` (`organizer_id`, `status`),
  INDEX `idx_tournaments_status_starts` (`status`, `starts_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Mongo parity note: db/schema.js now stores registration amount/currency
-- snapshots and allows paymentStatus='pending' while a manual payment is
-- awaiting confirmation. This legacy relational reference is not used by the
-- backend and remains illustrative.
CREATE TABLE IF NOT EXISTS `tournament_registrations` (
  `id` CHAR(36) NOT NULL DEFAULT (UUID()),
  `tournament_id` CHAR(36) NOT NULL,
  `team_name` VARCHAR(255) NULL,
  `seed` INT NULL,
  `status` ENUM('pending','confirmed','waitlisted','withdrawn') NOT NULL,
  `payment_status` ENUM('unpaid','paid','refunded') NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  CONSTRAINT `fk_treg_tournament` FOREIGN KEY (`tournament_id`)
    REFERENCES `tournaments` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  INDEX `idx_treg_tournament` (`tournament_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- tournament_registrations.playerIds[] array
CREATE TABLE IF NOT EXISTS `tournament_registration_players` (
  `registration_id` CHAR(36) NOT NULL,
  `player_id` CHAR(36) NOT NULL,
  PRIMARY KEY (`registration_id`, `player_id`),
  CONSTRAINT `fk_tregp_reg` FOREIGN KEY (`registration_id`)
    REFERENCES `tournament_registrations` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_tregp_player` FOREIGN KEY (`player_id`)
    REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------- organizer upgrade flow
-- Main Organizer = staff-approved player request; Co-Organizer = 6-digit invite code.
CREATE TABLE IF NOT EXISTS `organizer_requests` (
  `id` CHAR(36) NOT NULL DEFAULT (UUID()),
  `player_id` CHAR(36) NOT NULL,               -- playerId -> users
  `message` TEXT NULL,
  `status` ENUM('pending','approved','rejected') NOT NULL,
  `reviewed_by` CHAR(36) NULL,                 -- staff userId -> users
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `resolved_at` TIMESTAMP NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  CONSTRAINT `fk_orgreq_player` FOREIGN KEY (`player_id`)
    REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_orgreq_reviewer` FOREIGN KEY (`reviewed_by`)
    REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  INDEX `idx_orgreq_status_created` (`status`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `organizer_invites` (
  `id` CHAR(36) NOT NULL DEFAULT (UUID()),
  `tournament_id` CHAR(36) NOT NULL,
  `created_by` CHAR(36) NOT NULL,              -- main organizer -> users
  `code` VARCHAR(6) NOT NULL,                  -- 6-digit invite code
  `status` ENUM('active','redeemed','expired','revoked') NOT NULL,
  `redeemed_by` CHAR(36) NULL,
  `expires_at` TIMESTAMP NULL DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `redeemed_at` TIMESTAMP NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_invite_code` (`code`),
  CONSTRAINT `fk_invite_tournament` FOREIGN KEY (`tournament_id`)
    REFERENCES `tournaments` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_invite_creator` FOREIGN KEY (`created_by`)
    REFERENCES `users` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  INDEX `idx_invite_tournament_status` (`tournament_id`, `status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `tournament_organizers` (
  `tournament_id` CHAR(36) NOT NULL,
  `user_id` CHAR(36) NOT NULL,
  `role` ENUM('main','co') NOT NULL,           -- main = staff-assigned; co = invite-code
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`tournament_id`, `user_id`),
  CONSTRAINT `fk_torg_tournament` FOREIGN KEY (`tournament_id`)
    REFERENCES `tournaments` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_torg_user` FOREIGN KEY (`user_id`)
    REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------- bookings
CREATE TABLE IF NOT EXISTS `bookings` (
  `id` CHAR(36) NOT NULL DEFAULT (UUID()),
  `court_id` CHAR(36) NOT NULL,
  `facility_id` CHAR(36) NOT NULL,
  `player_id` CHAR(36) NOT NULL,               -- playerId -> users
  `start_at` TIMESTAMP NOT NULL,
  `end_at` TIMESTAMP NOT NULL,
  `amount` DECIMAL(10,2) NULL,
  `status` ENUM('pending','confirmed','checked_in','completed','cancelled','no_show') NOT NULL,
  `payment_status` ENUM('unpaid','pending','paid','refunded','partially_refunded') NOT NULL,
  `cancellation_reason` TEXT NULL,
  `checked_in_at` TIMESTAMP NULL DEFAULT NULL,
  `checked_out_at` TIMESTAMP NULL DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  CONSTRAINT `chk_bookings_times` CHECK (`end_at` > `start_at`),
  CONSTRAINT `fk_bookings_court` FOREIGN KEY (`court_id`)
    REFERENCES `courts` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_bookings_facility` FOREIGN KEY (`facility_id`)
    REFERENCES `facilities` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_bookings_player` FOREIGN KEY (`player_id`)
    REFERENCES `users` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  INDEX `idx_bookings_court_time` (`court_id`, `start_at`, `end_at`),
  INDEX `idx_bookings_player_time` (`player_id`, `start_at`),
  INDEX `idx_bookings_facility_time_status` (`facility_id`, `start_at`, `status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------- auth / misc
CREATE TABLE IF NOT EXISTS `password_resets` (
  `id` CHAR(36) NOT NULL DEFAULT (UUID()),
  `user_id` CHAR(36) NOT NULL,
  `token_hash` VARCHAR(255) NOT NULL,
  `expires_at` TIMESTAMP NOT NULL,
  `used_at` TIMESTAMP NULL DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_pwdreset_token` (`token_hash`),
  CONSTRAINT `fk_pwdreset_user` FOREIGN KEY (`user_id`)
    REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  INDEX `idx_pwdreset_expires` (`expires_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- MySQL has no TTL index; purge expired reset tokens with an EVENT (enable scheduler):
-- SET GLOBAL event_scheduler = ON;
-- CREATE EVENT IF NOT EXISTS `evt_pwdreset_purge`
--   ON SCHEDULE EVERY 1 HOUR DO DELETE FROM `password_resets` WHERE `expires_at` < NOW();

CREATE TABLE IF NOT EXISTS `notifications` (
  `id` CHAR(36) NOT NULL DEFAULT (UUID()),
  `user_id` CHAR(36) NOT NULL,
  `type` ENUM('booking','match','schedule_change','payment','system') NOT NULL,
  `title` VARCHAR(255) NOT NULL,
  `message` TEXT NOT NULL,
  `channel` ENUM('in_app','email','push') NULL,
  `read_at` TIMESTAMP NULL DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  CONSTRAINT `fk_notifications_user` FOREIGN KEY (`user_id`)
    REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  INDEX `idx_notifications_user_created` (`user_id`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------- money
CREATE TABLE IF NOT EXISTS `payments` (
  `id` CHAR(36) NOT NULL DEFAULT (UUID()),
  `user_id` CHAR(36) NOT NULL,
  `booking_id` CHAR(36) NULL,
  `tournament_id` CHAR(36) NULL,
  `amount` DECIMAL(10,2) NOT NULL,
  `currency` CHAR(3) NOT NULL DEFAULT 'USD',
  `provider` VARCHAR(100) NOT NULL,
  `provider_reference` VARCHAR(255) NULL,
  `status` ENUM('pending','paid','failed','refunded','partially_refunded') NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `paid_at` TIMESTAMP NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_payments_provider_ref` (`provider_reference`),
  CONSTRAINT `fk_payments_user` FOREIGN KEY (`user_id`)
    REFERENCES `users` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_payments_booking` FOREIGN KEY (`booking_id`)
    REFERENCES `bookings` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_payments_tournament` FOREIGN KEY (`tournament_id`)
    REFERENCES `tournaments` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  INDEX `idx_payments_user_created` (`user_id`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `refund_requests` (
  `id` CHAR(36) NOT NULL DEFAULT (UUID()),
  `booking_id` CHAR(36) NOT NULL,
  `requested_by` CHAR(36) NOT NULL,            -- requestedBy -> users
  `reviewed_by` CHAR(36) NULL,                 -- reviewedBy -> users
  `amount` DECIMAL(10,2) NOT NULL,
  `reason` TEXT NOT NULL,
  `status` ENUM('pending','approved','rejected','processed') NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `resolved_at` TIMESTAMP NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  CONSTRAINT `fk_refund_booking` FOREIGN KEY (`booking_id`)
    REFERENCES `bookings` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_refund_requested` FOREIGN KEY (`requested_by`)
    REFERENCES `users` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_refund_reviewed` FOREIGN KEY (`reviewed_by`)
    REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  INDEX `idx_refund_booking_status` (`booking_id`, `status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------- matches
CREATE TABLE IF NOT EXISTS `matches` (
  `id` CHAR(36) NOT NULL DEFAULT (UUID()),
  `tournament_id` CHAR(36) NOT NULL,
  `court_id` CHAR(36) NULL,
  `round` VARCHAR(100) NOT NULL,
  `scheduled_at` TIMESTAMP NOT NULL,
  `status` ENUM('scheduled','live','completed','walkover','cancelled') NOT NULL,
  `score` JSON NULL,                           -- was free-form object in Mongo
  `winner_registration_id` CHAR(36) NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  CONSTRAINT `fk_matches_tournament` FOREIGN KEY (`tournament_id`)
    REFERENCES `tournaments` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_matches_court` FOREIGN KEY (`court_id`)
    REFERENCES `courts` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_matches_winner` FOREIGN KEY (`winner_registration_id`)
    REFERENCES `tournament_registrations` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  INDEX `idx_matches_tournament_sched` (`tournament_id`, `scheduled_at`),
  INDEX `idx_matches_court_sched` (`court_id`, `scheduled_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- matches.registrationIds[] array
CREATE TABLE IF NOT EXISTS `match_registrations` (
  `match_id` CHAR(36) NOT NULL,
  `registration_id` CHAR(36) NOT NULL,
  PRIMARY KEY (`match_id`, `registration_id`),
  CONSTRAINT `fk_matchreg_match` FOREIGN KEY (`match_id`)
    REFERENCES `matches` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_matchreg_reg` FOREIGN KEY (`registration_id`)
    REFERENCES `tournament_registrations` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------- feedback / rankings / ops
CREATE TABLE IF NOT EXISTS `court_reviews` (
  `id` CHAR(36) NOT NULL DEFAULT (UUID()),
  `court_id` CHAR(36) NOT NULL,
  `player_id` CHAR(36) NOT NULL,
  `booking_id` CHAR(36) NOT NULL,
  `rating` TINYINT NOT NULL,
  `comment` TEXT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  CONSTRAINT `chk_reviews_rating` CHECK (`rating` BETWEEN 1 AND 5),
  CONSTRAINT `fk_reviews_court` FOREIGN KEY (`court_id`)
    REFERENCES `courts` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_reviews_player` FOREIGN KEY (`player_id`)
    REFERENCES `users` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_reviews_booking` FOREIGN KEY (`booking_id`)
    REFERENCES `bookings` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  UNIQUE KEY `uq_reviews_player_booking` (`player_id`, `booking_id`),
  INDEX `idx_reviews_court_created` (`court_id`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `player_rankings` (
  `id` CHAR(36) NOT NULL DEFAULT (UUID()),
  `player_id` CHAR(36) NOT NULL,
  `category` VARCHAR(100) NOT NULL,
  `rating` DECIMAL(10,2) NOT NULL,
  `rank` INT NOT NULL,
  `matches_played` INT NOT NULL DEFAULT 0,
  `wins` INT NOT NULL DEFAULT 0,
  `losses` INT NOT NULL DEFAULT 0,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_rankings_player_category` (`player_id`, `category`),
  CONSTRAINT `fk_rankings_player` FOREIGN KEY (`player_id`)
    REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  INDEX `idx_rankings_category_rank` (`category`, `rank`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `issue_reports` (
  `id` CHAR(36) NOT NULL DEFAULT (UUID()),
  `facility_id` CHAR(36) NOT NULL,
  `court_id` CHAR(36) NULL,
  `reported_by` CHAR(36) NOT NULL,
  `assigned_to` CHAR(36) NULL,
  `title` VARCHAR(255) NOT NULL,
  `description` TEXT NOT NULL,
  `priority` ENUM('low','medium','high','critical') NOT NULL,
  `status` ENUM('open','in_progress','resolved','closed') NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `resolved_at` TIMESTAMP NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  CONSTRAINT `fk_issues_facility` FOREIGN KEY (`facility_id`)
    REFERENCES `facilities` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_issues_court` FOREIGN KEY (`court_id`)
    REFERENCES `courts` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_issues_reporter` FOREIGN KEY (`reported_by`)
    REFERENCES `users` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_issues_assignee` FOREIGN KEY (`assigned_to`)
    REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  INDEX `idx_issues_facility_status_priority` (`facility_id`, `status`, `priority`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `reports` (
  `id` CHAR(36) NOT NULL DEFAULT (UUID()),
  `requested_by` CHAR(36) NOT NULL,
  `facility_id` CHAR(36) NULL,
  `tournament_id` CHAR(36) NULL,
  `type` ENUM('platform','facility','booking','revenue','tournament','user_activity') NOT NULL,
  `period` JSON NULL,                          -- was free-form object in Mongo
  `status` ENUM('queued','processing','ready','failed') NOT NULL,
  `file_url` TEXT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  CONSTRAINT `fk_reports_requester` FOREIGN KEY (`requested_by`)
    REFERENCES `users` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_reports_facility` FOREIGN KEY (`facility_id`)
    REFERENCES `facilities` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_reports_tournament` FOREIGN KEY (`tournament_id`)
    REFERENCES `tournaments` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  INDEX `idx_reports_requester_created` (`requested_by`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
