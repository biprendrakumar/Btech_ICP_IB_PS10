import { sendSuccess } from '../../utils/apiResponse.js';
import * as swipesService from './swipes.service.js';

export async function createSwipe(req, res, next) {
  try {
    const result = await swipesService.recordSwipe(req.user._id, req.params.id, req.body);
    const status = result.idempotent ? 200 : 201;
    return sendSuccess(
      res,
      status,
      result,
      result.matched ? 'It is a match!' : 'Swipe recorded'
    );
  } catch (err) {
    return next(err);
  }
}

export async function undoSwipe(req, res, next) {
  try {
    const result = await swipesService.undoLastPass(req.user._id, req.body?.eventId);
    return sendSuccess(res, 200, result, 'Last PASS undone');
  } catch (err) {
    return next(err);
  }
}
