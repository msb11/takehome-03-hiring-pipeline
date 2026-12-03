import { useCallback, useEffect, useRef, useState } from 'react';

export function useAsync(fn, deps) {
  const fnRef = useRef(fn);
  fnRef.current = fn;

  const requestIdRef = useRef(0);
  const [reloadTick, setReloadTick] = useState(0);
  const [state, setState] = useState({ data: null, error: null, loading: true });

  const reload = useCallback(() => {
    setReloadTick((tick) => tick + 1);
  }, []);

  useEffect(() => {
    const requestId = ++requestIdRef.current;
    const controller = new AbortController();

    setState((prev) => ({ data: prev.data, error: null, loading: true }));

    Promise.resolve()
      .then(() => fnRef.current(controller.signal))
      .then((data) => {
        if (requestId !== requestIdRef.current || controller.signal.aborted) return;
        setState({ data, error: null, loading: false });
      })
      .catch((error) => {
        if (error?.name === 'AbortError' || requestId !== requestIdRef.current || controller.signal.aborted) {
          return;
        }
        setState((prev) => ({ data: prev.data, error, loading: false }));
      });

    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, reloadTick]);

  return { ...state, reload };
}