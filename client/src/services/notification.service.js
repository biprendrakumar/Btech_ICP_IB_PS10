import api from './api.js';

function unwrap(responseData) {
  return responseData?.data ?? responseData ?? {};
}

export async function getNotifications() {
  try {
    const response = await api.get('/notifications');
    const payload = unwrap(response.data);
    return Array.isArray(payload) ? payload : payload.notifications || [];
  } catch (err) {
    if (err?.status === 404) {
      return [];
    }
    throw err;
  }
}

export async function markNotificationsRead(ids) {
  try {
    const body = Array.isArray(ids) && ids.length > 0 ? { ids } : {};
    const response = await api.patch('/notifications/read', body);
    return unwrap(response.data);
  } catch (err) {
    if (err?.status === 404 || err?.isNetworkError) {
      return { updated: false };
    }
    throw err;
  }
}

const notificationService = {
  getNotifications,
  markNotificationsRead,
};

export default notificationService;
