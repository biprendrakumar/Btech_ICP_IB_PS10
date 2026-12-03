import api from './api.js';

function unwrap(responseData) {
  return responseData?.data ?? responseData ?? {};
}

export async function getMyProfile() {
  const response = await api.get('/profile/me');
  const payload = unwrap(response.data);
  return payload.profile ?? payload;
}

export async function updateMyProfile(profileData) {
  const response = await api.put('/profile/me', profileData);
  const payload = unwrap(response.data);
  return payload.profile ?? payload;
}

export async function getSkills() {
  const response = await api.get('/skills');
  const payload = unwrap(response.data);
  return Array.isArray(payload) ? payload : payload.skills || [];
}

export async function getPublicProfile(username) {
  const response = await api.get(`/users/${encodeURIComponent(username)}`);
  const payload = unwrap(response.data);
  return payload.profile ?? payload.user ?? payload;
}

const profileService = {
  getMyProfile,
  updateMyProfile,
  getSkills,
  getPublicProfile,
};

export default profileService;
