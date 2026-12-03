import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  advanceApplication,
  moveApplication,
  reinstateApplication,
  rejectApplication,
} from '../api/api.js';
import { useToast } from '../context/ToastContext.jsx';
import { nextStage, STAGE_LABELS, STAGES } from '../lib/stages.js';
import { ConfirmDialog } from './Modal.jsx';
import { Spinner } from './States.jsx';

const MAX_REASON_LENGTH = 1000;

export default function StageActions({ application, onChanged }) {
  const toast = useToast();
  const next = nextStage(application.stage);

  const otherStages = useMemo(
    () => STAGES.filter((stage) => stage !== application.stage),
    [application.stage],
  );

  const [targetStage, setTargetStage] = useState(() => next || otherStages[0] || '');
  const [busyAction, setBusyAction] = useState(null);
  const [refusal, setRefusal] = useState(null);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectFieldError, setRejectFieldError] = useState('');

  useEffect(() => {
    setTargetStage(next || otherStages[0] || '');
    setRefusal(null);
  }, [application.id, application.stage, next, otherStages]);

  function handleActionError(err) {
    if (err?.code === 'STAGE_CONFLICT') {
      setRefusal({
        message: err.message || 'Someone else updated this application. Refreshing latest state.',
        activeApplicationId: null,
      });
      onChanged?.();
      return;
    }

    if (err?.code === 'ACTIVE_APPLICATION_EXISTS') {
      setRefusal({
        message: err.message,
        activeApplicationId: err?.details?.activeApplicationId || null,
      });
      return;
    }

    setRefusal({
      message: err?.message || 'Unable to update application stage.',
      activeApplicationId: null,
    });
  }

  async function handleAdvance() {
    setRefusal(null);
    setBusyAction('advance');
    try {
      const res = await advanceApplication(application.id);
      const stage = res?.application?.stage;
      toast.success(`Advanced to ${STAGE_LABELS[stage] || stage}.`);
      onChanged?.();
    } catch (err) {
      handleActionError(err);
    } finally {
      setBusyAction(null);
    }
  }

  async function handleMove(event) {
    event.preventDefault();
    if (!targetStage) return;
    setRefusal(null);
    setBusyAction('move');
    try {
      const res = await moveApplication(application.id, targetStage);
      const stage = res?.application?.stage;
      toast.success(`Moved to ${STAGE_LABELS[stage] || stage}.`);
      onChanged?.();
    } catch (err) {
      handleActionError(err);
    } finally {
      setBusyAction(null);
    }
  }

  async function handleReinstate() {
    setRefusal(null);
    setBusyAction('reinstate');
    try {
      const res = await reinstateApplication(application.id);
      const stage = res?.application?.stage;
      toast.success(`Reinstated to ${STAGE_LABELS[stage] || stage}.`);
      onChanged?.();
    } catch (err) {
      handleActionError(err);
    } finally {
      setBusyAction(null);
    }
  }

  function openRejectDialog() {
    setRejectReason('');
    setRejectFieldError('');
    setRefusal(null);
    setRejectOpen(true);
  }

  async function handleRejectConfirm() {
    setRejectFieldError('');
    setBusyAction('reject');
    try {
      const res = await rejectApplication(application.id, rejectReason);
      const stage = res?.application?.stage;
      setRejectOpen(false);
      toast.success(`Updated stage to ${STAGE_LABELS[stage] || stage}.`);
      onChanged?.();
    } catch (err) {
      if (err?.code === 'VALIDATION_ERROR' && err?.details?.field === 'reason') {
        setRejectFieldError(err.message);
      } else {
        setRejectOpen(false);
        handleActionError(err);
      }
    } finally {
      setBusyAction(null);
    }
  }

  const isRejected = application.stage === 'REJECTED';
  const busy = busyAction !== null;
  const reinstateLabel = application.rejectedFromStage
    ? `Reinstate to ${STAGE_LABELS[application.rejectedFromStage] || application.rejectedFromStage}`
    : 'Reinstate';

  return (
    <section
      aria-label="Pipeline stage actions"
      className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {next && (
            <button
              type="button"
              disabled={busy}
              onClick={handleAdvance}
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busyAction === 'advance' && <Spinner className="h-4 w-4 text-white" />}
              <span>Advance to {STAGE_LABELS[next]}</span>
            </button>
          )}

          {isRejected && (
            <button
              type="button"
              disabled={busy}
              onClick={handleReinstate}
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busyAction === 'reinstate' && <Spinner className="h-4 w-4 text-white" />}
              <span>{reinstateLabel}</span>
            </button>
          )}

          <form onSubmit={handleMove} className="flex flex-wrap items-center gap-2">
            <label htmlFor="move-to-stage" className="text-xs font-medium text-slate-600">
              Move to stage
            </label>
            <select
              id="move-to-stage"
              disabled={busy}
              value={targetStage}
              onChange={(e) => setTargetStage(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-900"
            >
              {otherStages.map((stage) => (
                <option key={stage} value={stage}>
                  {STAGE_LABELS[stage]}
                </option>
              ))}
            </select>
            <button
              type="submit"
              disabled={busy || !targetStage}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busyAction === 'move' && <Spinner className="h-4 w-4 text-slate-700" />}
              <span>Move</span>
            </button>
          </form>
        </div>

        {!isRejected && (
          <button
            type="button"
            disabled={busy}
            onClick={openRejectDialog}
            className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-sm font-medium text-rose-700 hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Reject
          </button>
        )}
      </div>

      {refusal && (
        <div
          role="alert"
          className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800"
        >
          <p>
            <span className="font-semibold">Action refused: </span>
            <span>{refusal.message}</span>
          </p>
          {refusal.activeApplicationId && (
            <p className="mt-1">
              <Link
                to={`/applications/${refusal.activeApplicationId}`}
                className="font-medium underline hover:text-rose-950"
              >
                Open existing application
              </Link>
            </p>
          )}
        </div>
      )}

      <ConfirmDialog
        open={rejectOpen}
        title="Reject application"
        message={`Reject ${application.candidateName}? You can reinstate them back to ${STAGE_LABELS[application.stage] || application.stage} later if needed.`}
        confirmLabel="Reject application"
        danger
        busy={busyAction === 'reject'}
        onConfirm={handleRejectConfirm}
        onCancel={() => setRejectOpen(false)}
      >
        <div>
          <div className="flex items-center justify-between">
            <label htmlFor="reject-reason" className="text-xs font-medium text-slate-700">
              Rejection reason (optional)
            </label>
            <span className="text-xs tabular-nums text-slate-600">
              {rejectReason.length} / {MAX_REASON_LENGTH}
            </span>
          </div>
          <textarea
            id="reject-reason"
            rows={3}
            maxLength={MAX_REASON_LENGTH}
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            aria-describedby={rejectFieldError ? 'err-reject-reason' : undefined}
            className="mt-1 block w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900"
          />
          {rejectFieldError && (
            <p id="err-reject-reason" className="mt-1 text-xs text-rose-600">
              {rejectFieldError}
            </p>
          )}
        </div>
      </ConfirmDialog>
    </section>
  );
}