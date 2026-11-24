import { fail, get } from '../utils/http.js';
import { facilityAccess } from '../middleware/authorization.js';
import { recordActivity } from '../services/activity.js';
import { notifyUsers } from '../services/notifications.js';

/** Request handlers for courts; single arena, no facilities collection. */
export function createCourtsController(models) {
  const rateChanged = (subject, hourlyRate) => notifyUsers(models, { roles: 'player' }, {
    type: 'booking', title: 'Court rate updated', message: `${subject} now PHP ${hourlyRate.toLocaleString('en-US')} per hour for new bookings.`,
    actionUrl: '/player/book',
  });

  return {
    getCourts: async (req, res) => {
      res.json({ data: await models.courts.find({ status: { $in: ['available', 'booked'] } }).sort({ name: 1 }).lean() });
    },
    getCourtsAll: async (req, res) => {
      res.json({ data: await models.courts.find({}).sort({ name: 1 }).lean() });
    },
    getCourtsById: async (req, res) => {
      const court = await get(models.courts, req.params.id);
      if (!['available', 'booked'].includes(court.status)) fail(404, 'NOT_FOUND', 'Court not found');
      res.json({ data: court });
    },
    postCourts: async (req, res) => {
      await facilityAccess(models, req.user);
      const created = await models.courts.create({ ...req.input, status: 'available' });
      recordActivity(models, { actorId: req.user._id, targetId: created._id, targetType: 'court', action: 'court_created', reason: created.name });
      res.status(201).json({ data: created });
    },
    postCourtsAutoNumber: async (req, res) => {
      await facilityAccess(models, req.user);
      const courts = await models.courts.find({}).select('courtNumber hourlyRate').sort({ name: 1 }).lean();
      const next = Math.max(0, ...courts.map(court => Number.parseInt(court.courtNumber, 10) || 0)) + 1;
      const number = String(next).padStart(2, '0');
      const created = await models.courts.create({
        name: `Court ${number}`, courtNumber: number, type: 'standard',
        hourlyRate: courts[0]?.hourlyRate ?? 450, status: 'available', openTime: '08:00', closeTime: '22:00',
      });
      recordActivity(models, { actorId: req.user._id, targetId: created._id, targetType: 'court', action: 'court_created', reason: created.name });
      res.status(201).json({ data: created });
    },
    deleteCourtsById: async (req, res) => {
      const court = await get(models.courts, req.params.id);
      await facilityAccess(models, req.user);
      const [booked, matched, reviewed, reported] = await Promise.all([
        models.bookings.exists({ courtId: court._id }),
        models.matches.exists({ courtId: court._id }),
        models.court_reviews.exists({ courtId: court._id }),
        models.issue_reports.exists({ courtId: court._id }),
      ]);
      if (booked || matched || reviewed || reported) fail(409, 'CONFLICT', 'This court has bookings or history. Set it offline instead of removing it.');
      await court.deleteOne();
      recordActivity(models, { actorId: req.user._id, targetId: court._id, targetType: 'court', action: 'court_deleted', reason: court.name });
      res.json({ data: { deleted: true } });
    },
    patchCourtsByIdHours: async (req, res) => {
      const court = await get(models.courts, req.params.id);
      await facilityAccess(models, req.user);
      court.openTime = req.input.openTime;
      court.closeTime = req.input.closeTime;
      await court.save();
      recordActivity(models, { actorId: req.user._id, targetId: court._id, targetType: 'court', action: 'court_hours_updated', reason: court.name });
      res.json({ data: court });
    },
    patchCourtsById: async (req, res) => {
      const court = await get(models.courts, req.params.id);
      await facilityAccess(models, req.user);
      if (['maintenance', 'inactive'].includes(req.input.status) && !req.input.statusNote) fail(400, 'VALIDATION_ERROR', 'Taking a court offline requires a statusNote');
      const previousRate = court.hourlyRate;
      Object.assign(court, req.input);
      if (req.input.status === 'available') court.statusNote = '';
      await court.save();
      if (previousRate !== court.hourlyRate) await rateChanged(`${court.name} is`, court.hourlyRate);
      recordActivity(models, { actorId: req.user._id, targetId: court._id, targetType: 'court', action: 'court_updated', reason: court.name });
      res.json({ data: court });
    },
    patchCourtsByIdStatus: async (req, res) => {
      const court = await get(models.courts, req.params.id);
      await facilityAccess(models, req.user);
      if (req.input.status !== 'available' && !req.input.statusNote?.trim()) fail(400, 'VALIDATION_ERROR', 'Taking a court offline requires a reason');
      court.status = req.input.status;
      court.statusNote = req.input.status === 'available' ? '' : req.input.statusNote;
      await court.save();
      recordActivity(models, { actorId: req.user._id, targetId: court._id, targetType: 'court', action: 'court_status_updated', reason: court.status });
      res.json({ data: court });
    },
    patchCourtsRates: async (req, res) => {
      await facilityAccess(models, req.user);
      const { hourlyRate } = req.input;
      const changed = await models.courts.find({ hourlyRate: { $ne: hourlyRate } }).select('name').lean();
      await models.courts.updateMany({ _id: { $in: changed.map(court => court._id) } }, { $set: { hourlyRate } });
      if (changed.length) await rateChanged('Every court is', hourlyRate);
      for (const court of changed) {
        recordActivity(models, { actorId: req.user._id, targetId: court._id, targetType: 'court', action: 'court_rate_updated', reason: court.name });
      }
      res.json({ data: { updated: changed.length } });
    },
    patchCourtsByIdRate: async (req, res) => {
      const court = await get(models.courts, req.params.id);
      await facilityAccess(models, req.user);
      const previousRate = court.hourlyRate;
      court.hourlyRate = req.input.hourlyRate;
      await court.save();
      if (previousRate !== court.hourlyRate) await rateChanged(`${court.name} is`, court.hourlyRate);
      recordActivity(models, { actorId: req.user._id, targetId: court._id, targetType: 'court', action: 'court_rate_updated', reason: court.name });
      res.json({ data: court });
    }
  };
}
