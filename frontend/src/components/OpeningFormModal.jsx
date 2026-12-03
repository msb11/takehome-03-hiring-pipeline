import { useEffect, useState } from 'react';
import { createOpening, updateOpening } from '../api/api.js';
import Modal from './Modal.jsx';
import { Spinner } from './States.jsx';

export default function OpeningFormModal({
  open,
  onClose,
  onSaved,
  mode = 'create',
  opening = null,
}) {
  const isEdit = mode === 'edit';

  const [title, setTitle] = useState('');
  const [department, setDepartment] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState('OPEN');
  const [busy, setBusy] = useState(false);
  const [topError, setTopError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});

  useEffect(() => {
    if (!open) return;
    setTopError('');
    setFieldErrors({});

    if (isEdit && opening) {
      setTitle(opening.title || '');
      setDepartment(opening.department || '');
      setDescription(opening.description || '');
      setStatus(opening.status || 'OPEN');
    } else {
      setTitle('');
      setDepartment('');
      setDescription('');
      setStatus('OPEN');
    }
  }, [open, isEdit, opening]);

  async function handleSubmit(event) {
    event.preventDefault();
    setTopError('');
    setFieldErrors({});
    setBusy(true);

    try {
      if (isEdit && opening) {
        const patch = {};
        const nextTitle = title.trim();
        const nextDepartment = department.trim();
        const nextDescription = description.trim();

        if (nextTitle !== opening.title) patch.title = nextTitle;
        if (nextDepartment !== opening.department) patch.department = nextDepartment;
        if (nextDescription !== opening.description) patch.description = nextDescription;
        if (status !== opening.status) patch.status = status;

        if (Object.keys(patch).length === 0) {
          onClose();
          return;
        }

        const res = await updateOpening(opening.id, patch);
        onSaved(res);
      } else {
        const res = await createOpening({
          title: title.trim(),
          department: department.trim(),
          description: description.trim(),
          status,
        });
        onSaved(res);
      }
    } catch (err) {
      if (err?.code === 'VALIDATION_ERROR' && err?.details?.field) {
        setFieldErrors({ [err.details.field]: err.message });
      } else {
        setTopError(err?.message || 'Unable to save job opening.');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={busy ? undefined : onClose}
      title={isEdit ? 'Edit job opening' : 'New job opening'}
    >
      {topError && (
        <div
          role="alert"
          className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800"
        >
          {topError}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="opening-title" className="block text-sm font-medium text-slate-700">
            Title
          </label>
          <input
            id="opening-title"
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            aria-describedby={fieldErrors.title ? 'err-opening-title' : undefined}
            className="mt-1 block w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900"
          />
          {fieldErrors.title && (
            <p id="err-opening-title" className="mt-1 text-xs text-rose-600">
              {fieldErrors.title}
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="opening-dept" className="block text-sm font-medium text-slate-700">
              Department
            </label>
            <input
              id="opening-dept"
              type="text"
              required
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              aria-describedby={fieldErrors.department ? 'err-opening-dept' : undefined}
              className="mt-1 block w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900"
            />
            {fieldErrors.department && (
              <p id="err-opening-dept" className="mt-1 text-xs text-rose-600">
                {fieldErrors.department}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="opening-status" className="block text-sm font-medium text-slate-700">
              Status
            </label>
            <select
              id="opening-status"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              aria-describedby={fieldErrors.status ? 'err-opening-status' : undefined}
              className="mt-1 block w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
            >
              <option value="OPEN">Open</option>
              <option value="CLOSED">Closed</option>
            </select>
            {fieldErrors.status && (
              <p id="err-opening-status" className="mt-1 text-xs text-rose-600">
                {fieldErrors.status}
              </p>
            )}
          </div>
        </div>

        <div>
          <label htmlFor="opening-desc" className="block text-sm font-medium text-slate-700">
            Description
          </label>
          <textarea
            id="opening-desc"
            rows={4}
            required
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            aria-describedby={fieldErrors.description ? 'err-opening-desc' : undefined}
            className="mt-1 block w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900"
          />
          {fieldErrors.description && (
            <p id="err-opening-desc" className="mt-1 text-xs text-rose-600">
              {fieldErrors.description}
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
            disabled={busy}
            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {busy && <Spinner className="h-4 w-4 text-white" />}
            <span>{isEdit ? 'Save changes' : 'Create opening'}</span>
          </button>
        </div>
      </form>
    </Modal>
  );
}