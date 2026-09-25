import { fail, get, isAdmin, list } from '../utils/http.js';
import { id } from '../validators/common.js';
import { facilityAccess } from '../middleware/authorization.js';

/** Request handlers for facilities; dependencies are injected for testing. */
export function createFacilitiesController(models) {

  return {
    getFacilities: (req, res) => list(models.facilities, { status: 'active', ...(typeof req.query.city === 'string' ? { 'location.city': req.query.city } : {}) }, req, res),
    getFacilitiesMine: async (req, res) => {
      let filter = { ownerId: req.user._id };
      if (req.user.roles.includes('staff')) {
        const links = await models.facility_staff.find({ userId: req.user._id, status: 'active' }).distinct('facilityId');
        filter = { $or: [filter, { _id: { $in: links } }] };
      }
      await list(models.facilities, isAdmin(req.user) ? {} : filter, req, res);
    },
    getFacilitiesById: async (req, res) => {
      const facility = await models.facilities.findOne({ _id: id.parse(req.params.id), status: 'active' });
      if (!facility) fail(404, 'NOT_FOUND', 'Facility not found');
      res.json({ data: facility });
    },
    postFacilities: async (req, res) => {
      res.status(201).json({ data: await models.facilities.create({ ...req.input, ownerId: req.user._id, status: 'pending_review' }) });
    },
    patchFacilitiesById: async (req, res) => {
      const facility = await facilityAccess(models, req.user, req.params.id, null, true);
      if (req.input.status && req.input.status !== 'archived' && !isAdmin(req.user)) fail(403, 'FORBIDDEN', 'Only administrators approve or suspend facilities');
      Object.assign(facility, req.input);
      await facility.save();
      res.json({ data: facility });
    },
    getCourts: async (req, res) => {
      const facilityFilter = { status: 'active' };
      if (req.query.facilityId) facilityFilter._id = id.parse(req.query.facilityId);
      const facilities = await models.facilities.find(facilityFilter).distinct('_id');
      await list(models.courts, { facilityId: { $in: facilities }, status: { $in: ['available', 'booked'] } }, req, res);
    },
    getCourtsById: async (req, res) => {
      const court = await get(models.courts, req.params.id);
      if (!['available', 'booked'].includes(court.status) || !await models.facilities.exists({ _id: court.facilityId, status: 'active' })) fail(404, 'NOT_FOUND', 'Court not found');
      res.json({ data: court });
    },
    postCourts: async (req, res) => {
      await facilityAccess(models, req.user, req.input.facilityId, null, true);
      res.status(201).json({ data: await models.courts.create({ ...req.input, status: 'available' }) });
    },
    patchCourtsById: async (req, res) => {
      const court = await get(models.courts, req.params.id);
      await facilityAccess(models, req.user, court.facilityId, null, true);
      if (['maintenance', 'inactive'].includes(req.input.status) && !req.input.statusNote) fail(400, 'VALIDATION_ERROR', 'Taking a court offline requires a statusNote');
      Object.assign(court, req.input);
      await court.save();
      res.json({ data: court });
    }
  };
}
