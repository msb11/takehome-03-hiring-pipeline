import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { parseFilters, toSearchParams } from '../lib/query.js';

export function useListFilters() {
  const [searchParams, setSearchParams] = useSearchParams();

  const filters = useMemo(() => parseFilters(searchParams), [searchParams]);

  const update = useCallback(
    (patch) => {
      const current = parseFilters(searchParams);
      const next = {
        ...current,
        ...patch,
        page: patch.page !== undefined ? patch.page : 1,
      };
      setSearchParams(toSearchParams(next), { replace: true });
    },
    [searchParams, setSearchParams],
  );

  const setPage = useCallback(
    (page) => {
      const current = parseFilters(searchParams);
      const next = { ...current, page };
      setSearchParams(toSearchParams(next), { replace: false });
    },
    [searchParams, setSearchParams],
  );

  const clear = useCallback(() => {
    setSearchParams(new URLSearchParams(), { replace: true });
  }, [setSearchParams]);

  return { filters, update, setPage, clear };
}