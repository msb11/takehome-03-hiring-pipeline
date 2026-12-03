import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { archiveOpening, getOpening, restoreOpening } from '../api/api.js';
import ApplicationsList from '../components/ApplicationsList.jsx';
import { ConfirmDialog } from '../components/Modal.jsx';
import OpeningFormModal from '../components/OpeningFormModal.jsx';
import { ErrorBlock, LoadingBlock } from '../components/States.jsx';
import { useAlertCount } from '../context/AlertCountContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { useAsync } from '../hooks/useAsync.js';
import { formatDate } from '../lib/format.js';
import { STAGE_LABELS, STAGE_STYLES, STAGES } from '../lib/stages.js';

export default function OpeningDetail() {
  const { id } = useParams();
  const toast = useToast();
  const { refresh: refreshAlertCount } = useAlertCount();

  const [editOpen, setEditOpen] = useState(false);
  const [confirmType, setConfirmType] = useState(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const { data, error, loading, reload } = useAsync(
    (signal) => getOpening(id, { signal }),
    [id],
  );

  const opening = data?.opening || null;

  useEffect(() => {
    document.title = opening ? `${opening.title} · Meridian` : 'Opening detail · Meridian';
  }, [opening]);

  if (loading && !opening) {
    return (
      <div className="space-y-4">
        <Link to="/openings" className="text-sm font-medium text-slate-600 hover:text-slate-900">
          ← Job Openings
        </Link>
        <LoadingBlock label="Loading job opening..." />
      </div>
    );
  }

  if (error && !opening) {
    return (
      <div className="space-y-4">
        <Link to="/openings" className="text-sm font-medium text-slate-600 hover:text-slate-900">
          ← Job Openings
        </Link>
        <ErrorBlock error={error} onRetry={reload} />
      </div>
    );
  }

  if (!opening) return null;

  const isArchived = Boolean(opening.archivedAt);
  const canAdd = opening.status === 'OPEN' && !isArchived;
  const addDisabledReason = isArchived
    ? 'Restore this opening before adding applications.'
    : opening.status !== 'OPEN'
      ? 'Reopen this position before adding applications.'
      : '';

  function handleEdited() {
    setEditOpen(false);
    toast.success('Job opening updated.');
    reload();
  }

  async function handleConfirmArchiveRestore() {
    if (!confirmType) return;
    setConfirmBusy(true);
    try {
      if (confirmType === 'archive') {
        await archiveOpening(opening.id);
        toast.success(`Archived ${opening.title}.`);
      } else {
        await restoreOpening(opening.id);
        toast.success(`Restored ${opening.title}.`);
      }
      setConfirmType(null);
      reload();
      refreshAlertCount();
    } catch (err) {
      setConfirmType(null);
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
      <div>
        <Link to="/openings" className="text-sm font-medium text-slate-600 hover:text-slate-900">
          ← Job Openings
        </Link>

        <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
                {opening.title}
              </h1>
              {opening.status === 'OPEN' ? (
                <span className="inline-flex rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                  Open
                </span>
              ) : (
                <span className="inline-flex rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                  Closed
                </span>
              )}
              {isArchived && (
                <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                  Archived
                </span>
              )}
            </div>

            <p className="mt-1 text-sm text-slate-600">
              {opening.department}
              {opening.createdBy?.name && ` · Created by ${opening.createdBy.name}`}
              {` · ${formatDate(opening.createdAt)}`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setEditOpen(true)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Edit
            </button>
            {isArchived ? (
              <button
                type="button"
                onClick={() => setConfirmType('restore')}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Restore
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmType('archive')}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Archive
              </button>
            )}
          </div>
        </div>

        {opening.description && (
          <p className="mt-3 whitespace-pre-wrap rounded-xl border border-slate-200/80 bg-white p-4 text-sm text-slate-700 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
            {opening.description}
          </p>
        )}
      </div>

      <section aria-label="Stage counts" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {STAGES.map((stage) => (
          <div
            key={stage}
            className="rounded-xl border border-slate-200/80 bg-white p-3.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
          >
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
              <span
                className={`h-2 w-2 rounded-full ${STAGE_STYLES[stage]?.dot || 'bg-slate-500'}`}
                aria-hidden="true"
              />
              <span>{STAGE_LABELS[stage]}</span>
            </div>
            <p className="mt-1.5 text-xl font-semibold tabular-nums text-slate-900">
              {opening.counts?.byStage?.[stage] ?? 0}
            </p>
          </div>
        ))}
      </section>

      <ApplicationsList
        pinnedOpening={opening}
        canAdd={canAdd}
        addDisabledReason={addDisabledReason}
      />

      <OpeningFormModal
        open={editOpen}
        mode="edit"
        opening={opening}
        onClose={() => setEditOpen(false)}
        onSaved={handleEdited}
      />

      <ConfirmDialog
        open={confirmType !== null}
        title={confirmType === 'archive' ? 'Archive job opening' : 'Restore job opening'}
        message={
          confirmType === 'archive'
            ? `Archive ${opening.title}? Existing applications are kept and remain viewable.`
            : `Restore ${opening.title} from archive?`
        }
        confirmLabel={confirmType === 'archive' ? 'Archive' : 'Restore'}
        busy={confirmBusy}
        onConfirm={handleConfirmArchiveRestore}
        onCancel={() => setConfirmType(null)}
      />
    </div>
  );
}