export const API_BASE_URL =
  import.meta.env.VITE_API_URL || 'http://localhost:5000/api/v1';

export const SOCKET_URL =
  import.meta.env.VITE_SOCKET_URL || 'http://localhost:5000';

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

export const BUILDER_ROLES = [
  'FRONTEND',
  'BACKEND',
  'FULLSTACK',
  'ML',
  'DESIGN',
  'MOBILE',
  'DEVOPS',
  'PITCH/PM',
];

export const AVAILABILITY_SLOTS = [
  { value: 'WEEKDAY_MORN', label: 'Weekday Mornings' },
  { value: 'WEEKDAY_AFT', label: 'Weekday Afternoons' },
  { value: 'WEEKDAY_EVE', label: 'Weekday Evenings' },
  { value: 'WEEKEND_DAY', label: 'Weekend Days' },
  { value: 'WEEKEND_NIGHT', label: 'Weekend Nights' },
  { value: 'FULL_TIME', label: 'Full Hackathon Sprint' },
];

export const EXPERIENCE_LEVELS = [
  { value: 1, label: '1 · First-Timer', description: '0–1 hackathons' },
  { value: 2, label: '2 · Builder', description: '2–3 hackathons' },
  { value: 3, label: '3 · Seasoned', description: '4–7 hackathons' },
  { value: 4, label: '4 · Veteran', description: '8+ hackathons / finalist' },
];

export const MIN_SWIPE_COMPLETENESS = 60;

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
      return '/events';
  }
}
