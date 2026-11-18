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

// Edit lock (concurrency control): a record is locked only while locking === 1 AND lockExpiresAt > now,
// so a lock left by a closed tab frees itself. Lock writes skip timestamps; a lock is not an edit.
const stageFormat = {
  bsonType: 'object',
  properties: {
    pointsPerGame: { bsonType: 'int' }, winBy: { bsonType: 'int' }, cap: { bsonType: 'int' },
    gamesPerMatch: { bsonType: 'int', enum: [1, 3] }, slotMinutes: { bsonType: 'int' }
  }
};
const editLockFields = {
  locking: { bsonType: 'int', enum: [0, 1], description: '1 = being edited, 0 = open for editing' },
  lockedBy: { bsonType: ['objectId', 'null'], description: 'User holding the edit lock' },
  lockedAt: { bsonType: ['date', 'null'] },
  lockExpiresAt: { bsonType: ['date', 'null'], description: 'Lock frees itself after this time' }
};

const collections = {
  users: {
    required: ['email', 'roles', 'profile', 'status', 'createdAt', 'updatedAt'],
    properties: {
      ...editLockFields,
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
      lastLoginAt: { bsonType: ['date', 'null'] },
      requestRevision: { bsonType: 'int', description: 'Serializes concurrent organizer requests' },
      createdAt: { bsonType: 'date' },
      updatedAt: { bsonType: 'date' }
    }
  },

  player_documents: {
    required: ['userId', 'kind', 'fileId', 'contentType', 'size', 'uploadedAt', 'createdAt', 'updatedAt'],
    properties: {
      userId: { bsonType: 'objectId', description: 'Owner account; only the owner may view the file' },
      kind: { enum: ['valid_id', 'guardian_id', 'birth_certificate', 'school_id'] },
      fileId: { bsonType: 'objectId', description: 'GridFS file id; never exposed as a public URL' },
      contentType: { bsonType: 'string' },
      size: { bsonType: 'int' },
      originalName: { bsonType: 'string' },
      uploadedAt: { bsonType: 'date' },
      createdAt: { bsonType: 'date' },
      updatedAt: { bsonType: 'date' }
    }
  },

  admin_audit: {
    required: ['targetId', 'targetType', 'action', 'reason', 'createdAt'],
    properties: {
      actorId: { bsonType: ['objectId', 'null'], description: 'Null for system actions such as automatic payment expiry' },
      targetId: { bsonType: 'objectId' },
      targetType: { enum: ['user', 'staff', 'refund', 'issue', 'booking', 'payment', 'tournament', 'tournament_category', 'registration', 'court', 'integration', 'match', 'tournament_court', 'court_block', 'umpire_assignment'] },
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

  integration_audit: {
    required: ['key', 'previousEnabled', 'enabled', 'changedAt', 'changedBy', 'changedByName', 'changedByEmail'],
    properties: {
      key: { enum: ['google_auth', 'leaflet', 'resend', 'recaptcha', 'drive', 'pdf_reports', 'calendar'] },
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
      readAt: { bsonType: ['date', 'null'] },
      createdAt: { bsonType: 'date' }
    }
  },

  courts: {
    required: ['name', 'courtNumber', 'status', 'createdAt', 'updatedAt'],
    properties: {
      ...editLockFields,
      name: { bsonType: 'string', description: 'Court 01 / Court A / VIP 01' },
      courtNumber: { bsonType: 'string', description: 'String: 01, A, VIP 01' },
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

  facility_staff: {
    required: ['status', 'createdAt'],
    properties: {
      ...editLockFields,
      userId: { bsonType: ['objectId', 'null'], description: 'Null while invite unaccepted; created by Court Owner, never self-registered' },
      inviteEmail: { bsonType: 'string', description: 'ramon@northside.test shape' },
      status: { enum: ['invited', 'active', 'inactive'] },
      createdAt: { bsonType: 'date', description: 'UI Joined column' },
      updatedAt: { bsonType: ['date', 'null'] }
    }
  },

  staff_invitations: {
    required: ['inviteeId', 'invitedBy', 'status', 'createdAt', 'updatedAt'],
    properties: {
      inviteeId: { bsonType: 'objectId' },
      invitedBy: { bsonType: 'objectId' },
      status: { enum: ['pending', 'accepted', 'declined', 'revoked', 'expired'] },
      expiresAt: { bsonType: 'date' },
      respondedAt: { bsonType: ['date', 'null'] },
      revokedAt: { bsonType: ['date', 'null'] },
      createdAt: { bsonType: 'date' },
      updatedAt: { bsonType: 'date' }
    }
  },

  bookings: {
    required: ['courtId', 'startAt', 'endAt', 'status', 'paymentStatus', 'createdAt', 'updatedAt'],
    properties: {
      ...editLockFields,
      courtId: { bsonType: 'objectId' },
      playerId: { bsonType: 'objectId', description: 'Absent for walk-ins, which use guestName instead' },
      guestName: { bsonType: 'string' },
      color: { bsonType: ['string', 'null'], description: 'Staff-picked player color tag', enum: ['yellow', 'green', 'blue', 'purple', 'pink', 'orange', 'teal', null] },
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
      ...editLockFields,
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

  refund_requests: {
    required: ['bookingId', 'requestedBy', 'amount', 'reason', 'status', 'createdAt'],
    properties: {
      ...editLockFields,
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
    required: ['organizerId', 'name', 'status', 'createdAt', 'updatedAt'],
    properties: {
      ...editLockFields,
      organizerId: { bsonType: 'objectId', description: 'users._id with tournament_organizer role' },
      name: { bsonType: 'string' },
      venue: { bsonType: 'string' },
      description: { bsonType: 'string' },
      rules: { bsonType: 'string' },
      posterUrl: { bsonType: 'string', description: 'URL to poster image' },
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
              startEarlyMinutes: { bsonType: 'int' }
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
      ...editLockFields,
      tournamentId: { bsonType: 'objectId' },
      type: { enum: ['singles', 'doubles'] },
      gender: { enum: ['mens', 'womens', 'mixed'] },
      ageGroup: { bsonType: 'string', description: 'Optional, e.g. 35+, U-18' },
      levelLabel: { bsonType: 'string', description: 'Free text, e.g. Beginner, Intermediate' },
      legacyRoundFormats: { bsonType: 'array', items: { bsonType: 'object', properties: { ...stageFormat.properties, round: { bsonType:'string' } } } },
      stageFormats: { bsonType: 'object', properties: { bracket: stageFormat, knockout: stageFormat } },
      entryFee: { bsonType: ['double', 'int', 'decimal'], description: 'PHP per entry (per pair for doubles)' },
      slotLimit: { bsonType: 'int', description: 'Max entries in this category' },
      format: { enum: ['group_then_knockout', 'round_robin', 'single_elimination'] },
      numGroups: { bsonType: ['int', 'null'] },
      groupSize: { bsonType: ['int', 'null'] },
      qualifyPerGroup: { bsonType: 'int', description: '1 or 2 entries advance from each group' },
      knockoutStartAt: { enum: ['round_of_16', 'quarterfinals', 'semis', 'final'] },
      drawStatus: { bsonType: ['string', 'null'], enum: ['draft', 'locked', null] },
      drawRevision: { bsonType: 'int' },
      drawGeneratedAt: { bsonType: ['date', 'null'] },
      drawLockedAt: { bsonType: ['date', 'null'] },
      drawLockedBy: { bsonType: ['objectId', 'null'] },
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
      ...editLockFields,
      tournamentId: { bsonType: 'objectId' },
      categoryId: { bsonType: 'objectId', description: 'Required for entries submitted through the player entry form' },
      playerIds: {
        bsonType: 'array',
        minItems: 1,
        items: { bsonType: 'objectId' },
        description: '1=singles, 2=doubles (with partner); each player may hold only one live entry per category'
      },
      registeredBy: { bsonType: 'objectId' },
      submittedBy: { bsonType: 'objectId', description: 'Player who submitted this entry form' },
      partnerId: { bsonType: 'objectId', description: 'Doubles partner account; absent for singles' },
      partnerStatus: { enum: ['pending', 'accepted', 'declined', 'expired', 'cancelled'] },
      partnerInvitedAt: { bsonType: ['date', 'null'] },
      partnerRespondedAt: { bsonType: ['date', 'null'] },
      partnerExpiresAt: { bsonType: ['date', 'null'] },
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
      seed: { bsonType: ['int', 'null'], description: '1,2,3... null until organizer seeds' },
      status: { enum: [
        'pending', 'confirmed', 'waitlisted', 'withdrawn',
        'submitted', 'pending_partner', 'under_review', 'cancelled', 'rejected',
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
      paymentStatus: { enum: ['unpaid', 'pending', 'paid', 'refunded'] },
      refundStatus: { enum: ['refund_pending', 'refunded', 'refund_denied', null], description: 'Set when a paid entry is withdrawn or cancelled; see tournament_refunds' },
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

  tournament_refunds: {
    required: ['tournamentId', 'registrationId', 'amount', 'currency', 'source', 'status', 'createdAt', 'updatedAt'],
    properties: {
      ...editLockFields,
      tournamentId: { bsonType: 'objectId' },
      categoryId: { bsonType: ['objectId', 'null'] },
      registrationId: { bsonType: 'objectId', description: 'One refund record per entry' },
      paymentId: { bsonType: ['objectId', 'null'] },
      playerIds: { bsonType: 'array', items: { bsonType: 'objectId' } },
      entryCode: { bsonType: 'string' },
      amount: { bsonType: ['double', 'int', 'decimal'], description: 'Entry fee snapshot (PHP) eligible for refund under the policy' },
      currency: { bsonType: 'string' },
      source: { enum: ['withdrawal', 'withdrawal_request', 'late_entry', 'tournament_cancelled', 'organizer_cancelled'] },
      reasonText: { bsonType: 'string' },
      requestedBy: { bsonType: ['objectId', 'null'] },
      status: { enum: ['pending', 'refunded', 'denied'] },
      refundedAmount: { bsonType: ['double', 'int', 'decimal', 'null'] },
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
    required: ['tournamentId', 'tournamentCourtId', 'day', 'playerId', 'invitedBy', 'status', 'codeHash', 'codeSalt', 'codeExpiresAt', 'wrongAttempts', 'createdAt', 'updatedAt'],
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
      action: { enum: ['start', 'resume', 'coin_toss', 'point', 'undo', 'interval', 'change_ends', 'next_game', 'default_timer', 'withdrawn', 'retired', 'walkover', 'double_default', 'disqualified', 'completed', 'correction'] },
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
      ...editLockFields,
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
    required: ['tournamentId', 'round', 'matchNumber', 'status', 'createdAt'],
    properties: {
      ...editLockFields,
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
      sourceRankB: { bsonType: 'int' },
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
        }
      },
      activeUmpireAssignmentId: { bsonType: ['objectId', 'null'] },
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
      ...editLockFields,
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
  },

  drive_connections: {
    required: ['userId', 'refreshTokenEncrypted', 'connectedAt'],
    properties: {
      userId: { bsonType: 'objectId' },
      refreshTokenEncrypted: { bsonType: 'string' },
      connectedAt: { bsonType: 'date' },
      folderUrl: { bsonType: 'string' }
    }
  }
};

const indexes = [
  { collection: 'integration_settings', keys: { key: 1 }, options: { unique: true } },
  { collection: 'integration_audit', keys: { changedAt: -1, _id: -1 }, options: {} },
  { collection: 'users', keys: { email: 1 }, options: { unique: true } },
  { collection: 'users', keys: { googleId: 1 }, options: { unique: true, sparse: true } },
  { collection: 'users', keys: { managedBy: 1, status: 1 }, options: {} },
  { collection: 'player_documents', keys: { userId: 1, kind: 1 }, options: { unique: true } },
  { collection: 'admin_audit', keys: { createdAt: -1 }, options: {} },
  { collection: 'admin_audit', keys: { actorId: 1, createdAt: -1 }, options: {} },
  { collection: 'password_resets', keys: { tokenHash: 1 }, options: { unique: true } },
  { collection: 'password_resets', keys: { expiresAt: 1 }, options: { expireAfterSeconds: 0 } },
  { collection: 'notifications', keys: { userId: 1, createdAt: -1 }, options: {} },
  { collection: 'notifications', keys: { userId: 1, readAt: 1 }, options: {} },
  { collection: 'courts', keys: { status: 1 }, options: {} },
  { collection: 'courts', keys: { name: 1 }, options: { unique: true } },
  { collection: 'facility_staff', keys: { userId: 1 }, options: { unique: true, sparse: true } },
  { collection: 'facility_staff', keys: { inviteEmail: 1 }, options: {} },
  { collection: 'staff_invitations', keys: { inviteeId: 1, status: 1 }, options: {} },
  { collection: 'staff_invitations', keys: { inviteeId: 1, createdAt: -1 }, options: {} },
  { collection: 'bookings', keys: { courtId: 1, startAt: 1, endAt: 1 }, options: {} },
  { collection: 'bookings', keys: { playerId: 1, startAt: -1 }, options: {} },
  { collection: 'bookings', keys: { startAt: 1, status: 1 }, options: {} },
  { collection: 'payments', keys: { userId: 1, createdAt: -1 }, options: {} },
  { collection: 'payments', keys: { bookingId: 1 }, options: {} },
  { collection: 'payments', keys: { registrationId: 1 }, options: {} },
  { collection: 'payments', keys: { providerReference: 1 }, options: { unique: true, sparse: true } },
  { collection: 'refund_requests', keys: { bookingId: 1, status: 1 }, options: {} },
  { collection: 'refund_requests', keys: { requestedBy: 1, createdAt: -1 }, options: {} },
  { collection: 'tournament_refunds', keys: { registrationId: 1 }, options: { unique: true } },
  { collection: 'tournaments', keys: { status: 1, endsAt: -1 }, options: {} },
  { collection: 'tournaments', keys: { seriesId: 1, editionNumber: 1 }, options: {} },
  { collection: 'tournament_refunds', keys: { tournamentId: 1, status: 1, createdAt: -1 }, options: {} },
  { collection: 'tournaments', keys: { organizerId: 1, status: 1 }, options: {} },
  { collection: 'tournaments', keys: { status: 1, startsAt: 1 }, options: {} },
  { collection: 'tournament_courts', keys: { tournamentId: 1, status: 1 }, options: {} },
  {
    collection: 'tournament_courts', keys: { tournamentId: 1, courtListingId: 1 },
    options: { unique: true, partialFilterExpression: { courtListingId: { $type: 'objectId' } } },
  },
  { collection: 'court_blocks', keys: { matchId: 1 }, options: { unique: true, sparse: true } },
  { collection: 'court_blocks', keys: { courtId: 1, status: 1, startAt: 1, endAt: 1 }, options: {} },
  { collection: 'umpire_assignments', keys: { tournamentCourtId: 1, day: 1 }, options: { unique: true } },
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
  { collection: 'player_rankings', keys: { category: 1, rank: 1 }, options: {} },
  { collection: 'player_rankings', keys: { playerId: 1, category: 1 }, options: { unique: true } },
  { collection: 'issue_reports', keys: { status: 1, priority: -1 }, options: {} },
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
