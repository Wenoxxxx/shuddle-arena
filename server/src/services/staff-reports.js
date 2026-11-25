// Reports for arena staff. They stay below court owner and superadmin scope: no emails, phones,
// documents or tournament money, no draft tournaments, and court collections for the last 31 days only.

import { playerName } from '../../../shared/player-name.mjs';
import { fail } from '../utils/http.js';
import { manilaDayKey } from './manila-time.js';
import { RECEIVED } from './payments.js';
import { toCsv } from './reports.js';
import { organizerSportOf } from './sports.js';

const DAY_MS = 86400000;
const REVENUE_DAYS = 31;
const ENDED_ENTRIES = ['withdrawn', 'cancelled', 'rejected', 'expired', 'disqualified'];
// shortcut: reports stop at 1000 rows and say so, page them if the arena outgrows that.
const MAX_ROWS = 1000;

const dayText = value => value ? manilaDayKey(value) : '';
const addDays = (day, count) => new Date(Date.parse(`${day}T00:00:00Z`) + count * DAY_MS).toISOString().slice(0, 10);
const weekStart = day => addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7));
const sum = (rows, index) => rows.reduce((total, row) => total + row[index], 0);
const text = label => ({ label });
const number = label => ({ label, align: 'right' });

function dateFilter({ from, to }) {
  if (!from && !to) return null;
  return {
    ...(from && { $gte: new Date(`${from}T00:00:00+08:00`) }),
    ...(to && { $lt: new Date(`${addDays(to, 1)}T00:00:00+08:00`) }),
  };
}

const table = (columns, rows, summary, total = rows.length) => ({ columns, rows, summary, total, truncated: total > rows.length });

export function createStaffReportsService(models) {
  async function tournaments(query) {
    const dates = dateFilter(query);
    const filter = { status: query.status ?? { $ne: 'draft' }, ...(dates && { startsAt: dates }) };
    const [records, total] = await Promise.all([
      models.tournaments.find(filter).select('name sport status venue startsAt endsAt').sort({ startsAt: -1, _id: -1 }).limit(MAX_ROWS).lean(),
      models.tournaments.countDocuments(filter),
    ]);
    const counts = await models.tournament_registrations.aggregate([
      { $match: { tournamentId: { $in: records.map(record => record._id) }, status: { $nin: ENDED_ENTRIES } } },
      { $group: { _id: '$tournamentId', entries: { $sum: 1 }, active: { $sum: { $cond: [{ $eq: ['$status', 'active'] }, 1, 0] } } } },
    ]);
    const byId = new Map(counts.map(count => [String(count._id), count]));
    const rows = records.map(record => {
      const count = byId.get(String(record._id));
      return [record.name, record.sport ?? 'badminton', record.status, record.venue ?? '', dayText(record.startsAt), dayText(record.endsAt), count?.entries ?? 0, count?.active ?? 0];
    });
    return table(
      [text('Tournament'), text('Sport'), text('Status'), text('Venue'), text('Starts'), text('Ends'), number('Entries'), number('Active entries')],
      rows,
      [{ label: 'Tournaments', value: total }, { label: 'Entries', value: sum(rows, 6) }, { label: 'Active entries', value: sum(rows, 7) }],
      total,
    );
  }

  async function organizers(query) {
    const dates = dateFilter(query);
    const filter = { roles: 'tournament_organizer', status: query.status ?? { $ne: 'deleted' }, ...(dates && { createdAt: dates }) };
    const [users, total] = await Promise.all([
      models.users.find(filter).select('profile.firstName profile.lastName profile.suffix organizerSport status createdAt').sort({ createdAt: -1, _id: -1 }).limit(MAX_ROWS).lean(),
      models.users.countDocuments(filter),
    ]);
    const links = await models.tournament_organizers.find({ userId: { $in: users.map(user => user._id) }, status: { $ne: 'revoked' } }).select('userId tournamentId').lean();
    const listed = await models.tournaments.find({ _id: { $in: links.map(link => link.tournamentId) }, status: { $ne: 'draft' } }).select('status').lean();
    const statusById = new Map(listed.map(record => [String(record._id), record.status]));
    const statuses = new Map();
    for (const link of links) {
      const status = statusById.get(String(link.tournamentId));
      if (status) statuses.set(String(link.userId), [...statuses.get(String(link.userId)) ?? [], status]);
    }
    const rows = users.map(user => {
      const own = statuses.get(String(user._id)) ?? [];
      return [playerName(user.profile) || 'Organizer', organizerSportOf(user), user.status, dayText(user.createdAt), own.length,
        own.filter(status => status === 'ongoing').length, own.filter(status => status === 'completed').length];
    });
    const runs = status => new Set([...statusById].filter(([, value]) => value === status).map(([key]) => key)).size;
    return table(
      [text('Organizer'), text('Sport'), text('Account status'), text('Joined'), number('Tournaments'), number('Ongoing'), number('Completed')],
      rows,
      [{ label: 'Organizers', value: total }, { label: 'Ongoing tournaments', value: runs('ongoing') }, { label: 'Completed tournaments', value: runs('completed') }],
      total,
    );
  }

  async function players(query) {
    const dates = dateFilter(query);
    const [bookings, entries] = await Promise.all([
      query.status === 'entered' ? [] : models.bookings.aggregate([
        { $match: { playerId: { $type: 'objectId' }, ...(dates && { startAt: dates }) } },
        { $group: {
          _id: '$playerId',
          bookings: { $sum: { $cond: [{ $eq: ['$status', 'cancelled'] }, 0, 1] } },
          visits: { $sum: { $cond: [{ $in: ['$status', ['checked_in', 'completed']] }, 1, 0] } },
          noShows: { $sum: { $cond: [{ $eq: ['$status', 'no_show'] }, 1, 0] } },
          cancelled: { $sum: { $cond: [{ $eq: ['$status', 'cancelled'] }, 1, 0] } },
        } },
      ]),
      query.status === 'booked' ? [] : models.tournament_registrations.aggregate([
        { $match: { status: { $nin: ENDED_ENTRIES }, ...(dates && { createdAt: dates }) } },
        { $unwind: '$playerIds' },
        { $group: { _id: '$playerIds', entries: { $sum: 1 } } },
      ]),
    ]);
    const merged = new Map();
    for (const record of [...bookings, ...entries]) merged.set(String(record._id), { ...merged.get(String(record._id)), ...record });
    const users = await models.users.find({ _id: { $in: [...merged.values()].map(record => record._id) }, roles: 'player', status: { $ne: 'deleted' } })
      .select('profile.firstName profile.lastName profile.suffix').lean();
    const rows = users.map(user => {
      const record = merged.get(String(user._id));
      return [playerName(user.profile) || 'Player', record.bookings ?? 0, record.visits ?? 0, record.noShows ?? 0, record.cancelled ?? 0, record.entries ?? 0];
    }).sort((left, right) => right[1] - left[1] || right[5] - left[5] || left[0].localeCompare(right[0]));
    return table(
      [text('Player'), number('Bookings'), number('Visits'), number('No-shows'), number('Cancelled'), number('Tournament entries')],
      rows.slice(0, MAX_ROWS),
      [{ label: 'Players', value: rows.length }, { label: 'Bookings', value: sum(rows, 1) }, { label: 'Tournament entries', value: sum(rows, 5) }],
      rows.length,
    );
  }

  async function revenue(query) {
    const today = manilaDayKey(new Date());
    const earliest = addDays(today, 1 - REVENUE_DAYS);
    const to = query.to ?? today;
    const week = addDays(to, -6);
    const from = query.from ?? (week < earliest ? earliest : week);
    if (from < earliest || to > today || to < earliest) fail(422, 'INVALID_RANGE', `Staff can report collections for the last ${REVENUE_DAYS} days only`);
    if (from > to) fail(422, 'INVALID_RANGE', 'Start date must be before end date');
    const dates = dateFilter({ from, to });
    const payments = await models.payments.find({
      type: 'booking', currency: 'PHP', status: { $in: RECEIVED }, ...(query.status && { method: query.status }),
      // Older paid records have no paidAt; the day they were recorded stands in for it.
      $or: [{ paidAt: dates }, { paidAt: null, createdAt: dates }],
    }).select('amount paidAt createdAt').lean();
    const keyOf = day => query.group === 'week' ? weekStart(day) : day;
    const periods = new Map();
    for (let day = from; day <= to; day = addDays(day, 1)) {
      periods.set(keyOf(day), { first: periods.get(keyOf(day))?.first ?? day, last: day, count: 0, cents: 0 });
    }
    for (const payment of payments) {
      const period = periods.get(keyOf(manilaDayKey(payment.paidAt ?? payment.createdAt)));
      period.count += 1;
      period.cents += Math.round(Number(payment.amount) * 100);
    }
    const all = [...periods.values()];
    const cents = all.reduce((total, period) => total + period.cents, 0);
    const days = (Date.parse(to) - Date.parse(from)) / DAY_MS + 1;
    return {
      ...table(
        [text(query.group === 'week' ? 'Week' : 'Date'), number('Payments'), number('Collected (PHP)')],
        all.reverse().map(period => [period.first === period.last ? period.first : `${period.first} to ${period.last}`, period.count, period.cents / 100]),
        [{ label: 'Collected before refunds (PHP)', value: cents / 100 }, { label: 'Payments', value: payments.length }, { label: 'Average per day (PHP)', value: Math.round(cents / days) / 100 }],
      ),
      from,
      to,
    };
  }

  const builders = { tournaments, organizers, players, revenue };
  async function build(type, query) {
    if (query.from && query.to && query.from > query.to) fail(422, 'INVALID_RANGE', 'Start date must be before end date');
    return builders[type](query);
  }

  return {
    build,
    /** CSV of one report; each export is recorded under the staff member's generated reports. */
    async exportCsv(user, type, query) {
      const report = await build(type, query);
      const recordType = { tournaments: 'tournament', revenue: 'revenue' }[type] ?? 'user_activity';
      await models.reports.create({ requestedBy: user._id, type: recordType, status: 'ready', format: 'csv' });
      return `\uFEFF${toCsv(report.columns.map(column => column.label), report.rows)}`;
    },
  };
}
