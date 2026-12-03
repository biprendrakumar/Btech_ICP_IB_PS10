import { sendSuccess } from '../../utils/apiResponse.js';
import { formatUserProfile } from '../../utils/sanitize.js';
import * as authService from './auth.service.js';

export async function register(req, res, next) {
  try {
    const result = await authService.registerUser(req.body);
    return sendSuccess(res, 201, result, 'Registration successful');
  } catch (err) {
    return next(err);
  }
}

export async function login(req, res, next) {
  try {
    const result = await authService.loginUser(req.body);
    return sendSuccess(res, 200, result, 'Login successful');
  } catch (err) {
    return next(err);
  }
}

export async function logout(req, res, next) {
  try {
    const allSessions = req.body?.allSessions === true;
    const result = await authService.logoutUser(req.user, req.tokenPayload, { allSessions });
    return sendSuccess(res, 200, result, 'Logout successful');
  } catch (err) {
    return next(err);
  }
}

export async function me(req, res) {
  return sendSuccess(
    res,
    200,
    { user: formatUserProfile(req.user, { includePrivate: true, includeSelfEmail: true }) },
    'Authenticated user fetched'
  );
}

export async function setOrganiserApproval(req, res, next) {
  try {
    const updated = await authService.approveOrganiser(req.params.id, req.body.status);
    return sendSuccess(res, 200, { user: updated }, 'Organiser status updated');
  } catch (err) {
    return next(err);
  }
}
