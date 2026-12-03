import { useEffect, useState } from 'react';
import { listSources } from '../api/api.js';
import { useDebouncedValue } from '../hooks/useDebouncedValue.js';
import { ARCHIVED_MODES, PAGE_SIZES, SORTS, SOURCE_SUGGESTIONS } from '../lib/query.js';
import { STAGE_LABELS, STAGES } from '../lib/stages.js';
import Icon from './Icon.jsx';

export default function ApplicationFilters({
  filters,
  onUpdate,
  onClear,
  openings,
  showArchivedFilter,
}) {
  const [searchInput, setSearchInput] = useState(filters.q);
  const debouncedSearch = useDebouncedValue(searchInput, 300);
  const [sourceOptions, setSourceOptions] = useState(SOURCE_SUGGESTIONS);

  useEffect(() => {
    setSearchInput(filters.q);
  }, [filters.q]);

  useEffect(() => {
    if (debouncedSearch !== filters.q) {
      onUpdate({ q: debouncedSearch });
    }
  }, [debouncedSearch, filters.q, onUpdate]);

  useEffect(() => {
    const controller = new AbortController();
    const query =
      filters.archived === 'include' || filters.archived === 'only'
        ? { archived: filters.archived }
        : {};

    listSources(query, { signal: controller.signal })
      .then((res) => {
        if (controller.signal.aborted) return;
        const items = Array.isArray(res?.data) ? res.data.filter(Boolean) : [];
        setSourceOptions(items.length > 0 ? items : SOURCE_SUGGESTIONS);
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setSourceOptions(SOURCE_SUGGESTIONS);
      });

    return () => controller.abort();
  }, [filters.archived]);

  function toggleStage(stage) {
    const exists = filters.stage.includes(stage);
    const next = exists
      ? filters.stage.filter((item) => item !== stage)
      : [...filters.stage, stage];
    onUpdate({ stage: next });
  }

  const hasActiveFilters =
    Boolean(filters.q) ||
    Boolean(filters.jobOpeningId) ||
    filters.stage.length > 0 ||
    Boolean(filters.source) ||
    filters.archived !== 'exclude';

  return (
    <section
      aria-label="Filter applications"
      className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="sm:col-span-2">
          <label htmlFor="filter-q" className="block text-xs font-medium text-slate-600">
            Search candidate
          </label>
          <div className="relative mt-1">
            <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-slate-500">
              <Icon name="search" className="h-4 w-4" />
            </span>
            <input
              id="filter-q"
              type="search"
              placeholder="Name or email..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="block w-full rounded-lg border border-slate-200 py-1.5 pl-9 pr-3 text-sm text-slate-900"
            />
          </div>
        </div>

        {Array.isArray(openings) && (
          <div>
            <label htmlFor="filter-opening" className="block text-xs font-medium text-slate-600">
              Job opening
            </label>
            <select
              id="filter-opening"
              value={filters.jobOpeningId}
              onChange={(e) => onUpdate({ jobOpeningId: e.target.value })}
              className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-900"
            >
              <option value="">All openings</option>
              {openings.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.title}
                  {o.archivedAt ? ' (Archived)' : ''}
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label htmlFor="filter-source" className="block text-xs font-medium text-slate-600">
            Source
          </label>
          <input
            id="filter-source"
            type="text"
            list="filter-source-options"
            placeholder="Any source"
            value={filters.source}
            onChange={(e) => onUpdate({ source: e.target.value })}
            className="mt-1 block w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-900"
          />
          <datalist id="filter-source-options">
            {sourceOptions.map((item) => (
              <option key={item} value={item} />
            ))}
          </datalist>
        </div>

        {showArchivedFilter && (
          <div>
            <label htmlFor="filter-archived" className="block text-xs font-medium text-slate-600">
              Archived openings
            </label>
            <select
              id="filter-archived"
              value={filters.archived}
              onChange={(e) => onUpdate({ archived: e.target.value })}
              className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-900"
            >
              {ARCHIVED_MODES.map((mode) => (
                <option key={mode.value} value={mode.value}>
                  {mode.label}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by stage">
          {STAGES.map((stage) => {
            const active = filters.stage.includes(stage);
            return (
              <button
                key={stage}
                type="button"
                aria-pressed={active}
                onClick={() => toggleStage(stage)}
                className={
                  active
                    ? 'rounded-full bg-slate-900 px-2.5 py-1 text-xs font-medium text-white'
                    : 'rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100'
                }
              >
                {STAGE_LABELS[stage]}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="filter-sort" className="sr-only">
            Sort by
          </label>
          <select
            id="filter-sort"
            value={filters.sort}
            onChange={(e) => onUpdate({ sort: e.target.value })}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700"
          >
            {SORTS.map((s) => (
              <option key={s.value} value={s.value}>
                Sort: {s.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => onUpdate({ order: filters.order === 'asc' ? 'desc' : 'asc' })}
            aria-label={`Sort direction: ${filters.order === 'asc' ? 'ascending' : 'descending'}`}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            {filters.order === 'asc' ? 'Asc' : 'Desc'}
          </button>

          <label htmlFor="filter-pagesize" className="sr-only">
            Rows per page
          </label>
          <select
            id="filter-pagesize"
            value={filters.pageSize}
            onChange={(e) => onUpdate({ pageSize: Number(e.target.value) })}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700"
          >
            {PAGE_SIZES.map((size) => (
              <option key={size} value={size}>
                {size} / page
              </option>
            ))}
          </select>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={onClear}
              className="rounded-lg px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            >
              Clear filters
            </button>
          )}
        </div>
      </div>
    </section>
  );
}