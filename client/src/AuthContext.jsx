import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from './api.js';

const AuthContext = createContext();
export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('user'));
    } catch {
      return null;
    }
  });
  const [authLoading, setAuthLoading] = useState(() => Boolean(localStorage.getItem('token')));

  const persistUser = useCallback((nextUser) => {
    if (nextUser) {
      localStorage.setItem('user', JSON.stringify(nextUser));
    } else {
      localStorage.removeItem('user');
    }
    setUser(nextUser);
  }, []);

  const login = useCallback(
    ({ token, user: nextUser }) => {
      if (token) localStorage.setItem('token', token);
      persistUser(nextUser);
    },
    [persistUser]
  );

  const logout = useCallback(async () => {
    const token = localStorage.getItem('token');
    localStorage.removeItem('token');
    persistUser(null);
    if (token) {
      fetch('/api/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
    }
  }, [persistUser]);

  const refreshUser = useCallback(async () => {
    const token = localStorage.getItem('token');
    if (!token) {
      persistUser(null);
      setAuthLoading(false);
      return null;
    }
    try {
      const data = await api('/auth/me');
      persistUser(data.user);
      return data.user;
    } catch (err) {
      if (err.status === 401 || err.status === 403) {
        localStorage.removeItem('token');
        persistUser(null);
      }
      return null;
    } finally {
      setAuthLoading(false);
    }
  }, [persistUser]);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  return (
    <AuthContext.Provider
      value={{ user, authLoading, login, logout, refreshUser, updateUser: persistUser }}
    >
      {children}
    </AuthContext.Provider>
  );
}
