import api from './api.js';

function unwrap(responseData) {
  return responseData?.data ?? responseData ?? {};
}

export async function getEventStats(eventId) {
  const response = await api.get(
    `/org/events/${encodeURIComponent(eventId)}/stats`
  );
  return unwrap(response.data);
}

export async function exportEventCsv(eventId) {
  const response = await api.get(
    `/org/events/${encodeURIComponent(eventId)}/export.csv`,
    { responseType: 'blob' }
  );
  const blob = new Blob([response.data], { type: 'text/csv;charset=utf-8;' });
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', `event-${eventId}-teams.csv`);
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
}

export async function sendAnnouncement(eventId, payload) {
  const response = await api.post(
    `/org/events/${encodeURIComponent(eventId)}/announcements`,
    payload
  );
  return unwrap(response.data);
}

export async function getAdminReports(params = {}) {
  const response = await api.get('/admin/reports', { params });
  const data = unwrap(response.data);
  return Array.isArray(data) ? data : data.reports || [];
}

export async function resolveAdminReport(reportId, payload) {
  const response = await api.patch(
    `/admin/reports/${encodeURIComponent(reportId)}`,
    payload
  );
  return unwrap(response.data);
}

export async function updateAdminUser(userId, payload) {
  if (payload.organiserApproved !== undefined) {
    const response = await api.patch(
      `/auth/organisers/${encodeURIComponent(userId)}/approval`,
      { status: payload.organiserApproved ? 'APPROVED' : 'REJECTED' }
    );
    return unwrap(response.data);
  }

  const response = await api.patch(
    `/admin/users/${encodeURIComponent(userId)}/ban`,
    { isBanned: Boolean(payload.isBanned ?? payload.banned ?? true) }
  );
  return unwrap(response.data);
}

export async function getPendingOrganisers() {
  const response = await api.get('/admin/organisers/pending');
  const data = unwrap(response.data);
  return Array.isArray(data) ? data : data.organisers || data.users || [];
}

export async function getAdminSkills() {
  try {
    const response = await api.get('/admin/skills');
    const data = unwrap(response.data);
    return Array.isArray(data) ? data : data.skills || [];
  } catch (err) {
    if (err?.status === 404) {
      const fallback = await api.get('/skills');
      const data = unwrap(fallback.data);
      return Array.isArray(data) ? data : data.skills || [];
    }
    throw err;
  }
}

export async function createAdminSkill(payload) {
  const response = await api.post('/admin/skills', payload);
  return unwrap(response.data);
}

export async function updateAdminSkill(skillId, payload) {
  const response = await api.patch(
    `/admin/skills/${encodeURIComponent(skillId)}`,
    payload
  );
  return unwrap(response.data);
}

const organiserService = {
  getEventStats,
  exportEventCsv,
  sendAnnouncement,
  getAdminReports,
  resolveAdminReport,
  updateAdminUser,
  getPendingOrganisers,
  getAdminSkills,
  createAdminSkill,
  updateAdminSkill,
};

export default organiserService;
