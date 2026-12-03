import api from './api.js';

function unwrap(responseData) {
  return responseData?.data ?? responseData ?? {};
}

export async function submitReport(payload) {
  const response = await api.post('/reports', {
    reportedUserId: payload.reportedUserId || payload.targetUserId,
    ...(payload.eventId ? { eventId: payload.eventId } : {}),
    reason: payload.reason,
    details: payload.details || '',
  });
  return unwrap(response.data);
}

export async function blockUser(payload) {
  const response = await api.post('/blocks', {
    blockedId: payload.blockedId || payload.targetUserId,
    reason: payload.reason || '',
  });
  return unwrap(response.data);
}

const safetyService = {
  submitReport,
  blockUser,
};

export default safetyService;
