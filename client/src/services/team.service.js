import api from './api.js';

function unwrap(responseData) {
  return responseData?.data ?? responseData ?? {};
}

export async function createTeam(payload) {
  const response = await api.post('/teams', payload);
  const data = unwrap(response.data);
  return data.team ?? data;
}

export async function getMyTeams() {
  const response = await api.get('/teams');
  const data = unwrap(response.data);
  return Array.isArray(data) ? data : data.teams || [];
}

export async function getTeamById(teamId) {
  const response = await api.get(`/teams/${encodeURIComponent(teamId)}`);
  const data = unwrap(response.data);
  return data.team ?? data;
}

export async function inviteToTeam(teamId, payload) {
  const response = await api.post(
    `/teams/${encodeURIComponent(teamId)}/invites`,
    {
      toUserId: payload.toUserId || payload.userId || payload.target,
      role: payload.role || '',
    }
  );
  return unwrap(response.data);
}

export async function getMyInvites() {
  const response = await api.get('/invites/me');
  const data = unwrap(response.data);
  return Array.isArray(data) ? data : data.invites || [];
}

export async function respondToInvite(inviteId, action) {
  const response = await api.post(
    `/invites/${encodeURIComponent(inviteId)}/respond`,
    { action }
  );
  return unwrap(response.data);
}

export async function requestToJoinTeam(teamId, payload = {}) {
  const response = await api.post(
    `/teams/${encodeURIComponent(teamId)}/requests`,
    payload
  );
  return unwrap(response.data);
}

export async function respondToJoinRequest(requestId, action) {
  const response = await api.post(
    `/requests/${encodeURIComponent(requestId)}/respond`,
    { action }
  );
  return unwrap(response.data);
}

export async function leaveTeam(teamId) {
  const response = await api.post(
    `/teams/${encodeURIComponent(teamId)}/leave`
  );
  return unwrap(response.data);
}

export async function transferCaptain(teamId, newCaptainId) {
  const response = await api.post(
    `/teams/${encodeURIComponent(teamId)}/transfer-captain`,
    { newCaptainId }
  );
  return unwrap(response.data);
}

const teamService = {
  createTeam,
  getMyTeams,
  getTeamById,
  inviteToTeam,
  getMyInvites,
  respondToInvite,
  requestToJoinTeam,
  respondToJoinRequest,
  leaveTeam,
  transferCaptain,
};

export default teamService;
