// Broadcasts are limited to public, non-sensitive events (service availability, new tournaments, court rates, a
// user's own booking). Admin actions such as role changes, audit, credentials or review internals never broadcast.

const ENDING_SOON_MS = 10 * 60000;

/** Send one in-app notification to every active user matching `userFilter`. */
export async function notifyUsers(models, userFilter, { type, title, message, actionUrl, related = {} }, { session } = {}) {
  // shortcut: one row per user, move to a shared broadcast collection if the user count grows large.
  const users = await models.users.find({ ...userFilter, status: 'active' }).select('_id').session(session ?? null).lean();
  if (!users.length) return 0;
  const createdAt = new Date();
  await models.notifications.insertMany(users.map(user => ({
    userId: user._id, type, channel: 'in_app', title, message, related, actionUrl, createdAt,
  })), { session });
  return users.length;
}

/** Create a one-time "ending soon" notice for each of the player's bookings ending within 10 minutes. */
export async function syncEndingSoon(models, userId, now = new Date()) {
  const bookings = await models.bookings.find({
    playerId: userId, status: { $in: ['confirmed', 'checked_in'] },
    endAt: { $gt: now, $lte: new Date(now.getTime() + ENDING_SOON_MS) },
  }).select('_id endAt').lean();
  for (const booking of bookings) {
    const minutes = Math.max(1, Math.ceil((booking.endAt - now) / 60000));
    try {
      await models.notifications.create({
        userId, type: 'booking', channel: 'in_app', title: 'Court time ending soon',
        message: `Your court booking ends in ${minutes} minute${minutes === 1 ? '' : 's'}.`,
        related: { bookingId: booking._id }, actionUrl: '/player/bookings',
        dedupeKey: `booking-ending:${booking._id}`, createdAt: now,
      });
    } catch (error) {
      // Another poll already created it: the unique (userId, dedupeKey) index keeps it to one.
      if (error?.code !== 11000) throw error;
    }
  }
}
