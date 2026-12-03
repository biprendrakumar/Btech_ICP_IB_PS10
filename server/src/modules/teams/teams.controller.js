import { sendSuccess } from '../../utils/apiResponse.js';
import * as teamsService from './teams.service.js';

export async function create(req, res, next) {
  try {
    const team = await teamsService.createTeam(req.user._id, req.body);
    return sendSuccess(res, 201, { team }, 'Team created');
  } catch (err) {
    return next(err);
  }
}

export async function list(req, res, next) {
  try {
    const teams = await teamsService.listTeams(req.query.eventId, req.user._id);
    return sendSuccess(res, 200, { teams }, 'Teams fetched');
  } catch (err) {
    return next(err);
  }
}

export async function getById(req, res, next) {
  try {
    const team = await teamsService.getTeamById(req.params.id);
    return sendSuccess(res, 200, { team }, 'Team fetched');
  } catch (err) {
    return next(err);
  }
}

export async function invite(req, res, next) {
  try {
    const created = await teamsService.sendInvite(req.user._id, req.params.id, req.body);
    return sendSuccess(res, 201, { invite: created }, 'Invitation sent');
  } catch (err) {
    return next(err);
  }
}

export async function listInvites(req, res, next) {
  try {
    const invites = await teamsService.listMyInvites(req.user._id);
    return sendSuccess(res, 200, { invites }, 'Invitations fetched');
  } catch (err) {
    return next(err);
  }
}

export async function respondInvite(req, res, next) {
  try {
    const result = await teamsService.respondToInvite(req.user._id, req.params.id, req.body.action);
    return sendSuccess(res, 200, result, `Invitation ${req.body.action.toLowerCase()}ed`);
  } catch (err) {
    return next(err);
  }
}

export async function requestJoin(req, res, next) {
  try {
    const joinRequest = await teamsService.createJoinRequest(req.user._id, req.params.id, req.body);
    return sendSuccess(res, 201, { joinRequest }, 'Join request sent');
  } catch (err) {
    return next(err);
  }
}

export async function respondRequest(req, res, next) {
  try {
    const result = await teamsService.respondToJoinRequest(
      req.user._id,
      req.params.id,
      req.body.action
    );
    return sendSuccess(res, 200, result, `Join request ${req.body.action.toLowerCase()}ed`);
  } catch (err) {
    return next(err);
  }
}

export async function leave(req, res, next) {
  try {
    const result = await teamsService.leaveTeam(req.user._id, req.params.id);
    return sendSuccess(res, 200, result, 'Left team successfully');
  } catch (err) {
    return next(err);
  }
}

export async function transferCaptain(req, res, next) {
  try {
    const team = await teamsService.transferCaptain(
      req.user._id,
      req.params.id,
      req.body.newCaptainId
    );
    return sendSuccess(res, 200, { team }, 'Captaincy transferred');
  } catch (err) {
    return next(err);
  }
}
