import { useState } from 'react';
import { assignInterviewer, listInterviewers, removeInterviewer } from '../api/api.js';
import { useToast } from '../context/ToastContext.jsx';
import { useAsync } from '../hooks/useAsync.js';
import { ConfirmDialog } from './Modal.jsx';
import { Spinner } from './States.jsx';

export default function PanelCard({ application, canManage, onChanged }) {
  const toast = useToast();
  const panel = Array.isArray(application.panel) ? application.panel : [];

  const [selectedUserId, setSelectedUserId] = useState('');
  const [assigning, setAssigning] = useState(false);
  const [removingMember, setRemovingMember] = useState(null);
  const [removingBusy, setRemovingBusy] = useState(false);
  const [error, setError] = useState('');

  // Load active interviewers once for recruiters; interviewers never call /api/interviewers.
  const { data: interviewersRes, loading: loadingInterviewers } = useAsync(
    (signal) => {
      if (!canManage) return Promise.resolve(null);
      return listInterviewers({ includeInactive: 'false' }, { signal });
    },
    [canManage],
  );

  const assignedIds = new Set(panel.map((member) => member.userId));
  const availableInterviewers = (interviewersRes?.data || []).filter(
    (user) => !assignedIds.has(user.id),
  );

  const activeChoice = availableInterviewers.some((u) => u.id === selectedUserId)
    ? selectedUserId
    : availableInterviewers[0]?.id || '';

  async function handleAssign(event) {
    event.preventDefault();
    if (!activeChoice) return;

    setError('');
    setAssigning(true);
    try {
      await assignInterviewer(application.id, activeChoice);
      setSelectedUserId('');
      toast.success('Interviewer assigned.');
      onChanged?.();
    } catch (err) {
      setError(err?.message || 'Unable to assign interviewer.');
    } finally {
      setAssigning(false);
    }
  }

  async function handleConfirmRemove() {
    if (!removingMember) return;
    setError('');
    setRemovingBusy(true);
    try {
      await removeInterviewer(application.id, removingMember.userId);
      setRemovingMember(null);
      toast.success('Interviewer removed.');
      onChanged?.();
    } catch (err) {
      setRemovingMember(null);
      setError(err?.message || 'Unable to remove interviewer.');
    } finally {
      setRemovingBusy(false);
    }
  }

  return (
    <section
      aria-labelledby="panel-heading"
      className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 id="panel-heading" className="text-base font-semibold text-slate-900">
          Interview panel
        </h2>
        <span className="text-xs text-slate-600">{panel.length} assigned</span>
      </div>

      {error && (
        <div
          role="alert"
          className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-sm text-rose-800"
        >
          {error}
        </div>
      )}

      {panel.length === 0 ? (
        <p className="mt-3 text-sm text-slate-600">No interviewers assigned yet.</p>
      ) : (
        <ul className="mt-3 divide-y divide-slate-200/80">
          {panel.map((member) => (
            <li key={member.userId} className="flex items-center justify-between gap-3 py-2.5">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="truncate text-sm font-medium text-slate-900">{member.name}</span>
                  {member.isActive === false && (
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">
                      Inactive
                    </span>
                  )}
                </div>
                <p className="truncate text-xs text-slate-600">{member.email}</p>
              </div>

              {canManage && (
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setRemovingMember(member);
                  }}
                  aria-label={`Remove ${member.name} from panel`}
                  className="shrink-0 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Remove
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {canManage && (
        <form onSubmit={handleAssign} className="mt-4 border-t border-slate-100 pt-4">
          <label htmlFor="assign-interviewer" className="block text-xs font-medium text-slate-600">
            Assign interviewer
          </label>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <select
              id="assign-interviewer"
              disabled={assigning || loadingInterviewers || availableInterviewers.length === 0}
              value={activeChoice}
              onChange={(e) => setSelectedUserId(e.target.value)}
              className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-900 disabled:bg-slate-50"
            >
              {loadingInterviewers ? (
                <option value="">Loading interviewers...</option>
              ) : availableInterviewers.length === 0 ? (
                <option value="">All active interviewers assigned</option>
              ) : (
                availableInterviewers.map((user) => (
                  <option key={user.id} value={user.id}>
                    {user.name} ({user.email})
                  </option>
                ))
              )}
            </select>
            <button
              type="submit"
              disabled={assigning || loadingInterviewers || !activeChoice}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {assigning && <Spinner className="h-4 w-4 text-white" />}
              <span>Assign</span>
            </button>
          </div>
        </form>
      )}

      <ConfirmDialog
        open={Boolean(removingMember)}
        title="Remove interviewer"
        message={
          removingMember
            ? `Remove ${removingMember.name} from ${application.candidateName}'s interview panel? Past timeline events remain intact.`
            : ''
        }
        confirmLabel="Remove"
        danger
        busy={removingBusy}
        onConfirm={handleConfirmRemove}
        onCancel={() => setRemovingMember(null)}
      />
    </section>
  );
}