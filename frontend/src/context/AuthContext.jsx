import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { getMe, login as apiLogin } from '../api/api.js';
import { clearToken, getToken, setToken, setUnauthorizedHandler } from '../api/client.js';
import { useToast } from './ToastContext.jsx';

export const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const toast = useToast();
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(() => Boolean(getToken()));
  const [bootError, setBootError] = useState(null);
  const [bootTick, setBootTick] = useState(0);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setUser(null);
      setBootError(null);
      setLoading(false);
      toast.error('Your session expired. Please sign in again.');
    });

    return () => setUnauthorizedHandler(null);
  }, [toast]);

  useEffect(() => {
    if (!getToken()) {
      setUser(null);
      setBootError(null);
      setLoading(false);
      return undefined;
    }

    const controller = new AbortController();
    setLoading(true);
    setBootError(null);

    getMe({ signal: controller.signal })
      .then((res) => {
        if (controller.signal.aborted) return;
        setUser(res.user);
        setLoading(false);
      })
      .catch((err) => {
        // Ignore StrictMode cleanup aborts so dev remounts do not wipe state.
        if (err?.name === 'AbortError' || controller.signal.aborted) return;
        if (err?.status === 401) {
          setUser(null);
          setBootError(null);
          setLoading(false);
          return;
        }
        // Keep the token on non-401 boot errors (cold start / network) so the user can retry.
        setBootError(err);
        setLoading(false);
      });

    return () => controller.abort();
  }, [bootTick]);

  const retryBoot = useCallback(() => {
    setBootTick((tick) => tick + 1);
  }, []);

  const signIn = useCallback(async (email, password) => {
    const res = await apiLogin(email, password);
    setToken(res.token);
    setUser(res.user);
    setBootError(null);
    setLoading(false);
    return res.user;
  }, []);

  const signOut = useCallback(() => {
    clearToken();
    setUser(null);
    setBootError(null);
    setLoading(false);
  }, []);

  const value = useMemo(
    () => ({ user, loading, bootError, retryBoot, signIn, signOut }),
    [user, loading, bootError, retryBoot, signIn, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}