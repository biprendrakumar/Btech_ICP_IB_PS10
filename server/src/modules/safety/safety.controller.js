import { sendSuccess } from '../../utils/apiResponse.js';
import * as safetyService from './safety.service.js';

export async function createReport(req, res, next) {
  try {
    const report = await safetyService.createReport(req.user._id, req.body);
    return sendSuccess(res, 201, { report }, 'Report submitted');
  } catch (err) {
    return next(err);
  }
}

export async function createBlock(req, res, next) {
  try {
    const block = await safetyService.createBlock(req.user._id, req.body);
    return sendSuccess(res, 201, { block }, 'User blocked');
  } catch (err) {
    return next(err);
  }
}

export async function listBlocks(req, res, next) {
  try {
    const blocks = await safetyService.listMyBlocks(req.user._id);
    return sendSuccess(res, 200, { blocks }, 'Blocked users fetched');
  } catch (err) {
    return next(err);
  }
}

export async function removeBlock(req, res, next) {
  try {
    const result = await safetyService.unblockUser(req.user._id, req.params.targetId);
    return sendSuccess(res, 200, result, 'User unblocked');
  } catch (err) {
    return next(err);
  }
}

export async function listReports(req, res, next) {
  try {
    const reports = await safetyService.listReportsAdmin(req.query.status);
    return sendSuccess(res, 200, { reports }, 'Reports fetched');
  } catch (err) {
    return next(err);
  }
}

export async function banUser(req, res, next) {
  try {
    const result = await safetyService.setUserBanStatus(req.params.id, req.body.isBanned);
    return sendSuccess(res, 200, result, 'User moderation status updated');
  } catch (err) {
    return next(err);
  }
}

export async function updateReport(req, res, next) {
  try {
    const report = await safetyService.updateReportStatusAdmin(req.params.id, req.body?.status);
    return sendSuccess(res, 200, { report }, 'Report updated');
  } catch (err) {
    return next(err);
  }
}

export async function listPendingOrganisers(req, res, next) {
  try {
    const organisers = await safetyService.listPendingOrganisersAdmin();
    return sendSuccess(res, 200, { organisers }, 'Pending organisers fetched');
  } catch (err) {
    return next(err);
  }
}

export async function listAdminSkills(req, res, next) {
  try {
    const skills = await safetyService.listSkillsAdmin();
    return sendSuccess(res, 200, { skills }, 'Admin skills fetched');
  } catch (err) {
    return next(err);
  }
}

export async function createSkill(req, res, next) {
  try {
    const skill = await safetyService.createSkillAdmin(req.body);
    return sendSuccess(res, 201, { skill }, 'Skill created');
  } catch (err) {
    return next(err);
  }
}

export async function updateSkill(req, res, next) {
  try {
    const skill = await safetyService.updateSkillAdmin(req.params.id, req.body);
    return sendSuccess(res, 200, { skill }, 'Skill updated');
  } catch (err) {
    return next(err);
  }
}
