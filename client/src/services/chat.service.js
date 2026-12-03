import api from './api.js';

function unwrap(responseData) {
  return responseData?.data ?? responseData ?? {};
}

export async function getMatches() {
  const response = await api.get('/matches');
  const payload = unwrap(response.data);
  return Array.isArray(payload) ? payload : payload.matches || [];
}

export async function getMatchMessages(matchId, params = {}) {
  const response = await api.get(
    `/matches/${encodeURIComponent(matchId)}/messages`,
    { params }
  );
  const payload = unwrap(response.data);
  return {
    messages: Array.isArray(payload) ? payload : payload.messages || [],
    nextCursor: payload.nextCursor ?? null,
    match: payload.match || null,
  };
}

const chatService = {
  getMatches,
  getMatchMessages,
};

export default chatService;
