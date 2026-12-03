import { sendSuccess } from '../../utils/apiResponse.js';
import * as organiserService from './organiser.service.js';

export async function stats(req, res, next) {
  try {
    const data = await organiserService.getEventStats(req.params.id, req.user);
    return sendSuccess(res, 200, data, 'Organiser event stats fetched');
  } catch (err) {
    return next(err);
  }
}

export async function exportCsv(req, res, next) {
  try {
    const csv = await organiserService.exportEventCsv(req.params.id, req.user);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="event-${req.params.id}.csv"`);
    return res.status(200).send(csv);
  } catch (err) {
    return next(err);
  }
}

export async function announce(req, res, next) {
  try {
    const result = await organiserService.broadcastAnnouncement(req.params.id, req.user, req.body);
    return sendSuccess(res, 200, result, 'Announcement broadcast sent');
  } catch (err) {
    return next(err);
  }
}
