import { sendSuccess } from '../../utils/apiResponse.js';
import * as profileService from './profile.service.js';

export async function getMe(req, res, next) {
  try {
    const profile = await profileService.getMyProfile(req.user._id);
    return sendSuccess(res, 200, { profile }, 'Profile fetched');
  } catch (err) {
    return next(err);
  }
}

export async function updateMe(req, res, next) {
  try {
    const profile = await profileService.updateMyProfile(req.user._id, req.body);
    return sendSuccess(res, 200, { profile }, 'Profile updated');
  } catch (err) {
    return next(err);
  }
}

export async function getById(req, res, next) {
  try {
    const profile = await profileService.getPublicOrMatchedProfile(req.user._id, req.params.id);
    return sendSuccess(res, 200, { profile }, 'Profile fetched');
  } catch (err) {
    return next(err);
  }
}

export async function getSkills(req, res, next) {
  try {
    const skills = await profileService.listSkills(req.query.q);
    return sendSuccess(res, 200, { skills }, 'Skills fetched');
  } catch (err) {
    return next(err);
  }
}
