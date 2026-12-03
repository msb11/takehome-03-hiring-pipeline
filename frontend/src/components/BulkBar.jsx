import { useState } from 'react';
import { bulkAdvance, bulkReject } from '../api/api.js';
import BulkResultsModal from './BulkResultsModal.jsx';
import { ConfirmDialog } from './Modal.jsx';

const MAX_REASON_LENGTH = 1000;

export default function BulkBar({ selectedIds = [], onClear, onDone }) {
  const [confirmMode, setConfirmMode] = useState(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState('');
  const [bulkResult, setBulkResult] = useState(null);

  if (selectedIds.length === 0 && !bulkResult) return null;

  function openConfirm(mode) {
    setReason('');
    setDialogError('');
    setConfirmMode(mode);
  }

  async function handleConfirm() {
    setDialogError('');
    setBusy(true);
    try {
      const res =
        confirmMode === 'reject'
          ? await bulkReject(selectedIds, reason)
          : await bulkAdvance(selectedIds);
      setConfirmMode(null);
      setBulkResult(res);
    } catch (err) {
      setDialogError(err?.message || 'Unable to complete bulk action.');
    } finally {
      setBusy(false);
    }
  }

  function handleResultsClose() {
    setBulkResult(null);
    onDone?.();
  }

  return (
    <>
      {selectedIds.length > 0 && (
        <div className="sticky bottom-4 z-30 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-300 bg-white px-4 py-3 shadow-lg">
          <p aria-live="polite" className="text-sm font-medium text-slate-900">
            {selectedIds.length} selected
          </p>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openConfirm('advance')}
              className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
            >
              Advance selected
            </button>
            <button
              type="button"
              onClick={() => openConfirm('reject')}
              className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100"
            >
              Reject selected
            </button>
            <button
              type="button"
              onClick={onClear}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Clear
            </button>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmMode !== null}
        title={
          confirmMode === 'reject'
            ? 'Reject selected applications'
            : 'Advance selected applications'
        }
        message={
          confirmMode === 'reject'
            ? `Reject ${selectedIds.length} selected application(s)? Each candidate can still be reinstated individually later.`
            : `Advance ${selectedIds.length} selected application(s) by one stage? Any candidate that cannot advance will be listed in the report.`
        }
        confirmLabel={
          confirmMode === 'reject'
            ? `Reject ${selectedIds.length}`
            : `Advance ${selectedIds.length}`
        }
        danger={confirmMode === 'reject'}
        busy={busy}
        onConfirm={handleConfirm}
        onCancel={() => setConfirmMode(null)}
      >
        {dialogError && (
          <div
            role="alert"
            className="mb-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800"
          >
            {dialogError}
          </div>
        )}

        {confirmMode === 'reject' && (
          <div>
            <div className="flex items-center justify-between">
              <label htmlFor="bulk-reject-reason" className="text-xs font-medium text-slate-700">
                Rejection reason (optional)
              </label>
              <span className="text-xs tabular-nums text-slate-600">
                {reason.length} / {MAX_REASON_LENGTH}
              </span>
            </div>
            <textarea
              id="bulk-reject-reason"
              rows={3}
              maxLength={MAX_REASON_LENGTH}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="mt-1 block w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900"
            />
          </div>
        )}
      </ConfirmDialog>

      <BulkResultsModal
        open={Boolean(bulkResult)}
        result={bulkResult}
        onClose={handleResultsClose}
      />
    </>
  );
}