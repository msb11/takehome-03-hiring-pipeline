import { Link } from 'react-router-dom';
import { daysSince, formatDate, formatDateTime, relativeTime } from '../lib/format.js';
import { isActiveStage, isStalledHint } from '../lib/stages.js';
import Icon from './Icon.jsx';
import StageBadge from './StageBadge.jsx';

const SORT_COLUMNS = [
  { key: 'stage', label: 'Stage', defaultOrder: 'asc' },
  { key: 'applied', label: 'Applied', defaultOrder: 'desc' },
  { key: 'updated', label: 'Updated', defaultOrder: 'desc' },
];

export default function ApplicationsTable({
  rows,
  sort,
  order,
  onSortChange,
  loading = false,
  selectable = false,
  selectedIds = [],
  onToggleRow,
  onToggleAll,
}) {
  const selectedSet = new Set(selectedIds);
  const allSelected = rows.length > 0 && rows.every((r) => selectedSet.has(r.id));

  function handleSortClick(col) {
    if (sort === col.key) {
      onSortChange({ sort: col.key, order: order === 'asc' ? 'desc' : 'asc' });
    } else {
      onSortChange({ sort: col.key, order: col.defaultOrder });
    }
  }

  function ariaSortFor(key) {
    if (sort !== key) return 'none';
    return order === 'asc' ? 'ascending' : 'descending';
  }

  function renderDays(row) {
    if (!isActiveStage(row.stage)) return <span className="text-slate-500">-</span>;
    const days = daysSince(row.stageEnteredAt);
    const stalled = isStalledHint(row);
    if (stalled) {
      return (
        <span className="inline-flex items-center gap-1 font-medium text-amber-800">
          <span className="tabular-nums">{days}d</span>
          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800">
            Stalled
          </span>
        </span>
      );
    }
    return <span className="tabular-nums text-slate-700">{days}d</span>;
  }

  function renderOpening(row) {
    const opening = row.jobOpening;
    if (!opening) return <span className="text-slate-500">-</span>;
    return (
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="font-medium text-slate-800">{opening.title}</span>
        {opening.archivedAt && (
          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">
            Archived
          </span>
        )}
      </div>
    );
  }

  return (
    <div className={loading ? 'opacity-60 transition-opacity' : ''}>
      {/* Stacked cards below sm (F17) */}
      <div className="divide-y divide-slate-200/80 sm:hidden">
        {rows.map((row) => (
          <article key={row.id} className="p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                {selectable && (
                  <input
                    type="checkbox"
                    checked={selectedSet.has(row.id)}
                    onChange={() => onToggleRow?.(row.id)}
                    aria-label={`Select ${row.candidateName}`}
                    className="mt-1 h-4 w-4 rounded border-slate-300"
                  />
                )}
                <div>
                  <Link
                    to={`/applications/${row.id}`}
                    className="font-medium text-slate-900 underline-offset-2 hover:underline"
                  >
                    {row.candidateName}
                  </Link>
                  <p className="text-xs text-slate-600">{row.candidateEmail}</p>
                </div>
              </div>
              <StageBadge stage={row.stage} />
            </div>

            <div className="mt-2.5 text-xs text-slate-600">{renderOpening(row)}</div>

            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
              <span>Source: {row.source}</span>
              <span>In stage: {renderDays(row)}</span>
              <span>Applied {formatDate(row.createdAt)}</span>
            </div>
          </article>
        ))}
      </div>

      {/* Dense table on sm and above */}
      <div className="hidden overflow-x-auto sm:block">
        <table className="min-w-full divide-y divide-slate-200/80 text-left text-sm">
          <caption className="sr-only">Applications</caption>
          <thead className="bg-slate-50/80 text-xs font-semibold uppercase tracking-wide text-slate-600">
            <tr>
              {selectable && (
                <th scope="col" className="w-10 px-4 py-3">
                  <input
                    type="checkbox"
                    checked={allSelected}
                    onChange={() => onToggleAll?.()}
                    aria-label="Select all applications on this page"
                    className="h-4 w-4 rounded border-slate-300"
                  />
                </th>
              )}
              <th scope="col" className="px-4 py-3">
                Candidate
              </th>
              <th scope="col" className="px-4 py-3">
                Opening
              </th>
              <th scope="col" className="px-4 py-3">
                Source
              </th>
              {SORT_COLUMNS.filter((c) => c.key === 'stage').map((col) => (
                <th key={col.key} scope="col" aria-sort={ariaSortFor(col.key)} className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() => handleSortClick(col)}
                    className="inline-flex items-center gap-1 uppercase hover:text-slate-900"
                  >
                    <span>{col.label}</span>
                    <Icon name="chevrons" className="h-3.5 w-3.5" />
                  </button>
                </th>
              ))}
              <th scope="col" className="px-4 py-3 text-right">
                Days in stage
              </th>
              {SORT_COLUMNS.filter((c) => c.key !== 'stage').map((col) => (
                <th key={col.key} scope="col" aria-sort={ariaSortFor(col.key)} className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() => handleSortClick(col)}
                    className="inline-flex items-center gap-1 uppercase hover:text-slate-900"
                  >
                    <span>{col.label}</span>
                    <Icon name="chevrons" className="h-3.5 w-3.5" />
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/80 bg-white">
            {rows.map((row) => (
              <tr key={row.id} className="hover:bg-slate-50/70">
                {selectable && (
                  <td className="px-4 py-3">
                    <input
                      type="checkbox"
                      checked={selectedSet.has(row.id)}
                      onChange={() => onToggleRow?.(row.id)}
                      aria-label={`Select ${row.candidateName}`}
                      className="h-4 w-4 rounded border-slate-300"
                    />
                  </td>
                )}
                <td className="px-4 py-3">
                  <Link
                    to={`/applications/${row.id}`}
                    className="font-medium text-slate-900 underline-offset-2 hover:underline"
                  >
                    {row.candidateName}
                  </Link>
                  <div className="text-xs text-slate-600">{row.candidateEmail}</div>
                </td>
                <td className="px-4 py-3">{renderOpening(row)}</td>
                <td className="px-4 py-3 text-slate-700">{row.source}</td>
                <td className="px-4 py-3">
                  <StageBadge stage={row.stage} />
                </td>
                <td className="px-4 py-3 text-right">{renderDays(row)}</td>
                <td className="px-4 py-3 text-slate-700">{formatDate(row.createdAt)}</td>
                <td className="px-4 py-3 text-slate-600" title={formatDateTime(row.updatedAt)}>
                  {relativeTime(row.updatedAt)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}