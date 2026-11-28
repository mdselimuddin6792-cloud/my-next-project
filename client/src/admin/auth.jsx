import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';

const AdminAuthContext = createContext(null);

export function AdminAuthProvider({ children }) {
  // undefined = session still being checked, null = signed out, object = signed in
  const [admin, setAdmin] = useState(undefined);

  const refresh = useCallback(async () => {
    try {
      const data = await api.get('/api/admin/me');
      setAdmin(data.admin || null);
    } catch {
      setAdmin(null);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const login = useCallback(async (username, password) => {
    const data = await api.post('/api/admin/login', { username, password });
    setAdmin(data.admin || null);
    return data.admin;
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.post('/api/admin/logout');
    } catch {
      /* the cookie is cleared client side as well */
    }
    setAdmin(null);
  }, []);

  const value = useMemo(
    () => ({ admin, loading: admin === undefined, login, logout, refresh }),
    [admin, login, logout, refresh],
  );

  return <AdminAuthContext.Provider value={value}>{children}</AdminAuthContext.Provider>;
}

export function useAdminAuth() {
  const context = useContext(AdminAuthContext);
  if (!context) throw new Error('useAdminAuth must be used inside AdminAuthProvider');
  return context;
}
