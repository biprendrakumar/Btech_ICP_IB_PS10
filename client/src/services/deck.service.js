import api from './api.js';

function unwrap(responseData) {
  return responseData?.data ?? responseData ?? {};
}

export async function getEventDeck(eventId, filters = {}) {
  const params = {};
  if (filters.cursor) params.cursor = filters.cursor;
  if (filters.role) params.role = filters.role;
  if (filters.minSkillLevel) params.minSkillLevel = filters.minSkillLevel;
  if (filters.availability) params.availability = filters.availability;
  if (filters.remote !== undefined && filters.remote !== '') {
    params.remote = filters.remote;
  }

  const response = await api.get(`/events/${encodeURIComponent(eventId)}/deck`, {
    params,
  });
  const payload = unwrap(response.data);

  return {
    cards: payload.cards || payload.items || payload.deck || [],
    nextCursor: payload.nextCursor ?? null,
  };
}

const deckService = {
  getEventDeck,
};

export default deckService;
