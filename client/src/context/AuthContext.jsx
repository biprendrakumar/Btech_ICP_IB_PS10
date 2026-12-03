import { createContext, useCallback, useEffect, useMemo, useState } from 'react';
import authService from '../services/auth.service.js';
import { AUTH_UNAUTHORIZED_EVENT, STORAGE_KEYS } from '../utils/constants.js';

export const AuthContext = createContext(null);

function readStoredUser() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.USER);
    return raw ? JSON.parse(raw) : null;
  } catch {
    localStorage.removeItem(STORAGE_KEYS.USER);
    return null;
  }
}

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => localStorage.getItem(STORAGE_KEYS.TOKEN));
  const [user, setUser] = useState(() => readStoredUser());
  const [isLoading, setIsLoading] = useState(false);

  const persistSession = useCallback((nextToken, nextUser) => {
    if (nextToken) {
      localStorage.setItem(STORAGE_KEYS.TOKEN, nextToken);
      setToken(nextToken);
    }
    if (nextUser) {
      localStorage.setItem(STORAGE_KEYS.USER, JSON.stringify(nextUser));
      setUser(nextUser);
    }
  }, []);

  const clearSession = useCallback(() => {
    localStorage.removeItem(STORAGE_KEYS.TOKEN);
    localStorage.removeItem(STORAGE_KEYS.USER);
    setToken(null);
    setUser(null);
  }, []);

  useEffect(() => {
    const handleUnauthorized = () => {
      clearSession();
    };

    window.addEventListener(AUTH_UNAUTHORIZED_EVENT, handleUnauthorized);
    return () => {
      window.removeEventListener(AUTH_UNAUTHORIZED_EVENT, handleUnauthorized);
    };
  }, [clearSession]);

  const login = useCallback(
    async (credentials) => {
      setIsLoading(true);
      try {
        const result = await authService.login(credentials);
        if (!result.accessToken || !result.user) {
          throw {
            status: 500,
            code: 'INVALID_AUTH_RESPONSE',
            message: 'Unexpected response from authentication server.',
            details: null,
            isNetworkError: false,
          };
        }
        persistSession(result.accessToken, result.user);
        return result.user;
      } finally {
        setIsLoading(false);
      }
    },
    [persistSession]
  );

  const register = useCallback(
    async (payload) => {
      setIsLoading(true);
      try {
        const result = await authService.register(payload);
        if (!result.accessToken || !result.user) {
          throw {
            status: 500,
            code: 'INVALID_AUTH_RESPONSE',
            message: 'Unexpected response from registration server.',
            details: null,
            isNetworkError: false,
          };
        }
        persistSession(result.accessToken, result.user);
        return result.user;
      } finally {
        setIsLoading(false);
      }
    },
    [persistSession]
  );

  const logout = useCallback(() => {
    clearSession();
  }, [clearSession]);

  const hasRole = useCallback(
    (allowedRoles) => {
      if (!allowedRoles || allowedRoles.length === 0) return true;
      if (!user?.role) return false;
      return allowedRoles.includes(user.role);
    },
    [user]
  );

  const value = useMemo(
    () => ({
      token,
      user,
      role: user?.role || null,
      isAuthenticated: Boolean(token && user),
      isLoading,
      login,
      register,
      logout,
      hasRole,
    }),
    [token, user, isLoading, login, register, logout, hasRole]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
