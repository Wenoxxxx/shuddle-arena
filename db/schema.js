// Shuddle Arena — finalized MongoDB schema (normalized from frontend).
// Paste-ready for mongosh (local) and MongoDB Atlas Shell / Data Explorer.
// Usage local:  mongosh "mongodb://localhost:27017" db/schema.js
// Usage Atlas:  mongosh "<atlas-uri>/shuddle_arena" db/schema.js
//        or paste this whole file into Atlas > Database > ... > Shell.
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

const collections = {
  users: {
    required: ['email', 'passwordHash', 'roles', 'profile', 'status', 'createdAt', 'updatedAt'],
    properties: {
      email: { bsonType: 'string', description: 'Unique login email' },
      passwordHash: { bsonType: 'string' },
      googleId: { bsonType: 'string' },
      passwordSetAt: { bsonType: 'date', description: 'Google account has a usable password after verified reset' },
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
          phone: { bsonType: 'string' },
          avatarUrl: { bsonType: 'string' }
        }
      },
      status: { enum: ['pending', 'active', 'suspended', 'deleted'] },
      emailVerifiedAt: { bsonType: ['date', 'null'] },
      lastLoginAt: { bsonType: ['date', 'null'] },
      requestRevision: { bsonType: 'int', description: 'Serializes concurrent organizer requests' },
      createdAt: { bsonType: 'date' },
      updatedAt: { bsonType: 'date' }
    }
  },

  admin_audit: {
    required: ['actorId', 'targetId', 'targetType', 'action', 'reason', 'before', 'after', 'createdAt'],
    properties: {
      actorId: { bsonType: 'objectId' },
      targetId: { bsonType: 'objectId' },
      targetType: { enum: ['user', 'facility', 'staff', 'refund', 'issue'] },
      action: { bsonType: 'string' },
      reason: { bsonType: 'string' },
      before: { bsonType: 'string' },
      after: { bsonType: 'string' },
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
      key: { enum: ['google_auth', 'leaflet', 'resend', 'recaptcha', 'calcom'] },
      enabled: { bsonType: 'bool' },
      googleClientId: { bsonType: 'string' },
      googleClientSecret: { bsonType: 'string' },
      calcomApiKey: { bsonType: 'string' },
      calcomEventTypeId: { bsonType: 'string' },
      resendApiKey: { bsonType: 'string' },
      resendFromEmail: { bsonType: 'string' },
      recaptchaSiteKey: { bsonType: 'string' },
      recaptchaSecretKey: { bsonType: 'string' },
      updatedAt: { bsonType: 'date' },
      updatedBy: { bsonType: 'objectId' }
    }
  },

  integration_audit: {
    required: ['key', 'previousEnabled', 'enabled', 'changedAt', 'changedBy', 'changedByName', 'changedByEmail'],
    properties: {
      key: { enum: ['google_auth', 'leaflet', 'resend', 'recaptcha', 'calcom'] },
      previousEnabled: { bsonType: 'bool' },
      enabled: { bsonType: 'bool' },
      changedAt: { bsonType: 'date' },
      changedBy: { bsonType: 'objectId' },
      changedByName: { bsonType: 'string' },
      changedByEmail: { bsonType: 'string' },
      action: { enum: ['enabled_changed', 'credentials_updated'] },
      changedFields: { bsonType: 'array', items: { bsonType: 'string' } }
    }
  },

  notifications: {
    required: ['userId', 'type', 'title', 'message', 'createdAt'],
    properties: {
      userId: { bsonType: 'objectId' },
      type: { enum: ['booking', 'match', 'schedule_change', 'payment', 'system'] },
      channel: { enum: ['in_app', 'email', 'push'] },
      title: { bsonType: 'string' },
      message: { bsonType: 'string' },
      related: {
        bsonType: 'object',
        properties: {
          bookingId: { bsonType: ['objectId', 'null'] },
          registrationId: { bsonType: ['objectId', 'null'] },
          tournamentId: { bsonType: ['objectId', 'null'] },
          matchId: { bsonType: ['objectId', 'null'] }
        }
      },
      actionUrl: { bsonType: 'string', description: 'Deep link, e.g. /player/tournaments' },
      readAt: { bsonType: ['date', 'null'] },
      createdAt: { bsonType: 'date' }
    }
  },

  facilities: {
    required: ['ownerId', 'name', 'location', 'status', 'createdAt', 'updatedAt'],
    properties: {
      ownerId: { bsonType: 'objectId', description: 'users._id with court_owner role' },
      invitationRevision: { bsonType: 'int', description: 'Serializes staff invitation creation per facility' },
      name: { bsonType: 'string', description: 'e.g. Northside Smash Arena' },
      description: { bsonType: 'string' },
      location: {
        bsonType: 'object',
        required: ['address', 'city'],
        properties: {
          address: { bsonType: 'string' },
          city: { bsonType: 'string', description: 'Quezon City / Makati / Pasig / Manila' },
          latitude: { bsonType: ['double', 'int', 'decimal', 'null'] },
          longitude: { bsonType: ['double', 'int', 'decimal', 'null'] }
        }
      },
      contactPhone: { bsonType: 'string', description: 'Maps placeholder +63 (2) 8555 0100 shape' },
      openingHours: { bsonType: 'string', description: 'e.g. Mon-Sun 7:00 AM - 10:00 PM' },
      coverImageUrl: { bsonType: 'string' },
      gcashQrCodeUrl: { bsonType: 'string', description: 'Static GCash QR image URL or app-served asset path' },
      amenities: { bsonType: 'array', items: { bsonType: 'string' }, description: 'Parking, Locker rooms, Pro shop...' },
      status: { enum: ['pending_review', 'corrections_requested', 'rejected', 'active', 'suspended', 'archived'], description: 'Verification review status and publication state' },
      createdAt: { bsonType: 'date' },
      updatedAt: { bsonType: 'date' }
    }
  },

  courts: {
    required: ['facilityId', 'name', 'courtNumber', 'status', 'createdAt', 'updatedAt'],
    properties: {
      facilityId: { bsonType: 'objectId' },
      name: { bsonType: 'string', description: 'Court 01 / Court A / VIP 01' },
      courtNumber: { bsonType: 'string', description: 'String: 01, A, VIP 01' },
      bookingRevision: { bsonType: 'int', description: 'Transaction serialization counter for slot reservations' },
      type: { enum: ['standard', 'tournament', 'vip'] },
      hourlyRate: { bsonType: ['double', 'int', 'decimal'], description: 'PHP per hour: 450 / 800 / 1200' },
      status: { enum: ['available', 'booked', 'maintenance', 'inactive'] },
      statusNote: { bsonType: 'string', description: 'Open for walk-ins / Booked until 6PM / Net replacement...' },
      openTime: { bsonType: 'string', description: 'Court opens at HH:mm, Asia/Manila; default 08:00' },
      closeTime: { bsonType: 'string', description: 'Court closes at HH:mm, Asia/Manila; default 22:00' },
      createdAt: { bsonType: 'date' },
      updatedAt: { bsonType: 'date' }
    }
  },

  facility_staff: {
    required: ['facilityId', 'status', 'createdAt'],
    properties: {
      facilityId: { bsonType: 'objectId' },
      userId: { bsonType: ['objectId', 'null'], description: 'Null while invite unaccepted; created by Court Owner, never self-registered' },
      inviteEmail: { bsonType: 'string', description: 'ramon@northside.test shape' },
      permissions: {
        bsonType: 'array',
        items: { enum: ['bookings', 'check_ins', 'reports', 'issues', 'refunds'] },
        description: 'UI pills: Bookings / Check-ins / Reports / Issues / Refunds'
      },
      status: { enum: ['invited', 'active', 'inactive'] },
      createdAt: { bsonType: 'date', description: 'UI Joined column' },
      updatedAt: { bsonType: ['date', 'null'] }
    }
  },

  staff_invitations: {
    required: ['facilityId', 'inviteeId', 'invitedBy', 'permissions', 'status', 'createdAt', 'updatedAt'],
    properties: {
      facilityId: { bsonType: 'objectId' },
      inviteeId: { bsonType: 'objectId' },
      invitedBy: { bsonType: 'objectId' },
      permissions: { bsonType: 'array', minItems: 1, items: { enum: ['bookings', 'check_ins', 'reports', 'issues', 'refunds'] } },
      status: { enum: ['pending', 'accepted', 'declined', 'revoked', 'expired'] },
      expiresAt: { bsonType: 'date' },
      respondedAt: { bsonType: ['date', 'null'] },
      revokedAt: { bsonType: ['date', 'null'] },
      createdAt: { bsonType: 'date' },
      updatedAt: { bsonType: 'date' }
    }
  },

  bookings: {
    required: ['courtId', 'facilityId', 'startAt', 'endAt', 'status', 'paymentStatus', 'createdAt', 'updatedAt'],
    properties: {
      courtId: { bsonType: 'objectId' },
      facilityId: { bsonType: 'objectId', description: 'Denormalized for facility queries; must match court.facilityId' },
      playerId: { bsonType: 'objectId', description: 'Absent for walk-ins, which use guestName instead' },
      guestName: { bsonType: 'string' },
      startAt: { bsonType: 'date' },
      endAt: { bsonType: 'date' },
      durationMinutes: { bsonType: ['int', 'null'], description: 'Derived from endAt-startAt; stored for queue display (1 hour / 2 hours)' },
      amount: { bsonType: ['double', 'int', 'decimal', 'null'], description: 'PHP snapshot of court.hourlyRate x duration' },
      status: { enum: ['pending', 'confirmed', 'checked_in', 'completed', 'cancelled', 'no_show'], description: 'Checked in / No-show used by staff Check-ins queue' },
      paymentStatus: { enum: ['unpaid', 'pending', 'paid', 'refunded', 'partially_refunded'] },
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
    required: ['userId', 'type', 'amount', 'currency', 'method', 'status', 'createdAt'],
    properties: {
      userId: { bsonType: 'objectId', description: 'Payer' },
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
      paidAt: { bsonType: ['date', 'null'] }
    }
  },

  refund_requests: {
    required: ['bookingId', 'requestedBy', 'amount', 'reason', 'status', 'createdAt'],
    properties: {
      bookingId: { bsonType: 'objectId' },
      paymentId: { bsonType: ['objectId', 'null'] },
      requestedBy: { bsonType: 'objectId' },
      reviewedBy: { bsonType: ['objectId', 'null'] },
      amount: { bsonType: ['double', 'int', 'decimal'], description: 'PHP' },
      reason: { bsonType: 'string', description: 'Schedule conflict / maintenance conflict / duplicate booking...' },
      adminNote: { bsonType: 'string' },
      status: { enum: ['pending', 'approved', 'rejected', 'processed'], description: 'Player sees Requested/Refunded; staff sees full enum' },
      createdAt: { bsonType: 'date' },
      resolvedAt: { bsonType: ['date', 'null'] }
    }
  },

  tournaments: {
    required: ['organizerId', 'name', 'format', 'registration', 'status', 'createdAt', 'updatedAt'],
    properties: {
      organizerId: { bsonType: 'objectId', description: 'users._id with tournament_organizer role' },
      facilityId: { bsonType: ['objectId', 'null'], description: 'Host venue, nullable for multi-venue' },
      name: { bsonType: 'string', description: 'Metro Open 2026...' },
      description: { bsonType: 'string' },
      format: { enum: ['singles', 'doubles', 'team'] },
      category: { bsonType: 'string', description: 'Open / Intermediate / U-18 / Corporate' },
      bracketType: { bsonType: 'string', description: 'single_elimination default per Brackets page' },
      registrationRevision: { bsonType: 'int', description: 'Transaction serialization counter for entries' },
      rules: { bsonType: 'string' },
      prizePool: { bsonType: 'string' },
      bannerUrl: { bsonType: 'string' },
      registration: {
        bsonType: 'object',
        required: ['opensAt', 'closesAt', 'fee'],
        properties: {
          opensAt: { bsonType: 'date' },
          closesAt: { bsonType: 'date', description: 'Closes Sep 10 shape' },
          fee: { bsonType: ['double', 'int', 'decimal'], description: 'PHP entry fee: 500 / 750 / 1200 / 5000' },
          capacity: { bsonType: ['int', 'null'], description: '32 / 24 / 8; entries count derived' }
        }
      },
      status: { enum: ['draft', 'published', 'registration_open', 'in_progress', 'completed', 'cancelled'] },
      startsAt: { bsonType: ['date', 'null'] },
      endsAt: { bsonType: ['date', 'null'] },
      createdAt: { bsonType: 'date' },
      updatedAt: { bsonType: 'date' }
    }
  },

  tournament_registrations: {
    required: ['tournamentId', 'playerIds', 'registeredBy', 'status', 'paymentStatus', 'createdAt'],
    properties: {
      tournamentId: { bsonType: 'objectId' },
      playerIds: {
        bsonType: 'array',
        minItems: 1,
        items: { bsonType: 'objectId' },
        description: '1=singles, 2=doubles (with R. Diaz), N=team of 4'
      },
      registeredBy: { bsonType: 'objectId' },
      amount: { bsonType: ['double', 'int', 'decimal'], description: 'PHP entry-fee snapshot at registration' },
      currency: { bsonType: 'string', description: 'Currency snapshot, currently PHP' },
      teamName: { bsonType: 'string', description: 'Smash Duo / Junior Stars / solo player display name' },
      seed: { bsonType: ['int', 'null'], description: '1,2,3... null until organizer seeds' },
      status: { enum: ['pending', 'confirmed', 'waitlisted', 'withdrawn'] },
      paymentStatus: { enum: ['unpaid', 'pending', 'paid', 'refunded'] },
      createdAt: { bsonType: 'date' },
      updatedAt: { bsonType: ['date', 'null'] }
    }
  },

  organizer_requests: {
    required: ['playerId', 'status', 'createdAt'],
    properties: {
      playerId: { bsonType: 'objectId', description: 'Player requesting Main Organizer status from Staff' },
      message: { bsonType: 'string', description: 'Why the player wants to run a tournament' },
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
    required: ['tournamentId', 'round', 'matchNumber', 'scheduledAt', 'status', 'createdAt'],
    properties: {
      tournamentId: { bsonType: 'objectId' },
      round: { bsonType: 'string', description: 'Quarterfinal 1 / Semifinal 1 / Final; Brackets groups by this' },
      matchNumber: { bsonType: 'string', description: 'QF1, QF2, SF1, SF2, F for bracket order' },
      courtId: { bsonType: ['objectId', 'null'] },
      registrationIds: { bsonType: 'array', items: { bsonType: 'objectId' }, description: 'Usually 2 entries; TBD = empty until draw' },
      scheduledAt: { bsonType: 'date', description: 'Matches page Time column' },
      status: { enum: ['scheduled', 'live', 'completed', 'walkover', 'cancelled'] },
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
      liveUpdatedAt: { bsonType: ['date', 'null'], description: 'LiveScores freshness' },
      createdAt: { bsonType: 'date' },
      updatedAt: { bsonType: ['date', 'null'] }
    }
  },

  court_reviews: {
    required: ['courtId', 'facilityId', 'playerId', 'bookingId', 'rating', 'createdAt'],
    properties: {
      courtId: { bsonType: 'objectId' },
      facilityId: { bsonType: 'objectId', description: 'Denormalized for facility rating rollups' },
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

  player_rankings: {
    required: ['playerId', 'category', 'rating', 'rank', 'updatedAt'],
    properties: {
      playerId: { bsonType: 'objectId' },
      category: { bsonType: 'string', description: 'Open Singles / Intermediate Doubles...' },
      season: { bsonType: 'string', description: 'e.g. 2026 season' },
      rating: { bsonType: 'int', description: '1840 / 1620 shape' },
      rank: { bsonType: 'int' },
      matchesPlayed: { bsonType: 'int' },
      wins: { bsonType: 'int', description: 'Record 12W part' },
      losses: { bsonType: 'int', description: 'Record 3L part' },
      updatedAt: { bsonType: 'date' }
    }
  },

  issue_reports: {
    required: ['facilityId', 'reportedBy', 'title', 'description', 'priority', 'status', 'createdAt'],
    properties: {
      facilityId: { bsonType: 'objectId' },
      courtId: { bsonType: ['objectId', 'null'] },
      reportedBy: { bsonType: 'objectId' },
      assignedTo: { bsonType: ['objectId', 'null'] },
      title: { bsonType: 'string' },
      description: { bsonType: 'string' },
      priority: { enum: ['low', 'medium', 'high', 'critical'] },
      status: { enum: ['open', 'in_progress', 'resolved', 'closed'] },
      createdAt: { bsonType: 'date' },
      resolvedAt: { bsonType: ['date', 'null'] }
    }
  },

  reports: {
    required: ['requestedBy', 'type', 'status', 'createdAt'],
    properties: {
      requestedBy: { bsonType: 'objectId' },
      facilityId: { bsonType: ['objectId', 'null'] },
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
      connectedAt: { bsonType: 'date' }
    }
  }
};

const indexes = [
  { collection: 'integration_settings', keys: { key: 1 }, options: { unique: true } },
  { collection: 'integration_audit', keys: { changedAt: -1, _id: -1 }, options: {} },
  { collection: 'users', keys: { email: 1 }, options: { unique: true } },
  { collection: 'users', keys: { googleId: 1 }, options: { unique: true, sparse: true } },
  { collection: 'admin_audit', keys: { createdAt: -1 }, options: {} },
  { collection: 'password_resets', keys: { tokenHash: 1 }, options: { unique: true } },
  { collection: 'password_resets', keys: { expiresAt: 1 }, options: { expireAfterSeconds: 0 } },
  { collection: 'notifications', keys: { userId: 1, createdAt: -1 }, options: {} },
  { collection: 'notifications', keys: { userId: 1, readAt: 1 }, options: {} },
  { collection: 'facilities', keys: { ownerId: 1, status: 1 }, options: {} },
  { collection: 'facilities', keys: { 'location.city': 1, status: 1 }, options: {} },
  { collection: 'courts', keys: { facilityId: 1, status: 1 }, options: {} },
  { collection: 'courts', keys: { facilityId: 1, name: 1 }, options: { unique: true } },
  { collection: 'facility_staff', keys: { facilityId: 1, userId: 1 }, options: { unique: true, sparse: true } },
  { collection: 'facility_staff', keys: { inviteEmail: 1 }, options: {} },
  { collection: 'staff_invitations', keys: { facilityId: 1, inviteeId: 1, status: 1 }, options: {} },
  { collection: 'staff_invitations', keys: { inviteeId: 1, createdAt: -1 }, options: {} },
  { collection: 'bookings', keys: { courtId: 1, startAt: 1, endAt: 1 }, options: {} },
  { collection: 'bookings', keys: { playerId: 1, startAt: -1 }, options: {} },
  { collection: 'bookings', keys: { facilityId: 1, startAt: 1, status: 1 }, options: {} },
  { collection: 'payments', keys: { userId: 1, createdAt: -1 }, options: {} },
  { collection: 'payments', keys: { bookingId: 1 }, options: {} },
  { collection: 'payments', keys: { registrationId: 1 }, options: {} },
  { collection: 'payments', keys: { providerReference: 1 }, options: { unique: true, sparse: true } },
  { collection: 'refund_requests', keys: { bookingId: 1, status: 1 }, options: {} },
  { collection: 'refund_requests', keys: { requestedBy: 1, createdAt: -1 }, options: {} },
  { collection: 'tournaments', keys: { organizerId: 1, status: 1 }, options: {} },
  { collection: 'tournaments', keys: { status: 1, startsAt: 1 }, options: {} },
  { collection: 'tournament_registrations', keys: { tournamentId: 1, status: 1 }, options: {} },
  { collection: 'tournament_registrations', keys: { tournamentId: 1, playerIds: 1 }, options: {} },
  { collection: 'organizer_requests', keys: { status: 1, createdAt: -1 }, options: {} },
  { collection: 'organizer_requests', keys: { playerId: 1 }, options: {} },
  { collection: 'organizer_invites', keys: { code: 1 }, options: { unique: true } },
  { collection: 'organizer_invites', keys: { tournamentId: 1, status: 1 }, options: {} },
  { collection: 'tournament_organizers', keys: { tournamentId: 1, userId: 1 }, options: { unique: true } },
  { collection: 'tournament_organizers', keys: { userId: 1 }, options: {} },
  { collection: 'matches', keys: { tournamentId: 1, round: 1, matchNumber: 1 }, options: {} },
  { collection: 'matches', keys: { tournamentId: 1, scheduledAt: 1 }, options: {} },
  { collection: 'matches', keys: { courtId: 1, scheduledAt: 1 }, options: {} },
  { collection: 'matches', keys: { status: 1, scheduledAt: 1 }, options: {} },
  { collection: 'court_reviews', keys: { courtId: 1, createdAt: -1 }, options: {} },
  { collection: 'court_reviews', keys: { facilityId: 1, rating: -1 }, options: {} },
  { collection: 'court_reviews', keys: { playerId: 1, bookingId: 1 }, options: { unique: true } },
  { collection: 'player_rankings', keys: { category: 1, rank: 1 }, options: {} },
  { collection: 'player_rankings', keys: { playerId: 1, category: 1 }, options: { unique: true } },
  { collection: 'issue_reports', keys: { facilityId: 1, status: 1, priority: -1 }, options: {} },
  { collection: 'reports', keys: { requestedBy: 1, createdAt: -1 }, options: {} },
  { collection: 'drive_connections', keys: { userId: 1 }, options: { unique: true } },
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
