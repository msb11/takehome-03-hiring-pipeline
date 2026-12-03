import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { archiveOpening, listOpenings, restoreOpening } from '../api/api.js';
import Icon from '../components/Icon.jsx';
import { ConfirmDialog } from '../components/Modal.jsx';
import OpeningFormModal from '../components/OpeningFormModal.jsx';
import { EmptyState, ErrorBlock, LoadingBlock } from '../components/States.jsx';
import { useAlertCount } from '../context/AlertCountContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { useAsync } from '../hooks/useAsync.js';
import { formatDate } from '../lib/format.js';
import { ARCHIVED_MODES } from '../lib/query.js';

export default function Openings() {
  const toast = useToast();
  const { refresh: refreshAlertCount } = useAlertCount();

  const [archived, setArchived] = useState('exclude');
  const [statusFilter, setStatusFilter] = useState('');
  const [formState, setFormState] = useState({ open: false, mode: 'create', opening: null });
  const [confirmTarget, setConfirmTarget] = useState(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  useEffect(() => {
    document.title = 'Job Openings · Meridian';
  }, []);

  const { data, error, loading, reload } = useAsync(
    (signal) =>
      listOpenings(
        {
          archived,
          status: statusFilter || undefined,
        },
        { signal },
      ),
    [archived, statusFilter],
  );

  const openings = data?.data || [];

  function handleSaved() {
    const wasEdit = formState.mode === 'edit';
    setFormState({ open: false, mode: 'create', opening: null });
    toast.success(wasEdit ? 'Job opening updated.' : 'Job opening created.');
    reload();
  }

  async function handleConfirmAction() {
    if (!confirmTarget) return;
    const { type, opening } = confirmTarget;
    setConfirmBusy(true);

    try {
      if (type === 'archive') {
        await archiveOpening(opening.id);
        toast.success(`Archived ${opening.title}.`);
      } else {
        await restoreOpening(opening.id);
        toast.success(`Restored ${opening.title}.`);
      }
      setConfirmTarget(null);
      reload();
      refreshAlertCount();
    } catch (err) {
      setConfirmTarget(null);
      if (err?.code === 'ALREADY_ARCHIVED' || err?.code === 'NOT_ARCHIVED') {
        toast.info(err.message);
        reload();
        refreshAlertCount();
      } else {
        toast.error(err?.message || 'Unable to update opening.');
      }
    } finally {
      setConfirmBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Job Openings</h1>
          <p className="mt-1 text-sm text-slate-600">
            Manage open positions, close hiring, or archive inactive roles.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setFormState({ open: true, mode: 'create', opening: null })}
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-slate-800"
        >
          <Icon name="plus" className="h-4 w-4" />
          <span>New opening</span>
        </button>
      </div>

      <section
        aria-label="Filter job openings"
        className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
      >
        <div>
          <label htmlFor="openings-archived" className="block text-xs font-medium text-slate-600">
            Archive view
          </label>
          <select
            id="openings-archived"
            value={archived}
            onChange={(e) => setArchived(e.target.value)}
            className="mt-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-900"
          >
            {ARCHIVED_MODES.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="openings-status" className="block text-xs font-medium text-slate-600">
            Status
          </label>
          <select
            id="openings-status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="mt-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-900"
          >
            <option value="">All statuses</option>
            <option value="OPEN">Open</option>
            <option value="CLOSED">Closed</option>
          </select>
        </div>
      </section>

      {loading && !data ? (
        <LoadingBlock label="Loading job openings..." />
      ) : error && !data ? (
        <ErrorBlock error={error} onRetry={reload} />
      ) : openings.length === 0 ? (
        <EmptyState
          title="No job openings found"
          action={
            <button
              type="button"
              onClick={() => setFormState({ open: true, mode: 'create', opening: null })}
              className="rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-slate-800"
            >
              New opening
            </button>
          }
        >
          No openings match the current archive and status filters.
        </EmptyState>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200/80 text-left text-sm">
              <caption className="sr-only">Job openings</caption>
              <thead className="bg-slate-50/80 text-xs font-semibold uppercase tracking-wide text-slate-600">
                <tr>
                  <th scope="col" className="px-4 py-3">
                    Title
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Department
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Status
                  </th>
                  <th scope="col" className="px-4 py-3 text-right">
                    Active
                  </th>
                  <th scope="col" className="px-4 py-3 text-right">
                    Total
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Created
                  </th>
                  <th scope="col" className="px-4 py-3 text-right">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 bg-white">
                {openings.map((opening) => (
                  <tr key={opening.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Link
                          to={`/openings/${opening.id}`}
                          className="font-medium text-slate-900 underline-offset-2 hover:underline"
                        >
                          {opening.title}
                        </Link>
                        {opening.archivedAt && (
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">
                            Archived
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-700">{opening.department}</td>
                    <td className="px-4 py-3">
                      {opening.status === 'OPEN' ? (
                        <span className="inline-flex rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                          Open
                        </span>
                      ) : (
                        <span className="inline-flex rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                          Closed
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-medium tabular-nums text-slate-900">
                      {opening.counts?.active ?? 0}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-700">
                      {opening.counts?.total ?? 0}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{formatDate(opening.createdAt)}</td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setFormState({ open: true, mode: 'edit', opening })
                          }
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          Edit
                        </button>
                        {opening.archivedAt ? (
                          <button
                            type="button"
                            onClick={() => setConfirmTarget({ type: 'restore', opening })}
                            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            Restore
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmTarget({ type: 'archive', opening })}
                            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            Archive
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <OpeningFormModal
        open={formState.open}
        mode={formState.mode}
        opening={formState.opening}
        onClose={() => setFormState({ open: false, mode: 'create', opening: null })}
        onSaved={handleSaved}
      />

      <ConfirmDialog
        open={Boolean(confirmTarget)}
        title={confirmTarget?.type === 'archive' ? 'Archive job opening' : 'Restore job opening'}
        message={
          confirmTarget?.type === 'archive'
            ? `Archive ${confirmTarget.opening.title}? Existing applications are kept and remain accessible when viewing archived openings.`
            : confirmTarget
              ? `Restore ${confirmTarget.opening.title} so it appears in active opening lists again?`
              : ''
        }
        confirmLabel={confirmTarget?.type === 'archive' ? 'Archive' : 'Restore'}
        busy={confirmBusy}
        onConfirm={handleConfirmAction}
        onCancel={() => setConfirmTarget(null)}
      />
    </div>
  );
}