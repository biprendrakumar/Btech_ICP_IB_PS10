import api from './api.js';

function unwrap(responseData) {
  return responseData?.data ?? responseData ?? {};
}

export async function getMyProfile() {
  const response = await api.get('/profile/me');
  const payload = unwrap(response.data);
  return payload.profile ?? payload.user ?? payload;
}

export async function updateMyProfile(profileData) {
  const sanitizedSkills = Array.isArray(profileData.skills)
    ? profileData.skills
        .filter((s) => s.skillId && /^[0-9a-fA-F]{24}$/.test(String(s.skillId)))
        .map((s) => ({
          skillId: String(s.skillId),
          level: Number(s.level) || 3,
        }))
    : undefined;

  const body = {
    name: profileData.name,
    headline: profileData.headline,
    bio: profileData.bio ?? profileData.whatIWantToBuild ?? '',
    photoUrl: profileData.photoUrl || '',
    skills: sanitizedSkills,
    roles: profileData.roles,
    lookingForRoles: profileData.lookingForRoles,
    interests: profileData.interests,
    availability: profileData.availability,
    experienceLevel: Number(profileData.experienceLevel) || 2,
    college: profileData.college,
    city: profileData.city,
    links: profileData.links,
  };

  const response = await api.put('/profile/me', body);
  const payload = unwrap(response.data);
  return payload.profile ?? payload.user ?? payload;
}

export async function getSkills() {
  const response = await api.get('/skills');
  const payload = unwrap(response.data);
  return Array.isArray(payload) ? payload : payload.skills || [];
}

export async function getPublicProfile(idOrUsername) {
  const response = await api.get(
    `/profile/${encodeURIComponent(idOrUsername)}`
  );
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
