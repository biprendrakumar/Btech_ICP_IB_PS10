export const API_BASE_URL =
  import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1';

export const ROLES = Object.freeze({
  BUILDER: 'BUILDER',
  ORGANISER: 'ORGANISER',
  ADMIN: 'ADMIN',
});

export const SIGNUP_ROLES = [
  {
    value: ROLES.BUILDER,
    label: 'Builder',
    description: 'Join hackathons, swipe teammates, and form a winning squad.',
  },
  {
    value: ROLES.ORGANISER,
    label: 'Organiser',
    description: 'Create hackathon spaces, track team stats, and send announcements.',
  },
];

export const STORAGE_KEYS = Object.freeze({
  TOKEN: 'teamup_access_token',
  USER: 'teamup_user',
});

export const AUTH_UNAUTHORIZED_EVENT = 'teamup:auth-unauthorized';

export function getDefaultRouteForRole(role) {
  switch (role) {
    case ROLES.ORGANISER:
      return '/organiser';
    case ROLES.ADMIN:
      return '/admin';
    case ROLES.BUILDER:
    default:
      return '/discover';
  }
}
