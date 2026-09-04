use('shuddle_arena');

const collections = {
  users: {
    required: ['email', 'passwordHash', 'roles', 'profile', 'status', 'createdAt', 'updatedAt'],
    properties: {
      email: { bsonType: 'string', description: 'Unique login email' },
      passwordHash: { bsonType: 'string' },
      roles: { bsonType: 'array', items: { enum: ['player', 'staff', 'court_owner', 'tournament_organizer', 'superadmin'] } },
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
    required: ['userId', 'type', 'title', 'message', 'readAt', 'createdAt'],
    properties: {
      userId: { bsonType: 'objectId' },
      type: { enum: ['booking', 'match', 'schedule_change', 'payment', 'system'] },
      title: { bsonType: 'string' },
      message: { bsonType: 'string' },
      channel: { enum: ['in_app', 'email', 'push'] },
      readAt: { bsonType: ['date', 'null'] },
      createdAt: { bsonType: 'date' }
    }
  },

  facilities: {
    required: ['ownerId', 'name', 'location', 'status', 'createdAt', 'updatedAt'],
    properties: {
      ownerId: { bsonType: 'objectId' },
      name: { bsonType: 'string' },
      description: { bsonType: 'string' },
      location: {
        bsonType: 'object',
        required: ['address', 'city'],
        properties: {
          address: { bsonType: 'string' },
          city: { bsonType: 'string' },
          latitude: { bsonType: ['double', 'int', 'decimal'] },
          longitude: { bsonType: ['double', 'int', 'decimal'] }
        }
      },
      amenities: { bsonType: 'array', items: { bsonType: 'string' } },
      status: { enum: ['pending_review', 'active', 'suspended', 'archived'] },
      createdAt: { bsonType: 'date' },
      updatedAt: { bsonType: 'date' }
    }
  },

  courts: {
    required: ['facilityId', 'name', 'status', 'createdAt', 'updatedAt'],
    properties: {
      facilityId: { bsonType: 'objectId' },
      name: { bsonType: 'string' },
      courtNumber: { bsonType: ['int', 'string'] },
      type: { enum: ['standard', 'tournament', 'vip'] },
      hourlyRate: { bsonType: ['double', 'int', 'decimal'] },
      status: { enum: ['available', 'booked', 'maintenance', 'inactive'] },
      statusNote: { bsonType: 'string' },
      createdAt: { bsonType: 'date' },
      updatedAt: { bsonType: 'date' }
    }
  },

  facility_staff: {
    required: ['facilityId', 'userId', 'status', 'createdAt'],
    properties: {
      facilityId: { bsonType: 'objectId' },
      userId: { bsonType: 'objectId' },
      permissions: { bsonType: 'array', items: { enum: ['bookings', 'check_ins', 'reports', 'issues', 'refunds'] } },
      status: { enum: ['invited', 'active', 'inactive'] },
      createdAt: { bsonType: 'date' }
    }
  },

  bookings: {
    required: ['courtId', 'facilityId', 'playerId', 'startAt', 'endAt', 'status', 'paymentStatus', 'createdAt', 'updatedAt'],
    properties: {
      courtId: { bsonType: 'objectId' },
      facilityId: { bsonType: 'objectId' },
      playerId: { bsonType: 'objectId' },
      startAt: { bsonType: 'date' },
      endAt: { bsonType: 'date' },
      amount: { bsonType: ['double', 'int', 'decimal'] },
      status: { enum: ['pending', 'confirmed', 'checked_in', 'completed', 'cancelled', 'no_show'] },
      paymentStatus: { enum: ['unpaid', 'pending', 'paid', 'refunded', 'partially_refunded'] },
      cancellationReason: { bsonType: 'string' },
      checkedInAt: { bsonType: ['date', 'null'] },
      checkedOutAt: { bsonType: ['date', 'null'] },
      createdAt: { bsonType: 'date' },
      updatedAt: { bsonType: 'date' }
    }
  },

  payments: {
    required: ['userId', 'amount', 'currency', 'status', 'provider', 'createdAt'],
    properties: {
      userId: { bsonType: 'objectId' },
      bookingId: { bsonType: ['objectId', 'null'] },
      tournamentId: { bsonType: ['objectId', 'null'] },
      amount: { bsonType: ['double', 'int', 'decimal'] },
      currency: { bsonType: 'string' },
      provider: { bsonType: 'string' },
      providerReference: { bsonType: 'string' },
      status: { enum: ['pending', 'paid', 'failed', 'refunded', 'partially_refunded'] },
      createdAt: { bsonType: 'date' },
      paidAt: { bsonType: ['date', 'null'] }
    }
  },

  refund_requests: {
    required: ['bookingId', 'requestedBy', 'amount', 'reason', 'status', 'createdAt'],
    properties: {
      bookingId: { bsonType: 'objectId' },
      requestedBy: { bsonType: 'objectId' },
      reviewedBy: { bsonType: ['objectId', 'null'] },
      amount: { bsonType: ['double', 'int', 'decimal'] },
      reason: { bsonType: 'string' },
      status: { enum: ['pending', 'approved', 'rejected', 'processed'] },
      createdAt: { bsonType: 'date' },
      resolvedAt: { bsonType: ['date', 'null'] }
    }
  },

  tournaments: {
    required: ['organizerId', 'name', 'format', 'registration', 'status', 'createdAt', 'updatedAt'],
    properties: {
      organizerId: { bsonType: 'objectId' },
      facilityId: { bsonType: ['objectId', 'null'] },
      name: { bsonType: 'string' },
      description: { bsonType: 'string' },
      format: { enum: ['singles', 'doubles', 'team'] },
      category: { bsonType: 'string' },
      registration: {
        bsonType: 'object',
        required: ['opensAt', 'closesAt', 'fee'],
        properties: {
          opensAt: { bsonType: 'date' },
          closesAt: { bsonType: 'date' },
          fee: { bsonType: ['double', 'int', 'decimal'] },
          capacity: { bsonType: 'int' }
        }
      },
      status: { enum: ['draft', 'published', 'registration_open', 'in_progress', 'completed', 'cancelled'] },
      startsAt: { bsonType: 'date' },
      endsAt: { bsonType: 'date' },
      createdAt: { bsonType: 'date' },
      updatedAt: { bsonType: 'date' }
    }
  },

  tournament_registrations: {
    required: ['tournamentId', 'playerIds', 'status', 'paymentStatus', 'createdAt'],
    properties: {
      tournamentId: { bsonType: 'objectId' },
      playerIds: { bsonType: 'array', items: { bsonType: 'objectId' } },
      teamName: { bsonType: 'string' },
      seed: { bsonType: ['int', 'null'] },
      status: { enum: ['pending', 'confirmed', 'waitlisted', 'withdrawn'] },
      paymentStatus: { enum: ['unpaid', 'paid', 'refunded'] },
      createdAt: { bsonType: 'date' }
    }
  },

  matches: {
    required: ['tournamentId', 'round', 'scheduledAt', 'status', 'createdAt'],
    properties: {
      tournamentId: { bsonType: 'objectId' },
      courtId: { bsonType: ['objectId', 'null'] },
      registrationIds: { bsonType: 'array', items: { bsonType: 'objectId' } },
      round: { bsonType: 'string' },
      scheduledAt: { bsonType: 'date' },
      status: { enum: ['scheduled', 'live', 'completed', 'walkover', 'cancelled'] },
      score: { bsonType: 'object' },
      winnerRegistrationId: { bsonType: ['objectId', 'null'] },
      createdAt: { bsonType: 'date' },
      updatedAt: { bsonType: 'date' }
    }
  },

  court_reviews: {
    required: ['courtId', 'playerId', 'rating', 'createdAt'],
    properties: {
      courtId: { bsonType: 'objectId' },
      playerId: { bsonType: 'objectId' },
      bookingId: { bsonType: 'objectId' },
      rating: { bsonType: 'int', minimum: 1, maximum: 5 },
      comment: { bsonType: 'string' },
      createdAt: { bsonType: 'date' },
      updatedAt: { bsonType: ['date', 'null'] }
    }
  },

  player_rankings: {
    required: ['playerId', 'category', 'rating', 'rank', 'updatedAt'],
    properties: {
      playerId: { bsonType: 'objectId' },
      category: { bsonType: 'string' },
      rating: { bsonType: ['double', 'int', 'decimal'] },
      rank: { bsonType: 'int' },
      matchesPlayed: { bsonType: 'int' },
      wins: { bsonType: 'int' },
      losses: { bsonType: 'int' },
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
      type: { enum: ['platform', 'facility', 'booking', 'revenue', 'tournament', 'user_activity'] },
      period: { bsonType: 'object' },
      status: { enum: ['queued', 'processing', 'ready', 'failed'] },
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

// Authentication and ownership lookups.
db.users.createIndex({ email: 1 }, { unique: true });
db.password_resets.createIndex({ tokenHash: 1 }, { unique: true });
db.password_resets.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
db.notifications.createIndex({ userId: 1, createdAt: -1 });

// Facility, staff, availability, and booking lookups.
db.facilities.createIndex({ ownerId: 1, status: 1 });
db.facilities.createIndex({ 'location.city': 1, status: 1 });
db.courts.createIndex({ facilityId: 1, status: 1 });
db.facility_staff.createIndex({ facilityId: 1, userId: 1 }, { unique: true });
db.bookings.createIndex({ courtId: 1, startAt: 1, endAt: 1 });
db.bookings.createIndex({ playerId: 1, startAt: -1 });
db.bookings.createIndex({ facilityId: 1, startAt: 1, status: 1 });
db.payments.createIndex({ userId: 1, createdAt: -1 });
db.payments.createIndex({ providerReference: 1 }, { unique: true, sparse: true });
db.refund_requests.createIndex({ bookingId: 1, status: 1 });

// Tournament, match, ranking, feedback, and reporting lookups.
db.tournaments.createIndex({ organizerId: 1, status: 1 });
db.tournaments.createIndex({ status: 1, startsAt: 1 });
db.tournament_registrations.createIndex({ tournamentId: 1, playerIds: 1 });
db.matches.createIndex({ tournamentId: 1, scheduledAt: 1 });
db.matches.createIndex({ courtId: 1, scheduledAt: 1 });
db.court_reviews.createIndex({ courtId: 1, createdAt: -1 });
db.court_reviews.createIndex({ playerId: 1, bookingId: 1 }, { unique: true });
db.player_rankings.createIndex({ category: 1, rank: 1 });
db.player_rankings.createIndex({ playerId: 1, category: 1 }, { unique: true });
db.issue_reports.createIndex({ facilityId: 1, status: 1, priority: -1 });
db.reports.createIndex({ requestedBy: 1, createdAt: -1 });

print('Shuddle Arena MongoDB schema and indexes are ready.');
