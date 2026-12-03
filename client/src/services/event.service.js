import api from './api.js';

function unwrap(responseData) {
  return responseData?.data ?? responseData ?? {};
}

export async function getEvents(params = {}) {
  const response = await api.get('/events', { params });
  const payload = unwrap(response.data);

  if (Array.isArray(payload)) {
    return { events: payload, pagination: null };
  }

  return {
    events: payload.events || payload.items || [],
    pagination: payload.pagination || response.data?.pagination || null,
  };
}

export async function getEventById(eventId) {
  const response = await api.get(`/events/${encodeURIComponent(eventId)}`);
  const payload = unwrap(response.data);
  return payload.event ?? payload;
}

export async function createEvent(eventData) {
  const response = await api.post('/events', eventData);
  const payload = unwrap(response.data);
  return payload.event ?? payload;
}

export async function joinEvent(eventId) {
  const response = await api.post(`/events/${encodeURIComponent(eventId)}/join`);
  return unwrap(response.data);
}

export async function leaveEvent(eventId) {
  const response = await api.delete(`/events/${encodeURIComponent(eventId)}/leave`);
  return unwrap(response.data);
}

const eventService = {
  getEvents,
  getEventById,
  createEvent,
  joinEvent,
  leaveEvent,
};

export default eventService;
