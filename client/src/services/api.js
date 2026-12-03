import axios from 'axios';
import {
  API_BASE_URL,
  AUTH_UNAUTHORIZED_EVENT,
  STORAGE_KEYS,
} from '../utils/constants.js';

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 12000,
  headers: {
    'Content-Type': 'application/json',
  },
});

export function normalizeApiError(error) {
  if (!error) {
    return {
      status: 0,
      code: 'UNKNOWN_ERROR',
      message: 'Something went wrong. Please try again.',
      details: null,
      isNetworkError: false,
    };
  }

  const isNetworkError =
    error.code === 'ERR_NETWORK' ||
    error.code === 'ECONNABORTED' ||
    !error.response;

  if (isNetworkError) {
    return {
      status: 0,
      code: 'NETWORK_OFFLINE',
      message:
        'Unable to reach the TeamUp server right now. Please check your connection or try again shortly.',
      details: null,
      isNetworkError: true,
    };
  }

  const { status, data } = error.response;
  const apiError = data?.error;

  if (apiError && typeof apiError === 'object') {
    return {
      status,
      code: apiError.code || `HTTP_${status}`,
      message: apiError.message || 'Request failed. Please try again.',
      details: apiError.details || null,
      isNetworkError: false,
    };
  }

  return {
    status,
    code: `HTTP_${status}`,
    message:
      data?.message ||
      error.message ||
      'An unexpected server error occurred. Please try again.',
    details: null,
    isNetworkError: false,
  };
}

api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem(STORAGE_KEYS.TOKEN);
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(normalizeApiError(error))
);

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const normalized = normalizeApiError(error);

    if (normalized.status === 401) {
      localStorage.removeItem(STORAGE_KEYS.TOKEN);
      localStorage.removeItem(STORAGE_KEYS.USER);
      window.dispatchEvent(new CustomEvent(AUTH_UNAUTHORIZED_EVENT));

      const currentPath = window.location.pathname;
      if (currentPath !== '/login' && currentPath !== '/signup') {
        window.location.assign('/login');
      }
    }

    return Promise.reject(normalized);
  }
);

export default api;
