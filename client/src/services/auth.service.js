import api from './api.js';

function extractAuthPayload(responseData) {
  const payload = responseData?.data ?? responseData ?? {};
  const accessToken = payload.accessToken || payload.token || null;
  const user = payload.user || null;

  return { accessToken, user, raw: responseData };
}

export async function loginRequest(credentials) {
  const response = await api.post('/auth/login', credentials);
  return extractAuthPayload(response.data);
}

export async function registerRequest(payload) {
  const response = await api.post('/auth/register', payload);
  return extractAuthPayload(response.data);
}

export async function getCurrentUserRequest() {
  const response = await api.get('/auth/me');
  const payload = response.data?.data ?? response.data ?? {};
  return payload.user ?? payload;
}

const authService = {
  login: loginRequest,
  register: registerRequest,
  getCurrentUser: getCurrentUserRequest,
};

export default authService;
