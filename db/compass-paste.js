// Shuddle Arena — Compass shell paste file.
// HOW TO USE:
// 1. Open MongoDB Compass and connect.
// 2. Click the bottom >_MONGOSH panel.
// 3. Select ALL of this file, copy, paste into that panel, press Enter.
// 4. Wait for: Shuddle Arena MongoDB schema and indexes are ready.
// If paste truncates, paste in two parts: split at the
// "Object.entries(collections)" line, run part 1 first, then part 2.
// This file mirrors db/schema.js. Keep both in sync.
//
// Scope: full court + tournament system per context/court-tournament-system-spec (1).md.
// - Currency is PHP peso (court rates, tournament fees).
// - Derived via aggregation, never stored: entries count, records (W-L), ratings,
//   slots-open, courts-count, bookings count, lastVisit.
// - Brackets page sorts matches by (round, matchNumber); no brackets collection.
// - LiveScores = matches with status live. Schedule grids = bookings + matches view.
// - Organizer access is an upgrade on a player account: staff-approved Main via
//   organizer_requests, or Co- via organizer_invites 6-digit code (tournament_organizers).

db = db.getSiblingDB('shuddle_arena');

const collections = {
  users: {
    required: ['email', 'passwordHash', 'roles', 'profile', 'status', 'createdAt', 'updatedAt'],
    properties: {
      email: { bsonType: 'string', description: 'Unique login email' },
      passwordHash: { bsonType: 'string' },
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
      createdAt: { bsonType: 'date' },
      updatedAt: { bsonType: 'date' }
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
          matchId: { bsonType: ['objectId', 'null'] },
          umpireAssignmentId: { bsonType: ['objectId', 'null'] }
        }
      },
      actionUrl: { bsonType: 'string', description: 'Deep link, e.g. /player/tournaments' },
      readAt: { bsonType: ['date', 'null'] },
      createdAt: { bsonType: 'date' }
    }
  },

  courts: {
    required: ['name', 'courtNumber', 'status', 'createdAt', 'updatedAt'],
    properties: {
      name: { bsonType: 'string', description: 'Court 01 / Court A / VIP 01' },
      courtNumber: { bsonType: 'string', description: 'String: 01, A, VIP 01' },
      type: { enum: ['standard', 'tournament', 'vip'] },
      description: { bsonType: 'string', description: 'Court details shown to staff and players' },
      hourlyRate: { bsonType: ['double', 'int', 'decimal'], description: 'PHP per hour: 450 / 800 / 1200' },
      bookingRevision: { bsonType: 'int', description: 'Serializes booking reservations against tournament blocks' },
      status: { enum: ['available', 'booked', 'maintenance', 'inactive'] },
      statusNote: { bsonType: 'string', description: 'Open for walk-ins / Booked until 6PM / Net replacement...' },
      createdAt: { bsonType: 'date' },
      updatedAt: { bsonType: 'date' }
    }
  },

  facility_staff: {
    required: ['status', 'createdAt'],
    properties: {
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

  bookings: {
    required: ['courtId', 'playerId', 'startAt', 'endAt', 'status', 'paymentStatus', 'createdAt', 'updatedAt'],
    properties: {
      courtId: { bsonType: 'objectId' },
      playerId: { bsonType: 'objectId' },
      startAt: { bsonType: 'date' },
      endAt: { bsonType: 'date' },
      durationMinutes: { bsonType: ['int', 'null'], description: 'Derived from endAt-startAt; stored for queue display (1 hour / 2 hours)' },
      amount: { bsonType: ['double', 'int', 'decimal', 'null'], description: 'PHP snapshot of court.hourlyRate x duration' },
      status: { enum: ['pending', 'confirmed', 'checked_in', 'completed', 'cancelled', 'no_show'], description: 'Checked in / No-show used by staff Check-ins queue' },
      paymentStatus: { enum: ['unpaid', 'pending', 'paid', 'refunded', 'partially_refunded'] },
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
      name: { bsonType: 'string', description: 'Metro Open 2026...' },
      description: { bsonType: 'string' },
      format: { enum: ['singles', 'doubles', 'team'] },
      category: { bsonType: 'string', description: 'Open / Intermediate / U-18 / Corporate' },
      bracketType: { bsonType: 'string', description: 'single_elimination default per Brackets page' },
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
      scoringSettings: {
        bsonType: 'object',
        properties: {
          pointsPerGame: { bsonType: 'int' },
          winBy: { bsonType: 'int' },
          cap: { bsonType: 'int' },
          gamesPerMatch: { bsonType: 'int', enum: [1, 3] },
          roundOverrides: {
            bsonType: 'array',
            items: { bsonType: 'object', properties: {
              round: { bsonType: 'string' },
              pointsPerGame: { bsonType: 'int' },
              winBy: { bsonType: 'int' },
              cap: { bsonType: 'int' },
              gamesPerMatch: { bsonType: 'int', enum: [1, 3] }
            } }
          },
          matchDurationMinutes: { bsonType: 'object', properties: {
            oneGame: { bsonType: 'int' }, bestOfThree: { bsonType: 'int' }
          } },
          gaps: { bsonType: 'object', properties: {
            coinTossBriefing: { bsonType: 'int' }, warmUp: { bsonType: 'int' },
            interval: { bsonType: 'int' }, changeOfEnds: { bsonType: 'int' }
          } },
          minimumRestMinutes: { bsonType: 'int' },
          youreNextMinutes: { bsonType: 'int' },
          umpireSettings: { bsonType: 'object', properties: {
            wrongAttemptLimit: { bsonType: 'int' }, cooldownMinutes: { bsonType: 'int' },
            startEarlyMinutes: { bsonType: 'int' }
          } },
          walkoverPointCredit: { bsonType: ['object', 'null'], properties: {
            winnerPoints: { bsonType: 'int' }, loserPoints: { bsonType: 'int' }
          } }
        }
      },
      scheduleRevision: { bsonType: 'int' },
      schedulePublishedAt: { bsonType: ['date', 'null'] },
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
      teamName: { bsonType: 'string', description: 'Smash Duo / Junior Stars / solo player display name' },
      organizerHiddenAt: { bsonType: ['date', 'null'], description: 'Organizer-list archive marker; entry and history are retained' },
      seed: { bsonType: ['int', 'null'], description: '1,2,3... null until organizer seeds' },
      status: { enum: ['pending', 'confirmed', 'waitlisted', 'withdrawn'] },
      paymentStatus: { enum: ['unpaid', 'paid', 'refunded'] },
      createdAt: { bsonType: 'date' },
      updatedAt: { bsonType: ['date', 'null'] }
    }
  },

  tournament_refunds: {
    required: ['tournamentId', 'registrationId', 'amount', 'currency', 'source', 'status', 'createdAt', 'updatedAt'],
    properties: {
      tournamentId: { bsonType: 'objectId' },
      categoryId: { bsonType: ['objectId', 'null'] },
      registrationId: { bsonType: 'objectId', description: 'One refund record per entry' },
      paymentId: { bsonType: ['objectId', 'null'] },
      playerIds: { bsonType: 'array', items: { bsonType: 'objectId' } },
      entryCode: { bsonType: 'string' },
      amount: { bsonType: ['double', 'int', 'decimal'] },
      currency: { bsonType: 'string' },
      source: { enum: ['withdrawal', 'withdrawal_request', 'late_entry', 'tournament_cancelled'] },
      reasonText: { bsonType: 'string' },
      requestedBy: { bsonType: ['objectId', 'null'] },
      status: { enum: ['pending', 'refunded', 'denied'] },
      refundedAmount: { bsonType: ['double', 'int', 'decimal', 'null'] },
      reference: { bsonType: 'string' },
      note: { bsonType: 'string' },
      decidedBy: { bsonType: ['objectId', 'null'] },
      decidedAt: { bsonType: ['date', 'null'] },
      proofFileId: { bsonType: ['objectId', 'null'] },
      proofContentType: { bsonType: 'string' },
      proofSize: { bsonType: 'int' },
      proofOriginalName: { bsonType: 'string' },
      createdAt: { bsonType: 'date' },
      updatedAt: { bsonType: 'date' }
    }
  },

  tournament_courts: {
    required: ['tournamentId', 'name', 'status', 'windows', 'createdAt', 'updatedAt'],
    properties: {
      tournamentId: { bsonType: 'objectId' },
      name: { bsonType: 'string' },
      courtListingId: { bsonType: ['objectId', 'null'] },
      status: { enum: ['active', 'cancelled'] },
      windows: {
        bsonType: 'array', minItems: 1,
        items: { bsonType: 'object', required: ['startAt', 'endAt'], properties: {
          startAt: { bsonType: 'date' }, endAt: { bsonType: 'date' }
        } }
      },
      createdAt: { bsonType: 'date' },
      updatedAt: { bsonType: 'date' }
    }
  },

  court_blocks: {
    required: ['tournamentId', 'matchId', 'courtId', 'startAt', 'endAt', 'status', 'createdAt', 'updatedAt'],
    properties: {
      tournamentId: { bsonType: 'objectId' }, matchId: { bsonType: 'objectId' },
      courtId: { bsonType: 'objectId' }, startAt: { bsonType: 'date' },
      endAt: { bsonType: 'date' }, status: { enum: ['active', 'released'] },
      publishedAt: { bsonType: ['date', 'null'] }, releasedAt: { bsonType: ['date', 'null'] },
      releaseReason: { bsonType: 'string' }, createdAt: { bsonType: 'date' },
      updatedAt: { bsonType: 'date' }
    }
  },

  umpire_assignments: {
    required: ['tournamentId', 'tournamentCourtId', 'day', 'playerId', 'invitedBy', 'status', 'codeHash', 'codeSalt', 'codeExpiresAt', 'wrongAttempts', 'createdAt', 'updatedAt'],
    properties: {
      tournamentId: { bsonType: 'objectId' }, tournamentCourtId: { bsonType: 'objectId' },
      courtListingId: { bsonType: ['objectId', 'null'] }, day: { bsonType: 'string' },
      playerId: { bsonType: 'objectId' }, invitedBy: { bsonType: 'objectId' },
      status: { enum: ['invited', 'accepted', 'active', 'declined', 'revoked', 'expired'] },
      codeHash: { bsonType: 'string' }, codeSalt: { bsonType: 'string' },
      codeExpiresAt: { bsonType: 'date' }, wrongAttempts: { bsonType: 'int' },
      lockedUntil: { bsonType: ['date', 'null'] }, unlockedAt: { bsonType: ['date', 'null'] },
      acceptedAt: { bsonType: ['date', 'null'] },
      eligibilityConfirmedBy: { bsonType: ['objectId', 'null'] },
      eligibilityConfirmedAt: { bsonType: ['date', 'null'] },
      codeGeneration: { bsonType: 'int' }, codeDeliveredAt: { bsonType: ['date', 'null'] },
      scoreRevision: { bsonType: 'int' },
      createdAt: { bsonType: 'date' }, updatedAt: { bsonType: 'date' }
    }
  },

  score_events: {
    required: ['matchId', 'sequence', 'actorId', 'action', 'before', 'after', 'createdAt'],
    properties: {
      matchId: { bsonType: 'objectId' }, sequence: { bsonType: 'int' },
      actorId: { bsonType: 'objectId' }, umpireAssignmentId: { bsonType: ['objectId', 'null'] },
      action: { enum: ['start', 'resume', 'coin_toss', 'point', 'undo', 'interval', 'change_ends', 'next_game', 'default_timer', 'retired', 'walkover', 'double_default', 'disqualified', 'completed', 'correction'] },
      side: { enum: ['A', 'B', null] }, reversesSequence: { bsonType: ['int', 'null'] },
      before: { bsonType: 'string' }, after: { bsonType: 'string' }, createdAt: { bsonType: 'date' }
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
      scheduledEndAt: { bsonType: ['date', 'null'] },
      scheduleLocked: { bsonType: 'bool' },
      scheduleHistory: {
        bsonType: 'array',
        items: { bsonType: 'object', properties: {
          courtId: { bsonType: ['objectId', 'null'] },
          scheduledAt: { bsonType: ['date', 'null'] },
          scheduledEndAt: { bsonType: ['date', 'null'] },
          changedAt: { bsonType: 'date' }, changedBy: { bsonType: 'objectId' }
        } }
      },
      youreNextNotifiedAt: { bsonType: ['date', 'null'] },
      scoreSequence: { bsonType: 'int' },
      scoreState: {
        bsonType: 'object',
        properties: {
          currentGame: { bsonType: 'int' },
          games: { bsonType: 'array', items: { bsonType: 'object', required: ['a', 'b'], properties: {
            a: { bsonType: 'int' }, b: { bsonType: 'int' }
          } } },
          gamesWonA: { bsonType: 'int' }, gamesWonB: { bsonType: 'int' },
          serverSide: { enum: ['A', 'B', null] }, serverPlayerId: { bsonType: ['objectId', 'null'] },
          receiverPlayerId: { bsonType: ['objectId', 'null'] },
          courtSides: { bsonType: 'object', properties: {
            A: { bsonType: 'object', properties: { left: { bsonType: ['objectId', 'null'] }, right: { bsonType: ['objectId', 'null'] } } },
            B: { bsonType: 'object', properties: { left: { bsonType: ['objectId', 'null'] }, right: { bsonType: ['objectId', 'null'] } } }
          } },
          ends: { bsonType: 'object', properties: { A: { enum: ['near', 'far'] }, B: { enum: ['near', 'far'] } } },
          prompt: { enum: ['interval', 'change_ends', 'next_game', 'match_complete', null] },
          matchWinnerSide: { enum: ['A', 'B', null] },
          lastGameWinnerSide: { enum: ['A', 'B', null] },
          intervalCalled: { bsonType: 'bool' }, changeEndsCalled: { bsonType: 'bool' }
        }
      },
      activeUmpireAssignmentId: { bsonType: ['objectId', 'null'] },
      outcomeType: { enum: ['NORMAL', 'WALKOVER', 'RETIRED', 'DISQUALIFIED', 'DOUBLE_DEFAULT', null] },
      loserRegistrationId: { bsonType: ['objectId', 'null'] },
      resultStats: { bsonType: 'object', properties: {
        sideA: { bsonType: 'object', properties: {
          gamesFor: { bsonType: 'int' }, gamesAgainst: { bsonType: 'int' },
          pointsFor: { bsonType: ['int', 'null'] }, pointsAgainst: { bsonType: ['int', 'null'] }
        } },
        sideB: { bsonType: 'object', properties: {
          gamesFor: { bsonType: 'int' }, gamesAgainst: { bsonType: 'int' },
          pointsFor: { bsonType: ['int', 'null'] }, pointsAgainst: { bsonType: ['int', 'null'] }
        } }
      } },
      corrected: { bsonType: 'bool' },
      defaultDueAt: { bsonType: ['date', 'null'] },
      defaultAbsentSide: { enum: ['A', 'B', 'both', null] },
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
    required: ['reportedBy', 'title', 'description', 'priority', 'status', 'createdAt'],
    properties: {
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
  }
};

function ensureCollection(name, definition) {
  const validator = {
    $jsonSchema: {
      bsonType: 'object',
      required: definition.required,
      properties: definition.properties
    }
  };

  if (!db.getCollectionNames().includes(name)) {
    db.createCollection(name, {
      validator,
      validationLevel: 'moderate',
      validationAction: 'error'
    });
  } else {
    db.runCommand({
      collMod: name,
      validator,
      validationLevel: 'moderate',
      validationAction: 'error'
    });
  }
}

Object.entries(collections).forEach(([name, definition]) => ensureCollection(name, definition));

// Auth lookups.
db.users.createIndex({ email: 1 }, { unique: true });
db.password_resets.createIndex({ tokenHash: 1 }, { unique: true });
db.password_resets.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
db.notifications.createIndex({ userId: 1, createdAt: -1 });
db.notifications.createIndex({ userId: 1, readAt: 1 });

// Availability and booking lookups.
db.courts.createIndex({ status: 1 });
db.courts.createIndex({ name: 1 }, { unique: true });
db.facility_staff.createIndex({ userId: 1 }, { unique: true, sparse: true });
db.facility_staff.createIndex({ inviteEmail: 1 });
db.bookings.createIndex({ courtId: 1, startAt: 1, endAt: 1 });
db.bookings.createIndex({ playerId: 1, startAt: -1 });
db.bookings.createIndex({ startAt: 1, status: 1 });
db.payments.createIndex({ userId: 1, createdAt: -1 });
db.payments.createIndex({ bookingId: 1 });
db.payments.createIndex({ registrationId: 1 });
db.payments.createIndex({ providerReference: 1 }, { unique: true, sparse: true });
db.refund_requests.createIndex({ bookingId: 1, status: 1 });
db.refund_requests.createIndex({ requestedBy: 1, createdAt: -1 });
db.tournament_refunds.createIndex({ registrationId: 1 }, { unique: true });
db.tournament_refunds.createIndex({ tournamentId: 1, status: 1, createdAt: -1 });

// Tournament, match, ranking, feedback, and reporting lookups.
db.tournaments.createIndex({ organizerId: 1, status: 1 });
db.tournaments.createIndex({ status: 1, startsAt: 1 });
db.tournament_courts.createIndex({ tournamentId: 1, status: 1 });
db.tournament_courts.createIndex(
  { tournamentId: 1, courtListingId: 1 },
  { unique: true, partialFilterExpression: { courtListingId: { $type: 'objectId' } } }
);
db.court_blocks.createIndex({ matchId: 1 }, { unique: true });
db.court_blocks.createIndex({ courtId: 1, status: 1, startAt: 1, endAt: 1 });
db.umpire_assignments.createIndex({ tournamentCourtId: 1, day: 1 }, { unique: true });
db.umpire_assignments.createIndex({ playerId: 1, day: 1, status: 1 });
db.umpire_assignments.createIndex({ status: 1, codeExpiresAt: 1 });
db.score_events.createIndex({ matchId: 1, sequence: 1 }, { unique: true });
db.score_events.createIndex({ matchId: 1, createdAt: 1 });
db.tournament_registrations.createIndex({ tournamentId: 1, status: 1 });
db.tournament_registrations.createIndex({ tournamentId: 1, playerIds: 1 });
db.organizer_requests.createIndex({ status: 1, createdAt: -1 });
db.organizer_requests.createIndex({ playerId: 1 });
db.organizer_invites.createIndex({ code: 1 }, { unique: true });
db.organizer_invites.createIndex({ tournamentId: 1, status: 1 });
db.tournament_organizers.createIndex({ tournamentId: 1, userId: 1 }, { unique: true });
db.tournament_organizers.createIndex({ userId: 1 });
db.matches.createIndex({ tournamentId: 1, round: 1, matchNumber: 1 });
db.matches.createIndex({ tournamentId: 1, scheduledAt: 1 });
db.matches.createIndex({ courtId: 1, scheduledAt: 1 });
db.matches.createIndex({ status: 1, scheduledAt: 1 });
db.matches.createIndex({ tournamentId: 1, youreNextNotifiedAt: 1, scheduledAt: 1 });
db.matches.createIndex({ activeUmpireAssignmentId: 1, status: 1 });
db.court_reviews.createIndex({ courtId: 1, createdAt: -1 });
db.court_reviews.createIndex({ rating: -1 });
db.court_reviews.createIndex({ playerId: 1, bookingId: 1 }, { unique: true });
db.player_rankings.createIndex({ category: 1, rank: 1 });
db.player_rankings.createIndex({ playerId: 1, category: 1 }, { unique: true });
db.issue_reports.createIndex({ status: 1, priority: -1 });
db.reports.createIndex({ requestedBy: 1, createdAt: -1 });

print('Shuddle Arena MongoDB schema and indexes are ready.');
