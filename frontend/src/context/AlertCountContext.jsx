import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { getAlertCount } from '../api/api.js';
import { isRecruiter } from '../lib/roles.js';
import { useAuth } from './AuthContext.jsx';

const AlertCountContext = createContext({ count: null, refresh: () => {} });

export function AlertCountProvider({ children }) {
  const { user } = useAuth();
  const location = useLocation();
  const recruiter = isRecruiter(user);
  const [count, setCount] = useState(null);
  const abortRef = useRef(null);

  const refresh = useCallback(() => {
    if (!recruiter) {
      setCount(null);
      return;
    }

    if (abortRef.current) abortRef.current.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    getAlertCount({ signal: controller.signal })
      .then((res) => {
        if (controller.signal.aborted) return;
        setCount(typeof res?.count === 'number' ? res.count : null);
      })
      .catch((err) => {
        if (err?.name === 'AbortError' || controller.signal.aborted) return;
        setCount(null);
      });
  }, [recruiter]);

  useEffect(() => {
    if (!recruiter) {
      setCount(null);
      return undefined;
    }
    refresh();
    return undefined;
  }, [recruiter, location.pathname, refresh]);

  useEffect(() => {
    if (!recruiter) return undefined;

    const intervalId = setInterval(() => {
      if (document.visibilityState === 'visible') refresh();
    }, 60000);

    const onFocus = () => refresh();
    window.addEventListener('focus', onFocus);

    return () => {
      clearInterval(intervalId);
      window.removeEventListener('focus', onFocus);
      if (abortRef.current) abortRef.current.abort();
    };
  }, [recruiter, refresh]);

  const value = useMemo(() => ({ count, refresh }), [count, refresh]);

  return <AlertCountContext.Provider value={value}>{children}</AlertCountContext.Provider>;
}

export function useAlertCount() {
  return useContext(AlertCountContext);
}