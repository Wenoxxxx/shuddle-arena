// Shuddle Arena — finalized MongoDB schema (normalized from frontend).
// Paste-ready for mongosh (local) and MongoDB Atlas Shell / Data Explorer.
// Usage local:  mongosh "mongodb://localhost:27017" db/dbschema.js
// Usage Atlas:  mongosh "<atlas-uri>/shuddle_arena" db/dbschema.js
//        or paste this whole file into Atlas > Database > ... > Shell (Compass: the >_MONGOSH panel).
// db/dbschema.sql is generated from this file as a MySQL reference mirror.
//
// Live database (shuddle_arena, scanned 2026-11-18) vs this file. These differences are deliberate:
// - refund_requests and tournament_refunds still exist there; `npm run db:normalize -- --apply` merges them into refunds.
// - payments' live validator still requires userId until db:setup or db:normalize re-applies these validators.
// - Legacy fields no code reads, kept out of the schema: tournaments.format/category/bracketType/prizePool/registration,
//   users.currentTournamentId, and idempotencyKey indexes on bookings, payments and tournament_registrations.
// - Not defined here: sessions (express-session store), GridFS buckets (player_documents.*, payment/refund proofs).
//
// Scope: full court + tournament system per context/court-tournament-system-spec (1).md.
// - Currency is PHP peso (court rates, tournament fees).
// - Derived via aggregation, never stored: entries count, records (W-L), ratings,
//   slots-open, courts-count, bookings count, lastVisit.
// - Brackets page sorts matches by (round, matchNumber); no brackets collection.
// - LiveScores = matches with status live. Schedule grids = bookings + matches view.
// - Organizer access is an upgrade on a player account: staff-approved Main via
//   organizer_requests, or Co- via organizer_invites 6-digit code (tournament_organizers).

// Also imported by the API; importing never opens or changes a database.

const stageFormat = {
  bsonType: 'object',
  properties: {
    pointsPerGame: { bsonType: 'int' }, winBy: { bsonType: 'int' }, cap: { bsonType: 'int' },
    gamesPerMatch: { bsonType: 'int', enum: [1, 3, 5], description: 'Best of 5 is pickleball only (checked in the API)' },
    slotMinutes: { bsonType: 'int' }
  }
};

const collections = {
  users: {
    required: ['email', 'roles', 'profile', 'status', 'createdAt', 'updatedAt'],
    properties: {
      email: { bsonType: 'string', description: 'Unique login email; managed players use a placeholder that cannot sign in' },
      passwordHash: { bsonType: 'string', description: 'Absent for managed player profiles' },
      managed: { bsonType: 'bool', description: 'True for a player profile run by a representative; cannot log in or umpire' },
      managedBy: { bsonType: 'objectId', description: 'Representative account that owns this managed player' },
      managedRelationship: { enum: ['parent', 'guardian', 'coach', 'relative', 'other'] },
      managedConsent: {
        bsonType: 'object',
        description: 'Representative consent for a managed player, kept with its timestamp',
        properties: {
          accepted: { bsonType: 'bool' },
          acceptedAt: { bsonType: 'date' },
          acceptedBy: { bsonType: 'objectId' }
        }
      },
      currentTournamentId: { bsonType: ['objectId', 'null'], description: 'Organizer current tournament; client never decides access' },
      organizerSport: { enum: ['badminton', 'pickleball'], description: 'Sport this organizer creates tournaments for; missing means badminton' },
      googleId: { bsonType: 'string' },
      profilePicture: {
        bsonType: 'object', required: ['full', 'thumb'],
        properties: { full: { bsonType: 'objectId' }, thumb: { bsonType: 'objectId' } }
      },
      passwordSetAt: { bsonType: 'date', description: 'Google account has a usable password after verified reset' },
      adminPin: {
        bsonType: 'object',
        description: 'Superadmin personal 6-digit PIN (bcrypt) that confirms sensitive changes; never returned to clients',
        properties: {
          hash: { bsonType: 'string' },
          setAt: { bsonType: 'date' },
          failedAttempts: { bsonType: 'int', minimum: 0, description: 'Wrong PINs since the last success; kept on the account so a new session does not reset it' },
          lockedUntil: { bsonType: ['date', 'null'] }
        }
      },
      roles: {
        bsonType: 'array',
        minItems: 1,
        items: { enum: ['player', 'staff', 'court_owner', 'tournament_organizer', 'superadmin'] },
        description: 'Player / Staff (owner-created) / Court Owner / Organizer (player upgrade) / Superadmin (provisioned).'
      },
      profile: {
        bsonType: 'object',
        required: ['firstName', 'lastName'],
        properties: {
          firstName: { bsonType: 'string' },
          lastName: { bsonType: 'string' },
          suffix: { enum: ['', 'Jr.', 'Sr.', 'II', 'III', 'IV', 'V'] },
          middleInitial: { bsonType: 'string' },
          birthdate: { bsonType: ['date', 'null'] },
          sex: { enum: ['male', 'female'] },
          address: {
            bsonType: 'object',
            properties: {
              regionCode: { bsonType: 'string' },
              regionName: { bsonType: 'string' },
              provinceCode: { bsonType: 'string' },
              provinceName: { bsonType: 'string' },
              cityCode: { bsonType: 'string' },
              cityName: { bsonType: 'string' },
              barangayCode: { bsonType: 'string' },
              barangayName: { bsonType: 'string' }
            }
          },
          team: { bsonType: 'string', description: 'Team or club; autocomplete from existing names, new names allowed' },
          teamKey: { bsonType: ['string', 'null'], description: 'Normalized team key (lowercase, no accents/punctuation); null when no team' },
          verificationStatus: { enum: ['none', 'pending', 'verified', 'rejected'], description: 'Tournament Player verification: none -> pending -> verified | rejected' },
          tournamentPlayerId: { bsonType: 'string', description: 'Unique TP-XXXXXXXX assigned on verification approval; never reused' },
          identityKey: { bsonType: 'string', description: 'Normalized last|first|birthdate; unique across verified Tournament Players' },
          verificationSubmittedAt: { bsonType: ['date', 'null'] },
          verificationReminderSentAt: { bsonType: ['date', 'null'], description: 'Set once the overdue reminder to Super Admins is sent' },
          verificationDecidedAt: { bsonType: ['date', 'null'] },
          verificationDecidedBy: { bsonType: 'objectId', description: 'Super Admin who last decided the verification' },
          verificationReason: { bsonType: 'string', description: 'Preset rejection reason code' },
          verificationNote: { bsonType: 'string' },
          middleName: { bsonType: 'string', description: 'Optional middle name collected at verification; display uses its initial' },
          idStatus: { enum: ['unverified', 'verified', 'rejected'] },
          idVerifiedBy: { bsonType: 'objectId', description: 'Tournament Manager who last decided the ID documents' },
          idVerifiedAt: { bsonType: ['date', 'null'] },
          idStatusReason: { bsonType: 'string', description: 'Why the latest ID/document decision was made' },
          duplicateFlag: { bsonType: 'bool', description: 'Same normalized name + birthdate as another account' },
          phone: { bsonType: 'string' },
          contactEmail: { bsonType: 'string', description: 'Optional managed-player contact; falls back to the representative' },
          avatarUrl: { bsonType: 'string' }
        }
      },
      status: { enum: ['pending', 'active', 'suspended', 'deleted'] },
      emailVerifiedAt: { bsonType: ['date', 'null'] },
      terms: {
        bsonType: 'object',
        description: 'Consent to the Terms of Service and Privacy Policy, kept with the accepted version and timestamp',
        properties: {
          version: { bsonType: 'string', description: 'Version of the accepted Terms of Service and Privacy Policy' },
          acceptedAt: { bsonType: 'date', description: 'When the user accepted that version' }
        }
      },
      lastLoginAt: { bsonType: ['date', 'null'] },
      requestRevision: { bsonType: 'int', description: 'Serializes concurrent organizer requests' },
      staff: {
        bsonType: 'object',
        description: "Staff assignment, present only for accounts that are or were invited as staff. roles holds 'staff' if and only if status is active (services/staff.js)",
        properties: {
          status: { enum: ['invited', 'active', 'inactive', 'declined', 'revoked', 'expired'] },
          invitedBy: { bsonType: ['objectId', 'null'] },
          invitedAt: { bsonType: ['date', 'null'] },
          inviteExpiresAt: { bsonType: ['date', 'null'] },
          respondedAt: { bsonType: ['date', 'null'] },
          joinedAt: { bsonType: ['date', 'null'], description: 'UI Joined column' }
        }
      },
      ownerInvite: {
        bsonType: 'object',
        description: 'Present only for court owners a superadmin invited by email (services/staff.js)',
        properties: {
          invitedBy: { bsonType: 'objectId' },
          invitedAt: { bsonType: 'date' }
        }
      },
      createdAt: { bsonType: 'date' },
      updatedAt: { bsonType: 'date' }
    }
  },

  player_documents: {
    required: ['userId', 'kind', 'fileId', 'contentType', 'size', 'uploadedAt', 'createdAt', 'updatedAt'],
    properties: {
      userId: { bsonType: 'objectId', description: 'Owner account; only the owner may view the file' },
      kind: { enum: ['valid_id', 'guardian_id', 'birth_certificate', 'school_id', 'marriage_certificate', 'court_order', 'corrected_birth_certificate', 'new_valid_id'] },
      fileId: { bsonType: 'objectId', description: 'GridFS file id; never exposed as a public URL' },
      contentType: { bsonType: 'string' },
      size: { bsonType: 'int' },
      originalName: { bsonType: 'string' },
      uploadedAt: { bsonType: 'date' },
      createdAt: { bsonType: 'date' },
      updatedAt: { bsonType: 'date' }
    }
  },

  guest_documents: {
    required: ['entryId', 'tournamentId', 'guestIndex', 'kind', 'fileId', 'contentType', 'size', 'uploadedAt', 'createdAt', 'updatedAt'],
    properties: {
      entryId: { bsonType: 'objectId', description: 'Tournament entry the guest belongs to' },
      tournamentId: { bsonType: 'objectId' },
      guestIndex: { bsonType: 'int', description: 'Position of the guest in the entry guests array' },
      kind: { enum: ['valid_id', 'guardian_id', 'birth_certificate'] },
      fileId: { bsonType: 'objectId', description: 'GridFS file id; never exposed as a public URL' },
      contentType: { bsonType: 'string' },
      size: { bsonType: 'int' },
      originalName: { bsonType: 'string' },
      uploadedAt: { bsonType: 'date' },
      createdAt: { bsonType: 'date' },
      updatedAt: { bsonType: 'date' }
    }
  },

  account_recovery_requests: {
    required: ['requesterId', 'newEmail', 'firstName', 'lastName', 'birthdate', 'idFileId', 'status', 'createdAt', 'updatedAt'],
    properties: {
      requesterId: { bsonType: 'objectId', description: 'New account that filed the request; removed on approval' },
      newEmail: { bsonType: 'string', description: 'Verified email of the new account; becomes the old account email on approval' },
      firstName: { bsonType: 'string' },
      lastName: { bsonType: 'string' },
      middleName: { bsonType: 'string' },
      suffix: { enum: ['', 'Jr.', 'Sr.', 'II', 'III', 'IV', 'V'] },
      birthdate: { bsonType: 'date' },
      note: { bsonType: 'string' },
      idFileId: { bsonType: 'objectId', description: 'GridFS file id of the valid ID photo; never exposed as a public URL' },
      idContentType: { bsonType: 'string' },
      idSize: { bsonType: 'int' },
      idOriginalName: { bsonType: 'string' },
      matchedUserId: { bsonType: ['objectId', 'null'], description: 'Old verified account with the same name and birthdate, if any' },
      status: { enum: ['pending', 'approved_hold', 'applied', 'declined', 'objected', 'cancelled'] },
      holdUntil: { bsonType: ['date', 'null'], description: 'Earliest time an approved request may be applied (48-hour hold)' },
      decidedBy: { bsonType: ['objectId', 'null'] },
      decidedAt: { bsonType: ['date', 'null'] },
      decisionReason: { bsonType: 'string', description: 'Preset decision reason code' },
      decisionNote: { bsonType: 'string' },
      appliedAt: { bsonType: ['date', 'null'] },
      flagged: { bsonType: 'bool', description: 'True when the old-email holder objected; needs human follow-up' },
      createdAt: { bsonType: 'date' },
      updatedAt: { bsonType: 'date' }
    }
  },

  verification_change_requests: {
    required: ['userId', 'status', 'reason', 'createdAt', 'updatedAt'],
    properties: {
      userId: { bsonType: 'objectId', description: 'Tournament Player requesting a name/sex change' },
      status: { enum: ['pending', 'approved', 'rejected'] },
      reason: { enum: ['marriage', 'legal_name_change', 'correction', 'other'] },
      explanation: { bsonType: 'string' },
      requestedFirstName: { bsonType: 'string' },
      requestedLastName: { bsonType: 'string' },
      requestedMiddleName: { bsonType: 'string' },
      requestedSuffix: { enum: ['', 'Jr.', 'Sr.', 'II', 'III', 'IV', 'V'] },
      requestedSex: { enum: ['male', 'female'] },
      proofKinds: { bsonType: 'array', description: 'Supporting proof document kinds provided with the request', items: { bsonType: 'string' } },
      archivedDocuments: {
        bsonType: 'array',
        description: 'Replaced identity documents, visible only to the Super Admin',
        items: {
          bsonType: 'object',
          properties: {
            kind: { bsonType: 'string' },
            fileId: { bsonType: 'objectId' },
            contentType: { bsonType: 'string' },
            size: { bsonType: 'int' },
            originalName: { bsonType: 'string' },
            uploadedAt: { bsonType: 'date' },
            archivedAt: { bsonType: 'date' }
          }
        }
      },
      decidedBy: { bsonType: ['objectId', 'null'] },
      decidedAt: { bsonType: ['date', 'null'] },
      decisionReason: { bsonType: 'string', description: 'Preset decision reason code' },
      decisionNote: { bsonType: 'string' },
      createdAt: { bsonType: 'date' },
      updatedAt: { bsonType: 'date' }
    }
  },

  admin_audit: {
    required: ['targetId', 'targetType', 'action', 'reason', 'createdAt'],
    properties: {
      actorId: { bsonType: ['objectId', 'null'], description: 'Null for system actions such as automatic payment expiry' },
      actorRoles: { bsonType: 'array', items: { bsonType: 'string' }, description: 'Set when the actor account is hard deleted, so audit filters by role still find the entry' },
      targetId: { bsonType: 'objectId' },
      targetType: { enum: ['user', 'staff', 'refund', 'issue', 'booking', 'payment', 'tournament', 'tournament_category', 'registration', 'court', 'integration', 'match', 'tournament_court', 'court_block', 'umpire_assignment', 'verification', 'verification_change_request', 'team', 'account_recovery'] },
      action: { bsonType: 'string' },
      reason: { bsonType: 'string' },
      before: { bsonType: 'string' },
      after: { bsonType: 'string' },
      createdAt: { bsonType: 'date' }
    }
  },

  // Signup OTPs: one live code per email, checked before the account exists.
  email_verifications: {
    required: ['email', 'codeHash', 'expiresAt', 'attempts', 'createdAt'],
    properties: {
      email: { bsonType: 'string' },
      codeHash: { bsonType: 'string' },
      expiresAt: { bsonType: 'date' },
      attempts: { bsonType: 'int', minimum: 0 },
      createdAt: { bsonType: 'date' }
    }
  },

  password_resets: {
    required: ['userId', 'tokenHash', 'expiresAt', 'createdAt'],
    properties: {
      userId: { bsonType: 'objectId' },
      tokenHash: { bsonType: 'string' },
      expiresAt: { bsonType: 'date' },
      usedAt: { bsonType: ['date', 'null'] },
      createdAt: { bsonType: 'date' }
    }
  },

  integration_settings: {
    required: ['key', 'enabled', 'updatedAt', 'updatedBy'],
    properties: {
      key: { enum: ['google_auth', 'leaflet', 'resend', 'recaptcha', 'drive', 'pdf_reports', 'calendar'] },
      enabled: { bsonType: 'bool' },
      googleClientId: { bsonType: 'string' },
      googleClientSecret: { bsonType: 'string' },
      resendApiKey: { bsonType: 'string' },
      resendFromEmail: { bsonType: 'string' },
      leafletLatitude: { bsonType: ['double', 'int', 'decimal', 'null'] },
      leafletLongitude: { bsonType: ['double', 'int', 'decimal', 'null'] },
      recaptchaSiteKey: { bsonType: 'string' },
      recaptchaSecretKey: { bsonType: 'string' },
      updatedAt: { bsonType: 'date' },
      updatedBy: { bsonType: 'objectId' }
    }
  },

  notifications: {
    required: ['userId', 'type', 'title', 'message', 'createdAt'],
    properties: {
      userId: { bsonType: 'objectId' },
      type: { enum: ['booking', 'match', 'schedule_change', 'payment', 'system', 'tournament'] },
      channel: { enum: ['in_app', 'email', 'push'] },
      title: { bsonType: 'string' },
      message: { bsonType: 'string' },
      related: {
        bsonType: 'object',
        properties: {
          bookingId: { bsonType: ['objectId', 'null'] },
          registrationId: { bsonType: ['objectId', 'null'] },
          tournamentId: { bsonType: ['objectId', 'null'] },
          matchId: { bsonType: ['objectId', 'null'] },
          umpireAssignmentId: { bsonType: ['objectId', 'null'] }
        }
      },
      actionUrl: { bsonType: 'string', description: 'Deep link, e.g. /player/tournaments' },
      dedupeKey: { bsonType: 'string', description: 'Set on notices that must be sent once per user, e.g. booking-ending:<bookingId>' },
      readAt: { bsonType: ['date', 'null'] },
      createdAt: { bsonType: 'date' }
    }
  },

  courts: {
    required: ['name', 'courtNumber', 'status', 'createdAt', 'updatedAt'],
    properties: {
      name: { bsonType: 'string', description: 'Court 01 / Court A / VIP 01' },
      courtNumber: { bsonType: 'string', description: 'String: 01, A, VIP 01' },
      sport: { enum: ['badminton', 'pickleball'], description: 'Court sport, when assigned' },
      bookingRevision: { bsonType: 'int', description: 'Transaction serialization counter for slot reservations' },
      type: { enum: ['standard', 'tournament', 'vip'] },
      description: { bsonType: 'string', description: 'Court details shown to staff and players' },
      hourlyRate: { bsonType: ['double', 'int', 'decimal'], description: 'PHP per hour: 450 / 800 / 1200' },
      status: { enum: ['available', 'booked', 'maintenance', 'inactive'] },
      statusNote: { bsonType: 'string', description: 'Open for walk-ins / Booked until 6PM / Net replacement...' },
      openTime: { bsonType: 'string', description: 'Court opens at HH:mm, Asia/Manila; default 08:00' },
      closeTime: { bsonType: 'string', description: 'Court closes at HH:mm, Asia/Manila; default 22:00' },
      createdAt: { bsonType: 'date' },
      updatedAt: { bsonType: 'date' }
    }
  },

  bookings: {
    required: ['courtId', 'startAt', 'endAt', 'status', 'paymentStatus', 'createdAt', 'updatedAt'],
    properties: {
      courtId: { bsonType: 'objectId' },
      playerId: { bsonType: 'objectId', description: 'Absent for walk-ins, which use guestName instead' },
      guestName: { bsonType: 'string' },
      color: { bsonType: ['string', 'null'], description: 'Staff-picked player color tag', enum: ['yellow', 'green', 'blue', 'purple', 'pink', 'orange', 'teal', null] },
      startAt: { bsonType: 'date' },
      endAt: { bsonType: 'date' },
      durationMinutes: { bsonType: ['int', 'null'], description: 'Derived from endAt-startAt; stored for queue display (1 hour / 2 hours)' },
      amount: { bsonType: ['double', 'int', 'decimal', 'null'], description: 'PHP snapshot of court.hourlyRate x duration' },
      status: { enum: ['pending', 'confirmed', 'checked_in', 'completed', 'cancelled', 'no_show'], description: 'Checked in / No-show used by staff Check-ins queue' },
      paymentStatus: { enum: ['unpaid', 'pending', 'paid', 'refunded', 'partially_refunded'], description: 'Read shortcut derived from payments + refunds; written only by syncPaymentStatus' },
      calcomBookingUid: { bsonType: 'string' },
      calcomSyncStatus: { enum: ['synced', 'failed'] },
      source: { enum: ['online', 'walk_in', 'counter', 'tournament'] },
      cancellationReason: { bsonType: 'string' },
      notes: { bsonType: 'string' },
      checkedInAt: { bsonType: ['date', 'null'] },
      checkedOutAt: { bsonType: ['date', 'null'] },
      createdAt: { bsonType: 'date' },
      updatedAt: { bsonType: 'date' }
    }
  },

  payments: {
    required: ['type', 'amount', 'currency', 'method', 'status', 'createdAt'],
    properties: {
      userId: { bsonType: ['objectId', 'null'], description: 'Payer; null for a walk-in guest paying at the counter' },
      type: { enum: ['booking', 'tournament'], description: 'Which ledger this payment belongs to' },
      bookingId: { bsonType: ['objectId', 'null'] },
      registrationId: { bsonType: ['objectId', 'null'], description: 'Tournament entry payment; entries x fee in Earnings' },
      amount: { bsonType: ['double', 'int', 'decimal'], description: 'PHP amount' },
      currency: { bsonType: 'string', description: 'Default PHP' },
      method: { enum: ['gcash', 'maya', 'card', 'cash', 'bank', 'other'] },
      provider: { bsonType: 'string', description: 'Payment channel label recorded by staff (gcash / maya / card / cash / counter)' },
      providerReference: { bsonType: 'string' },
      receiptUrl: { bsonType: 'string' },
      status: { enum: ['pending', 'paid', 'failed', 'refunded', 'partially_refunded'] },
      createdAt: { bsonType: 'date' },
      paidAt: { bsonType: ['date', 'null'] },
      submittedBy: { bsonType: 'objectId', description: 'Tournament entry proof: the partner who sent the proof' },
      submittedAt: { bsonType: ['date', 'null'] },
      proofFileId: { bsonType: 'objectId', description: 'GridFS id in payment_proofs; never a public URL' },
      proofContentType: { bsonType: 'string' },
      proofSize: { bsonType: 'int' },
      proofOriginalName: { bsonType: 'string' },
      jerseySizes: {
        bsonType: 'array',
        description: 'One size per entry player; only when the tournament jersey option is on',
        items: {
          bsonType: 'object',
          properties: {
            playerId: { bsonType: 'objectId' },
            size: { enum: ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL'] }
          }
        }
      },
      confirmedBy: { bsonType: 'objectId' },
      confirmedAt: { bsonType: ['date', 'null'] },
      rejectionReason: { bsonType: 'string', description: 'Preset rejection reason code' },
      rejectionNote: { bsonType: 'string' }
    }
  },

  // One refund collection for booking cancellations and tournament entries (DB_NORMALIZATION_PHASE2_PLAN.md #3).
  // Tournament, category, players and entry code are read through registrationId, never copied here.
  refunds: {
    required: ['type', 'amount', 'status', 'createdAt', 'updatedAt'],
    properties: {
      type: { enum: ['booking', 'tournament'] },
      bookingId: { bsonType: ['objectId', 'null'], description: 'Set when type is booking' },
      registrationId: { bsonType: ['objectId', 'null'], description: 'Set when type is tournament; one refund per entry' },
      paymentId: { bsonType: ['objectId', 'null'] },
      requestedBy: { bsonType: ['objectId', 'null'] },
      amount: { bsonType: ['double', 'int', 'decimal'], description: 'Eligible amount snapshot (PHP) when requested' },
      refundedAmount: { bsonType: ['double', 'int', 'decimal', 'null'] },
      currency: { bsonType: 'string' },
      source: { enum: ['booking_cancelled', 'withdrawal', 'withdrawal_request', 'late_entry', 'tournament_cancelled', 'organizer_cancelled', 'category_cancelled'] },
      reason: { bsonType: 'string' },
      status: {
        enum: ['pending', 'approved', 'rejected', 'processed', 'refunded', 'denied'],
        description: 'Booking: pending > approved/rejected > processed. Tournament: pending > refunded/denied. Player sees Requested/Refunded'
      },
      reference: { bsonType: 'string' },
      note: { bsonType: 'string' },
      decidedBy: { bsonType: ['objectId', 'null'] },
      decidedAt: { bsonType: ['date', 'null'] },
      proofFileId: { bsonType: ['objectId', 'null'], description: 'GridFS id in refund_proofs; private, signed access only' },
      proofContentType: { bsonType: 'string' },
      proofSize: { bsonType: 'int' },
      proofOriginalName: { bsonType: 'string' },
      createdAt: { bsonType: 'date' },
      updatedAt: { bsonType: 'date' }
    }
  },

  tournaments: {
    required: ['organizerId', 'name', 'status', 'createdAt', 'updatedAt'],
    properties: {
      organizerId: { bsonType: 'objectId', description: 'users._id with tournament_organizer role' },
      name: { bsonType: 'string' },
      sport: { enum: ['badminton', 'pickleball'], description: 'Badminton is scored live by the umpire; pickleball results are entered after the match. Missing means badminton (older documents)' },
      venue: { bsonType: 'string' },
      description: { bsonType: 'string' },
      rules: { bsonType: 'string' },
      posterUrl: { bsonType: 'string', description: 'URL to poster image' },
      posterImage: {
        bsonType: 'object',
        description: 'Uploaded poster file; posterUrl serves it when present',
        properties: {
          fileId: { bsonType: 'objectId' },
          contentType: { bsonType: 'string' },
          size: { bsonType: 'int' },
          originalName: { bsonType: 'string' },
          uploadedAt: { bsonType: 'date' }
        }
      },
      startsAt: { bsonType: ['date', 'null'] },
      endsAt: { bsonType: ['date', 'null'] },
      startTime: { bsonType: 'string', description: 'HH:mm in Asia/Manila' },
      endTime: { bsonType: 'string', description: 'HH:mm in Asia/Manila (approximate end)' },
      registrationOpensAt: { bsonType: ['date', 'null'] },
      registrationClosesAt: { bsonType: ['date', 'null'] },
      officialPlayersFrom: { bsonType: ['date', 'null'], description: 'Players may see the official players list from this time; null keeps it hidden' },
      perPlayerCategoryLimit: { bsonType: ['int', 'null'], description: 'Max categories one player may enter' },
      jerseyOption: { bsonType: 'bool', description: 'Whether the payment form asks for jersey sizes' },
      payment: {
        bsonType: 'object',
        properties: {
          gcashQrUrl: { bsonType: 'string' },
          qrImage: {
            bsonType: 'object',
            description: 'Uploaded GCash QR file; gcashQrUrl serves it when present',
            properties: {
              fileId: { bsonType: 'objectId' },
              contentType: { bsonType: 'string' },
              size: { bsonType: 'int' },
              originalName: { bsonType: 'string' },
              uploadedAt: { bsonType: 'date' }
            }
          },
          bankDetails: { bsonType: 'string' },
          paymentDeadline: { bsonType: ['date', 'null'] },
          reminderLeadHours: { bsonType: ['int', 'null'], description: 'Send one payment reminder this many hours before the deadline (default 24)' },
          refundPolicyText: { bsonType: 'string' },
          withdrawalCutoff: { bsonType: ['date', 'null'] }
        }
      },
      scoringSettings: {
        bsonType: 'object',
        properties: {
          pointsPerGame: { bsonType: 'int' },
          winBy: { bsonType: 'int' },
          cap: { bsonType: 'int' },
          gamesPerMatch: { bsonType: 'int', enum: [1, 3] },
          roundOverrides: {
            bsonType: 'array',
            items: {
              bsonType: 'object',
              properties: {
                round: { bsonType: 'string' },
                pointsPerGame: { bsonType: 'int' },
                winBy: { bsonType: 'int' },
                cap: { bsonType: 'int' },
          gamesPerMatch: { bsonType: 'int', enum: [1, 3] }
              }
            }
          },
          youreNextMinutes: { bsonType: 'int' },
          umpireSettings: {
            bsonType: 'object',
            properties: {
              wrongAttemptLimit: { bsonType: 'int' },
              cooldownMinutes: { bsonType: 'int' },
              startEarlyMinutes: { bsonType: 'int' },
              defaultTimerMinutes: { bsonType: 'int', description: 'No-show default timer length; defaults to 5' }
            }
          },
          walkoverPointCredit: {
            bsonType: ['object', 'null'],
            properties: {
              winnerPoints: { bsonType: 'int' },
              loserPoints: { bsonType: 'int' }
            }
          },
          restRequired: { bsonType: 'bool' }
        }
      },
      completedAt: { bsonType: ['date', 'null'] },
      previousEditionId: { bsonType: ['objectId', 'null'], description: 'Previous edition of the same tournament series' },
      seriesId: { bsonType: ['objectId', 'null'], description: 'First edition id; shared by every linked edition' },
      editionNumber: { bsonType: ['int', 'null'] },
      postponedAt: { bsonType: ['date', 'null'] },
      postponement: {
        bsonType: 'object',
        description: 'Latest postponement: previous and new dates (Asia/Manila times stored as UTC)',
        properties: {
          previousStartsAt: { bsonType: ['date', 'null'] },
          previousEndsAt: { bsonType: ['date', 'null'] },
          startsAt: { bsonType: ['date', 'null'] },
          endsAt: { bsonType: ['date', 'null'] },
          reason: { bsonType: 'string' },
          by: { bsonType: 'objectId' }
        }
      },
      cancelledAt: { bsonType: ['date', 'null'] },
      cancellationReason: { bsonType: 'string' },
      resultsLockedAt: { bsonType: ['date', 'null'], description: 'Set when the organizer completes the tournament; results are read-only afterwards' },
      scheduleRevision: { bsonType: 'int' },
      schedulePublishedAt: { bsonType: ['date', 'null'] },
      archivedAt: { bsonType: ['date', 'null'], description: 'Hidden from default lists once a finished tournament is archived' },
      contactPerson: {
        bsonType: 'object',
        properties: {
          name: { bsonType: 'string' },
          phone: { bsonType: 'string' },
          email: { bsonType: 'string' }
        }
      },
      registrationRevision: { bsonType: 'int', description: 'Concurrency counter for entry transactions' },
      status: { enum: ['draft', 'open', 'closed', 'ongoing', 'completed', 'postponed', 'cancelled'] },
      createdAt: { bsonType: 'date' },
      updatedAt: { bsonType: 'date' }
    }
  },

  tournament_categories: {
    required: ['tournamentId', 'type', 'gender', 'entryFee', 'slotLimit', 'format', 'createdAt', 'updatedAt'],
    properties: {
      tournamentId: { bsonType: 'objectId' },
      type: { enum: ['singles', 'doubles'] },
      gender: { enum: ['mens', 'womens', 'mixed'] },
      ageGroup: { bsonType: 'string', description: 'Optional, e.g. 35+, U-18' },
      levelLabel: { bsonType: 'string', description: 'Free text, e.g. Beginner, Intermediate' },
      legacyRoundFormats: { bsonType: 'array', items: { bsonType: 'object', properties: { ...stageFormat.properties, round: { bsonType:'string' } } } },
      stageFormats: { bsonType: 'object', properties: { bracket: stageFormat, knockout: stageFormat } },
      entryFee: { bsonType: ['double', 'int', 'decimal'], description: 'PHP per entry (per pair for doubles)' },
      slotLimit: { bsonType: 'int', description: 'Max entries in this category' },
      format: { enum: ['group_then_knockout', 'round_robin', 'single_elimination', 'double_elimination'], description: 'double_elimination is pickleball only' },
      numGroups: { bsonType: ['int', 'null'] },
      groupSize: { bsonType: ['int', 'null'] },
      qualifyPerGroup: { bsonType: 'int', description: '1 or 2 entries advance from each group' },
      knockoutStartAt: { enum: ['round_of_16', 'quarterfinals', 'semis', 'final'] },
      drawStatus: { bsonType: ['string', 'null'], enum: ['draft', 'locked', null] },
      drawRevision: { bsonType: 'int' },
      drawGeneratedAt: { bsonType: ['date', 'null'] },
      drawLockedAt: { bsonType: ['date', 'null'] },
      drawLockedBy: { bsonType: ['objectId', 'null'] },
      status: { enum: ['active', 'cancelled'], description: 'Cancelled categories stop entries and end live ones with refunds' },
      cancellationReason: { bsonType: 'string', description: 'Organizer-stated reason, e.g. insufficient entries' },
      cancelledAt: { bsonType: ['date', 'null'] },
      citySeparation: { bsonType: 'bool' },
      requiresBirthCert: { bsonType: 'bool', description: 'Age categories require birth certificate' },
      thirdPlaceMatch: { bsonType: 'bool', description: 'Optional third-place match; default off. When off, beaten semifinalists share third place' },
      resultsRevision: { bsonType: 'int', description: 'Concurrency counter for automatic standings/advancement recalculation' },
      results: {
        bsonType: 'object',
        description: 'Final placements. championPlayerIds/Name/Team make the winning pair readable by the next edition for defending-champion seeding.',
        properties: {
          completedAt: { bsonType: ['date', 'null'] },
          source: { enum: ['knockout', 'standings', null] },
          championRegistrationId: { bsonType: ['objectId', 'null'] },
          championPlayerIds: { bsonType: 'array', items: { bsonType: 'objectId' } },
          championName: { bsonType: 'string' },
          championTeam: { bsonType: 'string' },
          runnerUpRegistrationId: { bsonType: ['objectId', 'null'] },
          runnerUpPlayerIds: { bsonType: 'array', items: { bsonType: 'objectId' } },
          runnerUpName: { bsonType: 'string' },
          runnerUpTeam: { bsonType: 'string' },
          thirdRegistrationIds: { bsonType: 'array', items: { bsonType: 'objectId' } },
          thirdNames: { bsonType: 'array', items: { bsonType: 'string' } },
          placementOrder: {
            bsonType: 'array',
            items: {
              bsonType: 'object',
              properties: {
                rank: { bsonType: 'int' },
                registrationId: { bsonType: 'objectId' },
                name: { bsonType: 'string' },
                team: { bsonType: 'string' }
              }
            }
          }
        }
      },
      createdAt: { bsonType: 'date' },
      updatedAt: { bsonType: 'date' }
    }
  },

  tournament_registrations: {
    required: ['tournamentId', 'playerIds', 'registeredBy', 'status', 'paymentStatus', 'createdAt'],
    properties: {
      tournamentId: { bsonType: 'objectId' },
      categoryId: { bsonType: 'objectId', description: 'Required for entries submitted through the player entry form' },
      playerIds: {
        bsonType: 'array',
        items: { bsonType: 'objectId' },
        description: 'Account players (empty for guest-only entries); each player may hold only one live entry per category'
      },
      registeredBy: { bsonType: 'objectId' },
      submittedBy: { bsonType: 'objectId', description: 'Player who submitted this entry form' },
      partnerId: { bsonType: 'objectId', description: 'Doubles partner account; absent for singles' },
      partnerStatus: { enum: ['pending', 'accepted', 'declined', 'expired', 'cancelled'] },
      partnerInvitedAt: { bsonType: ['date', 'null'] },
      partnerRespondedAt: { bsonType: ['date', 'null'] },
      partnerExpiresAt: { bsonType: ['date', 'null'] },
      partnerInviteReminderSentAt: { bsonType: ['date', 'null'], description: 'Set once the 24-hour partner invite reminder is sent' },
      partnerInviteNonce: { bsonType: ['string', 'null'], description: 'Rotates on each partner invite; consumed with the one-time email link' },
      registrantId: { bsonType: ['objectId', 'null'], description: 'Player being registered; differs from the submitter when registering another player' },
      inviteStatus: { enum: ['pending', 'accepted', 'declined', 'expired', 'cancelled', null], description: 'Registrant invite answer for register-another-player singles entries' },
      inviteInvitedAt: { bsonType: ['date', 'null'] },
      inviteRespondedAt: { bsonType: ['date', 'null'] },
      inviteExpiresAt: { bsonType: ['date', 'null'] },
      inviteReminderSentAt: { bsonType: ['date', 'null'], description: 'Set once the 24-hour registrant invite reminder is sent' },
      inviteNonce: { bsonType: ['string', 'null'], description: 'Rotates on each registrant invite; consumed with the one-time email link' },
      submittedAt: { bsonType: ['date', 'null'] },
      cancelledAt: { bsonType: ['date', 'null'] },
      organizerHiddenAt: { bsonType: ['date', 'null'], description: 'Organizer-list archive marker; entry and history are retained' },
      playerHiddenBy: {
        bsonType: 'array',
        items: { bsonType: 'objectId' },
        description: 'Players who removed this ended entry from My entries; each partner hides it separately and the record is retained'
      },
      cancelReason: { bsonType: 'string' },
      amount: { bsonType: ['double', 'int', 'decimal'], description: 'PHP entry-fee snapshot at registration' },
      currency: { bsonType: 'string', description: 'Currency snapshot, currently PHP' },
      teamName: { bsonType: 'string', description: 'One team/club per entry; defaults to submitter profile team' },
      teamKey: { bsonType: ['string', 'null'], description: 'Normalized team key; null when no team ("None" is never a team)' },
      guests: {
        bsonType: 'array',
        description: 'Tournament-scoped guest players, stored on the entry only (no accounts, no history)',
        items: {
          bsonType: 'object',
          properties: {
            firstName: { bsonType: 'string' },
            lastName: { bsonType: 'string' },
            middleName: { bsonType: 'string' },
            suffix: { enum: ['', 'Jr.', 'Sr.', 'II', 'III', 'IV', 'V'] },
            birthdate: { bsonType: 'date' },
            sex: { enum: ['male', 'female'] },
            cityCode: { bsonType: 'string', description: 'PSGC city/municipality code, for place separation' },
            cityName: { bsonType: 'string' },
            teamName: { bsonType: 'string' },
            teamKey: { bsonType: ['string', 'null'] },
            relationship: { enum: ['parent', 'guardian', 'coach', 'relative', 'other', null] },
            consentAt: { bsonType: ['date', 'null'] },
            warningAcknowledged: { bsonType: 'bool' }
          }
        }
      },
      seed: { bsonType: ['int', 'null'], description: '1,2,3... null until organizer seeds' },
      status: { enum: [
        'pending', 'confirmed', 'waitlisted', 'withdrawn',
        'submitted', 'pending_partner', 'pending_invitee', 'under_review', 'cancelled', 'rejected',
        'approved', 'payment_submitted', 'active', 'expired', 'disqualified'
      ] },
      entryCode: { bsonType: 'string', description: 'Unique ENT-XXXXXX reference issued on approval' },
      paymentDeadline: { bsonType: ['date', 'null'], description: 'Tournament payment deadline snapshot at approval' },
      paymentReminderSentAt: { bsonType: ['date', 'null'], description: 'Set once the payment reminder is sent' },
      expiredAt: { bsonType: ['date', 'null'] },
      decision: { enum: ['approved', 'rejected'], description: 'Final manager decision; null while under review' },
      decidedBy: { bsonType: 'objectId' },
      decidedAt: { bsonType: ['date', 'null'] },
      approvedAt: { bsonType: ['date', 'null'] },
      rejectedAt: { bsonType: ['date', 'null'] },
      rejectionReason: { bsonType: 'string', description: 'Preset rejection reason code' },
      rejectionNote: { bsonType: 'string' },
      paymentStatus: { enum: ['unpaid', 'pending', 'paid', 'refunded'], description: 'Read shortcut derived from payments + refunds; written only by syncPaymentStatus' },
      refundStatus: { enum: ['refund_pending', 'refunded', 'refund_denied', null], description: 'Set when a paid entry is withdrawn or cancelled; see refunds' },
      withdrawal: {
        bsonType: 'object',
        description: 'Player withdrawal of an active entry (or a manager-approved request after the cutoff)',
        properties: {
          at: { bsonType: 'date' },
          by: { bsonType: 'objectId' },
          reason: { bsonType: 'string', description: 'Preset cancel reason code' },
          note: { bsonType: 'string' },
          beforeCutoff: { bsonType: 'bool' },
          drawLocked: { bsonType: 'bool', description: 'True when the category draw was locked at withdrawal time' },
          byOrganizer: { bsonType: 'bool', description: 'True when a manager cancelled the entry; no refund once the draw is locked' },
          walkoversConfirmedAt: { bsonType: ['date', 'null'], description: 'Manager confirmed that unplayed matches become walkovers' },
          walkoversConfirmedBy: { bsonType: ['objectId', 'null'] }
        }
      },
      withdrawalRequest: {
        bsonType: 'object',
        description: 'Request sent after the withdrawal cutoff; the manager decides',
        properties: {
          status: { enum: ['pending', 'approved', 'denied'] },
          reason: { bsonType: 'string' },
          note: { bsonType: 'string' },
          requestedBy: { bsonType: 'objectId' },
          requestedAt: { bsonType: 'date' },
          decidedBy: { bsonType: ['objectId', 'null'] },
          decidedAt: { bsonType: ['date', 'null'] },
          decisionNote: { bsonType: 'string' }
        }
      },
      createdAt: { bsonType: 'date' },
      updatedAt: { bsonType: ['date', 'null'] }
    }
  },

  tournament_courts: {
    required: ['tournamentId', 'name', 'status', 'windows', 'createdAt', 'updatedAt'],
    properties: {
      tournamentId: { bsonType: 'objectId' },
      name: { bsonType: 'string' },
      dayPlanned: { bsonType: 'bool' },
      courtListingId: { bsonType: ['objectId', 'null'], description: 'Optional court listing in the booking system' },
      status: { enum: ['active', 'cancelled'] },
      windows: {
        bsonType: 'array',
        minItems: 1,
        items: {
          bsonType: 'object',
          required: ['startAt', 'endAt'],
          properties: {
            startAt: { bsonType: 'date' },
            endAt: { bsonType: 'date' }
          }
        }
      },
      createdAt: { bsonType: 'date' },
      updatedAt: { bsonType: 'date' }
    }
  },

  court_blocks: {
    required: ['tournamentId', 'courtId', 'startAt', 'endAt', 'status', 'createdAt', 'updatedAt'],
    properties: {
      tournamentId: { bsonType: 'objectId' },
      tournamentCourtId: { bsonType: 'objectId' },
      matchId: { bsonType: 'objectId' },
      courtId: { bsonType: 'objectId' },
      startAt: { bsonType: 'date' },
      endAt: { bsonType: 'date' },
      status: { enum: ['active', 'released'] },
      publishedAt: { bsonType: ['date', 'null'] },
      releasedAt: { bsonType: ['date', 'null'] },
      releaseReason: { bsonType: 'string' },
      createdAt: { bsonType: 'date' },
      updatedAt: { bsonType: 'date' }
    }
  },

  umpire_assignments: {
    required: ['tournamentId', 'playerId', 'invitedBy', 'status', 'wrongAttempts', 'createdAt', 'updatedAt'],
    properties: {
      tournamentId: { bsonType: 'objectId' },
      tournamentCourtId: { bsonType: 'objectId' },
      courtListingId: { bsonType: ['objectId', 'null'] },
      day: { bsonType: 'string', description: 'YYYY-MM-DD in Asia/Manila' },
      playerId: { bsonType: 'objectId' },
      invitedBy: { bsonType: 'objectId' },
      status: { enum: ['invited', 'accepted', 'active', 'declined', 'revoked', 'expired'] },
      codeHash: { bsonType: 'string', description: 'Salted hash only; never store the plain code' },
      codeSalt: { bsonType: 'string' },
      codeExpiresAt: { bsonType: 'date' },
      wrongAttempts: { bsonType: 'int' },
      lockedUntil: { bsonType: ['date', 'null'] },
      unlockedAt: { bsonType: ['date', 'null'] },
      acceptedAt: { bsonType: ['date', 'null'] },
      eligibilityConfirmedBy: { bsonType: ['objectId', 'null'] },
      eligibilityConfirmedAt: { bsonType: ['date', 'null'] },
      codeGeneration: { bsonType: 'int' },
      codeDeliveredAt: { bsonType: ['date', 'null'] },
      scoreRevision: { bsonType: 'int' },
      createdAt: { bsonType: 'date' },
      updatedAt: { bsonType: 'date' }
    }
  },

  score_events: {
    required: ['matchId', 'sequence', 'actorId', 'action', 'before', 'after', 'createdAt'],
    properties: {
      matchId: { bsonType: 'objectId' },
      sequence: { bsonType: 'int' },
      actorId: { bsonType: 'objectId' },
      umpireAssignmentId: { bsonType: ['objectId', 'null'] },
      action: { enum: ['start', 'resume', 'coin_toss', 'point', 'undo', 'interval', 'change_ends', 'next_game', 'timeout', 'default_timer', 'default_expired', 'player_arrived', 'withdrawn', 'retired', 'walkover', 'double_default', 'disqualified', 'completed', 'correction'] },
      side: { enum: ['A', 'B', null] },
      reversesSequence: { bsonType: ['int', 'null'] },
      before: { bsonType: 'string' },
      after: { bsonType: 'string' },
      createdAt: { bsonType: 'date' }
    }
  },

  organizer_requests: {
    required: ['playerId', 'status', 'createdAt'],
    properties: {
      playerId: { bsonType: 'objectId', description: 'Player requesting Main Organizer status from Staff' },
      message: { bsonType: 'string', description: 'Why the player wants to run a tournament' },
      sport: { enum: ['badminton', 'pickleball'], description: 'Sport the player will organize; becomes users.organizerSport on approval. Missing means badminton' },
      rejectionReason: { bsonType: 'string', description: 'Optional staff reason, shown to the player when rejected' },
      status: { enum: ['pending', 'approved', 'rejected'] },
      reviewedBy: { bsonType: ['objectId', 'null'], description: 'Staff user who reviewed' },
      createdAt: { bsonType: 'date' },
      resolvedAt: { bsonType: ['date', 'null'] }
    }
  },

  organizer_invites: {
    required: ['tournamentId', 'createdBy', 'code', 'status', 'createdAt'],
    properties: {
      tournamentId: { bsonType: 'objectId' },
      createdBy: { bsonType: 'objectId', description: 'Main organizer who issued the code' },
      code: { bsonType: 'string', description: '6-digit invite code, unique' },
      status: { enum: ['active', 'redeemed', 'expired', 'revoked'] },
      redeemedBy: { bsonType: ['objectId', 'null'] },
      revokedBy: { bsonType: ['objectId', 'null'] },
      revokedAt: { bsonType: ['date', 'null'] },
      expiresAt: { bsonType: ['date', 'null'] },
      createdAt: { bsonType: 'date' },
      redeemedAt: { bsonType: ['date', 'null'] }
    }
  },

  tournament_organizers: {
    required: ['tournamentId', 'userId', 'role', 'createdAt'],
    properties: {
      tournamentId: { bsonType: 'objectId' },
      userId: { bsonType: 'objectId', description: 'Player account with unlocked organizer access' },
      role: { enum: ['main', 'co'], description: 'main = staff-assigned; co = invite-code' },
      status: { enum: ['active', 'revoked'] },
      invitedBy: { bsonType: ['objectId', 'null'] },
      revokedBy: { bsonType: ['objectId', 'null'] },
      revokedAt: { bsonType: ['date', 'null'] },
      createdAt: { bsonType: 'date' }
    }
  },

  matches: {
    required: ['tournamentId', 'round', 'matchNumber', 'status', 'createdAt'],
    properties: {
      tournamentId: { bsonType: 'objectId' },
      categoryId: { bsonType: 'objectId' },
      stage: { enum: ['group', 'knockout'] },
      groupKey: { bsonType: 'string' },
      roundNo: { bsonType: 'int' },
      position: { bsonType: 'int' },
      gameNumber: { bsonType: 'int', description: 'G1, G2... sequence used by the spider bracket labels' },
      sourceGroupA: { bsonType: 'string', description: 'Qualifier placeholder: bracket key feeding side A' },
      sourceRankA: { bsonType: 'int' },
      sourceGroupB: { bsonType: 'string' },
      sourceQualifierA: { bsonType: 'int', description: 'Knockout slot determined after all group results' },
      sourceQualifierB: { bsonType: 'int', description: 'Knockout slot determined after all group results' },
      sourceRankB: { bsonType: 'int' },
      bracket: { enum: ['winners', 'losers', 'grand_final'], description: 'Double elimination: which bracket this match belongs to' },
      sourceMatchA: { bsonType: 'objectId', description: 'Double elimination: match feeding side A' },
      sourceTakeA: { enum: ['winner', 'loser'] },
      sourceMatchB: { bsonType: 'objectId', description: 'Double elimination: match feeding side B' },
      sourceTakeB: { enum: ['winner', 'loser'] },
      entryA: { bsonType: ['objectId', 'null'] },
      entryB: { bsonType: ['objectId', 'null'] },
      labelA: { bsonType: 'string' },
      labelB: { bsonType: 'string' },
      nextMatchId: { bsonType: ['objectId', 'null'] },
      nextSlot: { enum: ['A', 'B', null] },
      drawRevision: { bsonType: 'int' },
      round: { bsonType: 'string', description: 'Quarterfinal 1 / Semifinal 1 / Final; Brackets groups by this' },
      matchNumber: { bsonType: 'string', description: 'QF1, QF2, SF1, SF2, F for bracket order' },
      courtId: { bsonType: ['objectId', 'null'] },
      scheduledEndAt: { bsonType: ['date', 'null'] },
      unscheduledReason: { bsonType: ['string', 'null'] },
      scheduleLocked: { bsonType: 'bool' },
      scheduleHistory: {
        bsonType: 'array',
        items: {
          bsonType: 'object',
          properties: {
            courtId: { bsonType: ['objectId', 'null'] },
            scheduledAt: { bsonType: ['date', 'null'] },
            scheduledEndAt: { bsonType: ['date', 'null'] },
            changedAt: { bsonType: 'date' },
            changedBy: { bsonType: 'objectId' }
          }
        }
      },
      youreNextNotifiedAt: { bsonType: ['date', 'null'] },
      scoreSequence: { bsonType: 'int' },
      scoreState: {
        bsonType: 'object',
        properties: {
          currentGame: { bsonType: 'int' },
          games: {
            bsonType: 'array',
            items: { bsonType: 'object', required: ['a', 'b'], properties: { a: { bsonType: 'int' }, b: { bsonType: 'int' } } }
          },
          gamesWonA: { bsonType: 'int' },
          gamesWonB: { bsonType: 'int' },
          serverSide: { enum: ['A', 'B', null] },
          serverPlayerId: { bsonType: ['objectId', 'null'] },
          receiverPlayerId: { bsonType: ['objectId', 'null'] },
          courtSides: {
            bsonType: 'object',
            properties: {
              A: { bsonType: 'object', properties: { left: { bsonType: ['objectId', 'null'] }, right: { bsonType: ['objectId', 'null'] } } },
              B: { bsonType: 'object', properties: { left: { bsonType: ['objectId', 'null'] }, right: { bsonType: ['objectId', 'null'] } } }
            }
          },
          ends: { bsonType: 'object', properties: { A: { enum: ['near', 'far'] }, B: { enum: ['near', 'far'] } } },
          prompt: { enum: ['interval', 'change_ends', 'next_game', 'match_complete', null] },
          matchWinnerSide: { enum: ['A', 'B', null] },
          lastGameWinnerSide: { enum: ['A', 'B', null] },
          intervalCalled: { bsonType: 'bool' },
          changeEndsCalled: { bsonType: 'bool' }
        },
        description: 'Live badminton score state. Pickleball matches only keep games and the decided winner here.'
      },
      activeUmpireAssignmentId: { bsonType: ['objectId', 'null'] },
      designatedUmpireAssignmentId: { bsonType: ['objectId', 'null'], description: 'Organizer-picked umpire for this match; only they may start and score it' },
      outcomeType: { enum: ['NORMAL', 'WALKOVER', 'WITHDRAWN', 'RETIRED', 'DISQUALIFIED', 'DOUBLE_DEFAULT', null] },
      loserRegistrationId: { bsonType: ['objectId', 'null'] },
      resultStats: {
        bsonType: 'object',
        properties: {
          sideA: { bsonType: 'object', properties: {
            gamesFor: { bsonType: 'int' }, gamesAgainst: { bsonType: 'int' },
            pointsFor: { bsonType: ['int', 'null'] }, pointsAgainst: { bsonType: ['int', 'null'] }
          } },
          sideB: { bsonType: 'object', properties: {
            gamesFor: { bsonType: 'int' }, gamesAgainst: { bsonType: 'int' },
            pointsFor: { bsonType: ['int', 'null'] }, pointsAgainst: { bsonType: ['int', 'null'] }
          } }
        }
      },
      corrected: { bsonType: 'bool' },
      defaultDueAt: { bsonType: ['date', 'null'] },
      defaultAbsentSide: { enum: ['A', 'B', 'both', null] },
      defaultAbsentPlayerIds: { bsonType: 'array', items: { bsonType: 'objectId' }, description: 'Missing players when only part of a doubles side shows up' },
      defaultOverrideBy: { bsonType: ['objectId', 'null'], description: 'Organizer who let a partially absent pair play on' },
      defaultOverrideAt: { bsonType: ['date', 'null'] },
      registrationIds: { bsonType: 'array', items: { bsonType: 'objectId' }, description: 'Usually 2 entries; TBD = empty until draw' },
      scheduledAt: { bsonType: ['date', 'null'], description: 'Matches page Time column' },
      status: { enum: ['scheduled', 'live', 'completed', 'walkover', 'cancelled', 'bye'] },
      score: {
        bsonType: 'object',
        description: '21-14, 21-17 shape stored structured',
        properties: {
          sets: {
            bsonType: 'array',
            items: {
              bsonType: 'object',
              required: ['a', 'b'],
              properties: { a: { bsonType: 'int' }, b: { bsonType: 'int' } }
            }
          },
          walkover: { bsonType: 'bool' },
          note: { bsonType: 'string' }
        }
      },
      winnerRegistrationId: { bsonType: ['objectId', 'null'], description: 'Bracket winner highlight (W badge)' },
      completedAt: { bsonType: ['date', 'null'], description: 'When the umpire completed the match; bounds the correction window' },
      resultEntry: {
        bsonType: 'object',
        description: 'Pickleball: how the final result was entered after the match (per-game scores live in score.sets)',
        properties: {
          pointsPerGame: { bsonType: 'int', enum: [11, 15, 21], description: 'Format the scores were checked against' },
          gamesPerMatch: { bsonType: 'int', enum: [1, 3, 5] },
          courtLabel: { bsonType: 'string' },
          refereeName: { bsonType: 'string' },
          notes: { bsonType: 'string' },
          enteredBy: { bsonType: 'objectId' },
          enteredAt: { bsonType: 'date' },
          editedBy: { bsonType: ['objectId', 'null'] },
          editedAt: { bsonType: ['date', 'null'] }
        }
      },
      liveUpdatedAt: { bsonType: ['date', 'null'], description: 'LiveScores freshness' },
      createdAt: { bsonType: 'date' },
      updatedAt: { bsonType: ['date', 'null'] }
    }
  },

  court_reviews: {
    required: ['courtId', 'playerId', 'bookingId', 'rating', 'createdAt'],
    properties: {
      courtId: { bsonType: 'objectId' },
      playerId: { bsonType: 'objectId' },
      bookingId: { bsonType: 'objectId', description: 'Verified stay: one review per played booking' },
      rating: { bsonType: 'int', minimum: 1, maximum: 5 },
      categoryRatings: {
        bsonType: 'object',
        description: 'How was court, lighting, facilities? prompt breakdown',
        properties: {
          court: { bsonType: ['int', 'null'], minimum: 1, maximum: 5 },
          lighting: { bsonType: ['int', 'null'], minimum: 1, maximum: 5 },
          facilities: { bsonType: ['int', 'null'], minimum: 1, maximum: 5 }
        }
      },
      comment: { bsonType: 'string' },
      helpfulVotes: { bsonType: 'int', description: 'Count for Helpful votes stat' },
      createdAt: { bsonType: 'date' },
      updatedAt: { bsonType: ['date', 'null'] }
    }
  },

  issue_reports: {
    required: ['reportedBy', 'title', 'description', 'priority', 'status', 'createdAt'],
    properties: {
      courtId: { bsonType: ['objectId', 'null'] },
      reportedBy: { bsonType: 'objectId' },
      assignedTo: { bsonType: ['objectId', 'null'] },
      title: { bsonType: 'string' },
      description: { bsonType: 'string' },
      priority: { enum: ['low', 'medium', 'high', 'critical'] },
      category: { enum: ['system', 'facility'], description: 'system goes to superadmins, facility to staff; missing means facility' },
      status: { enum: ['open', 'in_progress', 'resolved', 'closed'] },
      createdAt: { bsonType: 'date' },
      resolvedAt: { bsonType: ['date', 'null'] }
    }
  },

  reports: {
    required: ['requestedBy', 'type', 'status', 'createdAt'],
    properties: {
      requestedBy: { bsonType: 'objectId' },
      tournamentId: { bsonType: ['objectId', 'null'] },
      type: { enum: ['platform', 'facility', 'booking', 'revenue', 'tournament', 'user_activity'], description: 'UI: Operations/Finance/Growth/Entries/Fixtures/Shift/Attendance' },
      period: {
        bsonType: 'object',
        properties: {
          from: { bsonType: ['date', 'null'] },
          to: { bsonType: ['date', 'null'] },
          label: { bsonType: 'string' }
        }
      },
      format: { enum: ['pdf', 'csv', 'xlsx'] },
      status: { enum: ['queued', 'processing', 'ready', 'failed'], description: 'UI Ready pill' },
      fileUrl: { bsonType: 'string' },
      createdAt: { bsonType: 'date' }
    }
  },

  drive_connections: {
    required: ['userId', 'refreshTokenEncrypted', 'connectedAt'],
    properties: {
      userId: { bsonType: 'objectId' },
      refreshTokenEncrypted: { bsonType: 'string' },
      connectedAt: { bsonType: 'date' },
      folderUrl: { bsonType: 'string' }
    }
  },
  // Edit locks (concurrency control): one row per record being edited. A lock is live only while expiresAt > now;
  // the TTL index deletes stale rows, so a lock left by a closed tab frees itself. Business records are never written.
  locks: {
    required: ['key', 'owner', 'expiresAt'],
    properties: {
      key: { bsonType: 'string', description: 'Locked record as <collection>:<id>, e.g. courts:665f...' },
      owner: { bsonType: 'string', description: 'Id of the user holding the lock' },
      expiresAt: { bsonType: 'date', description: 'TTL expiry; an expired lock is taken over, never waited on' }
    }
  }
};

const indexes = [
  { collection: 'integration_settings', keys: { key: 1 }, options: { unique: true } },
  { collection: 'users', keys: { email: 1 }, options: { unique: true } },
  { collection: 'users', keys: { googleId: 1 }, options: { unique: true, sparse: true } },
  { collection: 'users', keys: { managedBy: 1, status: 1 }, options: {} },
  { collection: 'users', keys: { 'staff.status': 1 }, options: {} },
  { collection: 'users', keys: { 'profile.verificationStatus': 1, 'profile.verificationSubmittedAt': 1 }, options: {} },
  { collection: 'users', keys: { 'profile.teamKey': 1 }, options: {} },
  { collection: 'tournament_registrations', keys: { teamKey: 1 }, options: {} },
  { collection: 'users', keys: { 'profile.tournamentPlayerId': 1 }, options: { unique: true, sparse: true } },
  {
    collection: 'users', keys: { 'profile.identityKey': 1 },
    options: { unique: true, partialFilterExpression: { 'profile.verificationStatus': 'verified', 'profile.identityKey': { $exists: true } } },
  },
  { collection: 'verification_change_requests', keys: { userId: 1, status: 1, createdAt: -1 }, options: {} },
  { collection: 'verification_change_requests', keys: { status: 1, createdAt: 1 }, options: {} },
  { collection: 'guest_documents', keys: { entryId: 1, guestIndex: 1, kind: 1 }, options: { unique: true } },
  { collection: 'guest_documents', keys: { tournamentId: 1 }, options: {} },
  { collection: 'account_recovery_requests', keys: { newEmail: 1, createdAt: -1 }, options: {} },
  { collection: 'account_recovery_requests', keys: { status: 1, createdAt: 1 }, options: {} },
  { collection: 'account_recovery_requests', keys: { requesterId: 1, createdAt: -1 }, options: {} },
  { collection: 'player_documents', keys: { userId: 1, kind: 1 }, options: { unique: true } },
  { collection: 'admin_audit', keys: { createdAt: -1 }, options: {} },
  { collection: 'admin_audit', keys: { actorId: 1, createdAt: -1 }, options: {} },
  { collection: 'admin_audit', keys: { targetType: 1, createdAt: -1 }, options: {} },
  { collection: 'email_verifications', keys: { email: 1 }, options: { unique: true } },
  { collection: 'email_verifications', keys: { expiresAt: 1 }, options: { expireAfterSeconds: 0 } },
  { collection: 'password_resets', keys: { tokenHash: 1 }, options: { unique: true } },
  { collection: 'password_resets', keys: { expiresAt: 1 }, options: { expireAfterSeconds: 0 } },
  { collection: 'notifications', keys: { userId: 1, createdAt: -1 }, options: {} },
  { collection: 'notifications', keys: { userId: 1, readAt: 1 }, options: {} },
  { collection: 'notifications', keys: { userId: 1, dedupeKey: 1 }, options: { unique: true, partialFilterExpression: { dedupeKey: { $exists: true } } } },
  { collection: 'courts', keys: { status: 1 }, options: {} },
  { collection: 'courts', keys: { name: 1 }, options: { unique: true } },
  { collection: 'bookings', keys: { courtId: 1, startAt: 1, endAt: 1 }, options: {} },
  { collection: 'bookings', keys: { playerId: 1, startAt: -1 }, options: {} },
  { collection: 'bookings', keys: { startAt: 1, status: 1 }, options: {} },
  { collection: 'payments', keys: { userId: 1, createdAt: -1 }, options: {} },
  { collection: 'payments', keys: { bookingId: 1 }, options: {} },
  { collection: 'payments', keys: { registrationId: 1 }, options: {} },
  { collection: 'payments', keys: { providerReference: 1 }, options: { unique: true, partialFilterExpression: { providerReference: { $exists: true }, status: { $in: ['pending', 'paid', 'refunded', 'partially_refunded'] } } } },
  { collection: 'refunds', keys: { type: 1, status: 1, createdAt: -1 }, options: {} },
  { collection: 'refunds', keys: { bookingId: 1, status: 1 }, options: { partialFilterExpression: { type: 'booking' } } },
  { collection: 'refunds', keys: { registrationId: 1 }, options: { unique: true, partialFilterExpression: { type: 'tournament' } } },
  { collection: 'refunds', keys: { paymentId: 1, status: 1 }, options: {} },
  { collection: 'refunds', keys: { requestedBy: 1, createdAt: -1 }, options: {} },
  { collection: 'tournaments', keys: { status: 1, endsAt: -1 }, options: {} },
  { collection: 'tournaments', keys: { seriesId: 1, editionNumber: 1 }, options: {} },
  { collection: 'tournaments', keys: { organizerId: 1, status: 1 }, options: {} },
  { collection: 'tournaments', keys: { status: 1, startsAt: 1 }, options: {} },
  { collection: 'tournament_courts', keys: { tournamentId: 1, status: 1 }, options: {} },
  {
    collection: 'tournament_courts', keys: { tournamentId: 1, courtListingId: 1 },
    options: { unique: true, partialFilterExpression: { courtListingId: { $type: 'objectId' } } },
  },
  { collection: 'court_blocks', keys: { matchId: 1 }, options: { unique: true, sparse: true } },
  { collection: 'court_blocks', keys: { courtId: 1, status: 1, startAt: 1, endAt: 1 }, options: {} },
  { collection: 'umpire_assignments', keys: { tournamentCourtId: 1, day: 1 }, options: { partialFilterExpression: { tournamentCourtId: { $exists: true }, day: { $exists: true } } } },
  { collection: 'umpire_assignments', keys: { playerId: 1, day: 1, status: 1 }, options: {} },
  { collection: 'umpire_assignments', keys: { status: 1, codeExpiresAt: 1 }, options: {} },
  { collection: 'score_events', keys: { matchId: 1, sequence: 1 }, options: { unique: true } },
  { collection: 'score_events', keys: { matchId: 1, createdAt: 1 }, options: {} },
  { collection: 'tournament_categories', keys: { tournamentId: 1 }, options: {} },
  { collection: 'tournament_categories', keys: { tournamentId: 1, type: 1, gender: 1 }, options: {} },
  { collection: 'tournament_registrations', keys: { tournamentId: 1, status: 1 }, options: {} },
  { collection: 'tournament_registrations', keys: { entryCode: 1 }, options: { unique: true, sparse: true } },
  { collection: 'tournament_registrations', keys: { status: 1, paymentDeadline: 1 }, options: {} },
  { collection: 'payments', keys: { registrationId: 1, status: 1 }, options: {} },
  { collection: 'tournament_registrations', keys: { tournamentId: 1, playerIds: 1 }, options: {} },
  { collection: 'tournament_registrations', keys: { categoryId: 1, status: 1 }, options: {} },
  { collection: 'tournament_registrations', keys: { submittedBy: 1, createdAt: -1 }, options: {} },
  { collection: 'tournament_registrations', keys: { partnerId: 1, partnerStatus: 1 }, options: {} },
  { collection: 'tournament_registrations', keys: { registrantId: 1, inviteStatus: 1 }, options: {} },
  { collection: 'organizer_requests', keys: { status: 1, createdAt: -1 }, options: {} },
  { collection: 'organizer_requests', keys: { playerId: 1 }, options: {} },
  { collection: 'organizer_invites', keys: { code: 1 }, options: { unique: true } },
  { collection: 'organizer_invites', keys: { tournamentId: 1, status: 1 }, options: {} },
  { collection: 'tournament_organizers', keys: { tournamentId: 1, userId: 1 }, options: { unique: true } },
  { collection: 'tournament_organizers', keys: { userId: 1 }, options: {} },
  { collection: 'matches', keys: { tournamentId: 1, round: 1, matchNumber: 1 }, options: {} },
  {
    collection: 'matches',
    keys: { categoryId: 1, stage: 1, groupKey: 1, roundNo: 1, position: 1 },
    options: {
      unique: true,
      partialFilterExpression: { categoryId: { $exists: true } },
    },
  },
  { collection: 'matches', keys: { categoryId: 1, stage: 1, roundNo: 1, position: 1 }, options: {} },
  { collection: 'matches', keys: { tournamentId: 1, scheduledAt: 1 }, options: {} },
  { collection: 'matches', keys: { courtId: 1, scheduledAt: 1 }, options: {} },
  { collection: 'matches', keys: { status: 1, scheduledAt: 1 }, options: {} },
  { collection: 'matches', keys: { tournamentId: 1, youreNextNotifiedAt: 1, scheduledAt: 1 }, options: {} },
  { collection: 'matches', keys: { activeUmpireAssignmentId: 1, status: 1 }, options: {} },
  { collection: 'court_reviews', keys: { courtId: 1, createdAt: -1 }, options: {} },
  { collection: 'court_reviews', keys: { rating: -1 }, options: {} },
  { collection: 'court_reviews', keys: { playerId: 1, bookingId: 1 }, options: { unique: true } },
  { collection: 'issue_reports', keys: { status: 1, priority: -1 }, options: {} },
  { collection: 'reports', keys: { requestedBy: 1, createdAt: -1 }, options: {} },
  { collection: 'drive_connections', keys: { userId: 1 }, options: { unique: true } },
  { collection: 'locks', keys: { key: 1 }, options: { unique: true } },
  { collection: 'locks', keys: { expiresAt: 1 }, options: { expireAfterSeconds: 0 } },
];

if (typeof module !== 'undefined') module.exports = { collections, indexes };

// Preserve the original paste-ready mongosh workflow.
if (typeof db !== 'undefined' && typeof db.getSiblingDB === 'function') {
  db = db.getSiblingDB('shuddle_arena');
  for (const [name, definition] of Object.entries(collections)) {
    const options = {
      validator: { $jsonSchema: { bsonType: 'object', ...definition } },
      validationLevel: 'strict',
      validationAction: 'error',
    };
    if (db.getCollectionNames().includes(name)) db.runCommand({ collMod: name, ...options });
    else db.createCollection(name, options);
  }
  for (const { collection, keys, options } of indexes) {
    db.getCollection(collection).createIndex(keys, options);
  }
  print('Shuddle Arena MongoDB schema and indexes are ready.');
}
