import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { createApplication, updateApplication } from '../api/api.js';
import { SOURCE_SUGGESTIONS } from '../lib/query.js';
import Modal from './Modal.jsx';
import { Spinner } from './States.jsx';

export default function ApplicationFormModal({
  open,
  onClose,
  onSaved,
  mode = 'create',
  application = null,
  openings = [],
  pinnedOpening = null,
}) {
  const isEdit = mode === 'edit';

  const eligibleOpenings = useMemo(() => {
    if (pinnedOpening) return [pinnedOpening];
    return (openings || []).filter((o) => o.status === 'OPEN' && !o.archivedAt);
  }, [openings, pinnedOpening]);

  const [jobOpeningId, setJobOpeningId] = useState('');
  const [candidateName, setCandidateName] = useState('');
  const [candidateEmail, setCandidateEmail] = useState('');
  const [source, setSource] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [topError, setTopError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [duplicateAppId, setDuplicateAppId] = useState(null);

  useEffect(() => {
    if (!open) return;
    setTopError('');
    setFieldErrors({});
    setDuplicateAppId(null);

    if (isEdit && application) {
      setJobOpeningId(application.jobOpeningId || '');
      setCandidateName(application.candidateName || '');
      setCandidateEmail(application.candidateEmail || '');
      setSource(application.source || '');
      setNotes(application.notes ?? '');
    } else {
      setJobOpeningId(pinnedOpening?.id || eligibleOpenings[0]?.id || '');
      setCandidateName('');
      setCandidateEmail('');
      setSource('');
      setNotes('');
    }
  }, [open, isEdit, application, pinnedOpening, eligibleOpenings]);

  async function handleSubmit(event) {
    event.preventDefault();
    setTopError('');
    setFieldErrors({});
    setDuplicateAppId(null);
    setBusy(true);

    try {
      if (isEdit && application) {
        const patch = {};
        const nextName = candidateName.trim();
        const nextEmail = candidateEmail.trim();
        const nextSource = source.trim();
        const nextNotes = notes.trim() ? notes.trim() : null;
        const prevNotes = application.notes ?? null;

        if (nextName !== application.candidateName) patch.candidateName = nextName;
        if (nextEmail !== application.candidateEmail) patch.candidateEmail = nextEmail;
        if (nextSource !== application.source) patch.source = nextSource;
        if (nextNotes !== prevNotes) patch.notes = nextNotes;

        if (Object.keys(patch).length === 0) {
          onClose();
          return;
        }

        const res = await updateApplication(application.id, patch);
        onSaved(res);
      } else {
        const payload = {
          jobOpeningId,
          candidateName: candidateName.trim(),
          candidateEmail: candidateEmail.trim(),
          source: source.trim(),
        };
        if (notes.trim()) payload.notes = notes.trim();

        const res = await createApplication(payload);
        onSaved(res);
      }
    } catch (err) {
      if (err?.code === 'VALIDATION_ERROR' && err?.details?.field) {
        setFieldErrors({ [err.details.field]: err.message });
      } else if (err?.code === 'ACTIVE_APPLICATION_EXISTS') {
        setTopError(err.message);
        setDuplicateAppId(err?.details?.activeApplicationId || null);
      } else {
        setTopError(err?.message || 'Unable to save application.');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={busy ? undefined : onClose}
      title={isEdit ? 'Edit candidate details' : 'New application'}
    >
      {isEdit && (
        <p className="mb-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
          Stage and opening cannot be edited here.
        </p>
      )}

      {topError && (
        <div
          role="alert"
          className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800"
        >
          <p>{topError}</p>
          {duplicateAppId && (
            <p className="mt-1.5">
              <Link
                to={`/applications/${duplicateAppId}`}
                onClick={onClose}
                className="font-medium underline hover:text-rose-950"
              >
                Open existing application
              </Link>
            </p>
          )}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        {!isEdit && (
          <div>
            <label htmlFor="app-opening" className="block text-sm font-medium text-slate-700">
              Job opening
            </label>
            <select
              id="app-opening"
              required
              disabled={Boolean(pinnedOpening) || eligibleOpenings.length === 0}
              value={jobOpeningId}
              onChange={(e) => setJobOpeningId(e.target.value)}
              aria-describedby={fieldErrors.jobOpeningId ? 'err-jobOpeningId' : undefined}
              className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 disabled:bg-slate-50"
            >
              {eligibleOpenings.length === 0 ? (
                <option value="">No open job openings available</option>
              ) : (
                eligibleOpenings.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.title} ({o.department})
                  </option>
                ))
              )}
            </select>
            {fieldErrors.jobOpeningId && (
              <p id="err-jobOpeningId" className="mt-1 text-xs text-rose-600">
                {fieldErrors.jobOpeningId}
              </p>
            )}
          </div>
        )}

        <div>
          <label htmlFor="app-name" className="block text-sm font-medium text-slate-700">
            Candidate name
          </label>
          <input
            id="app-name"
            type="text"
            required
            value={candidateName}
            onChange={(e) => setCandidateName(e.target.value)}
            aria-describedby={fieldErrors.candidateName ? 'err-candidateName' : undefined}
            className="mt-1 block w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900"
          />
          {fieldErrors.candidateName && (
            <p id="err-candidateName" className="mt-1 text-xs text-rose-600">
              {fieldErrors.candidateName}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="app-email" className="block text-sm font-medium text-slate-700">
            Candidate email
          </label>
          <input
            id="app-email"
            type="email"
            required
            value={candidateEmail}
            onChange={(e) => setCandidateEmail(e.target.value)}
            aria-describedby={fieldErrors.candidateEmail ? 'err-candidateEmail' : undefined}
            className="mt-1 block w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900"
          />
          {fieldErrors.candidateEmail && (
            <p id="err-candidateEmail" className="mt-1 text-xs text-rose-600">
              {fieldErrors.candidateEmail}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="app-source" className="block text-sm font-medium text-slate-700">
            Source
          </label>
          <input
            id="app-source"
            type="text"
            list="application-source-suggestions"
            required
            value={source}
            onChange={(e) => setSource(e.target.value)}
            aria-describedby={fieldErrors.source ? 'err-source' : undefined}
            className="mt-1 block w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900"
          />
          <datalist id="application-source-suggestions">
            {SOURCE_SUGGESTIONS.map((item) => (
              <option key={item} value={item} />
            ))}
          </datalist>
          {fieldErrors.source && (
            <p id="err-source" className="mt-1 text-xs text-rose-600">
              {fieldErrors.source}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="app-notes" className="block text-sm font-medium text-slate-700">
            Notes (optional)
          </label>
          <textarea
            id="app-notes"
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            aria-describedby={fieldErrors.notes ? 'err-notes' : undefined}
            className="mt-1 block w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900"
          />
          {fieldErrors.notes && (
            <p id="err-notes" className="mt-1 text-xs text-rose-600">
              {fieldErrors.notes}
            </p>
          )}
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy || (!isEdit && eligibleOpenings.length === 0)}
            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {busy && <Spinner className="h-4 w-4 text-white" />}
            <span>{isEdit ? 'Save changes' : 'Create application'}</span>
          </button>
        </div>
      </form>
    </Modal>
  );
}