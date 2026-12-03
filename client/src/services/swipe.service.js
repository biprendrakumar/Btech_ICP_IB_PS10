import api from './api.js';

function unwrap(responseData) {
  return responseData?.data ?? responseData ?? {};
}

export async function submitSwipe(eventId, { targetType, targetId, action }) {
  const response = await api.post(
    `/events/${encodeURIComponent(eventId)}/swipes`,
    {
      targetType,
      targetId,
      action,
    }
  );
  const payload = unwrap(response.data);
  return {
    matched: Boolean(payload.matched),
    matchId: payload.matchId || payload.match?._id || payload.match?.id || null,
    match: payload.match || null,
    unlockedLinks: payload.unlockedLinks || payload.links || null,
  };
}

export async function undoLastSwipe(eventId) {
  const response = await api.post('/swipes/undo', eventId ? { eventId } : {});
  return unwrap(response.data);
}

const swipeService = {
  submitSwipe,
  undoLastSwipe,
};

export default swipeService;
