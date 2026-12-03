import { sendSuccess } from '../../utils/apiResponse.js';
import * as eventsService from './events.service.js';

export async function list(req, res, next) {
  try {
    const result = await eventsService.listEvents(req.user?._id, {
      search: req.query.search || req.query.q || '',
      page: req.query.page ?? null,
      limit: req.query.limit ?? null,
    });
    const data = Array.isArray(result) ? { events: result } : result;
    return sendSuccess(res, 200, data, 'Events fetched');
  } catch (err) {
    return next(err);
  }
}

export async function getById(req, res, next) {
  try {
    const event = await eventsService.getEventById(req.params.id, req.user?._id);
    return sendSuccess(res, 200, { event }, 'Event fetched');
  } catch (err) {
    return next(err);
  }
}

export async function create(req, res, next) {
  try {
    const event = await eventsService.createEvent(req.user._id, req.body);
    return sendSuccess(res, 201, { event }, 'Event created');
  } catch (err) {
    return next(err);
  }
}

export async function join(req, res, next) {
  try {
    const result = await eventsService.joinEvent(req.params.id, req.user._id);
    return sendSuccess(res, 200, result, 'Joined event successfully');
  } catch (err) {
    return next(err);
  }
}

export async function leave(req, res, next) {
  try {
    const result = await eventsService.leaveEvent(req.params.id, req.user._id);
    return sendSuccess(res, 200, result, 'Left event successfully');
  } catch (err) {
    return next(err);
  }
}
