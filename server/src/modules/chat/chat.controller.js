import { sendSuccess } from '../../utils/apiResponse.js';
import * as chatService from './chat.service.js';
import { emitToUsers } from './notification.service.js';

export async function getMatches(req, res, next) {
  try {
    const matches = await chatService.listMatches(req.user._id);
    return sendSuccess(res, 200, { matches }, 'Matches fetched');
  } catch (err) {
    return next(err);
  }
}

export async function getMessages(req, res, next) {
  try {
    const result = await chatService.getMatchMessages(req.user._id, req.params.id, {
      cursor: req.query.cursor,
      limit: req.query.limit,
    });
    return sendSuccess(res, 200, result, 'Messages fetched');
  } catch (err) {
    return next(err);
  }
}

export async function postMessage(req, res, next) {
  try {
    const { message, peerId, isDuplicate } = await chatService.persistMessage({
      userId: req.user._id,
      matchId: req.params.id,
      text: req.body?.text,
      clientId: req.body?.clientId,
    });

    if (!isDuplicate) {
      await emitToUsers([req.user._id, peerId], 'chat:message', {
        matchId: String(req.params.id),
        message,
      });
    }

    return sendSuccess(res, isDuplicate ? 200 : 201, { message }, 'Message sent');
  } catch (err) {
    return next(err);
  }
}

export async function getNotifications(req, res, next) {
  try {
    const notifications = await chatService.listNotifications(req.user._id);
    return sendSuccess(res, 200, { notifications }, 'Notifications fetched');
  } catch (err) {
    return next(err);
  }
}

export async function markRead(req, res, next) {
  try {
    const result = await chatService.markNotificationsRead(req.user._id, req.body?.ids);
    return sendSuccess(res, 200, result, 'Notifications marked read');
  } catch (err) {
    return next(err);
  }
}
