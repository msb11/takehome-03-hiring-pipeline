import { useState } from 'react';
import { addFeedback } from '../api/api.js';
import { useToast } from '../context/ToastContext.jsx';
import { Spinner } from './States.jsx';

const MAX_LENGTH = 5000;

export default function FeedbackForm({ applicationId, onAdded }) {
  const toast = useToast();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [fieldError, setFieldError] = useState('');
  const [topError, setTopError] = useState('');

  async function handleSubmit(event) {
    event.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;

    setFieldError('');
    setTopError('');
    setBusy(true);

    try {
      await addFeedback(applicationId, trimmed);
      setText('');
      toast.success('Feedback added to timeline.');
      onAdded?.();
    } catch (err) {
      if (err?.code === 'VALIDATION_ERROR' && err?.details?.field === 'text') {
        setFieldError(err.message);
      } else {
        setTopError(err?.message || 'Unable to submit feedback.');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
    >
      <div className="flex items-center justify-between gap-2">
        <label htmlFor="feedback-text" className="text-sm font-semibold text-slate-900">
          Add interview feedback
        </label>
        <span className="text-xs tabular-nums text-slate-600">
          {text.length} / {MAX_LENGTH}
        </span>
      </div>

      {topError && (
        <div
          role="alert"
          className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-sm text-rose-800"
        >
          {topError}
        </div>
      )}

      <textarea
        id="feedback-text"
        rows={4}
        maxLength={MAX_LENGTH}
        placeholder="Share your interview notes and recommendation. Feedback is permanent once submitted."
        value={text}
        onChange={(e) => setText(e.target.value)}
        aria-describedby={fieldError ? 'err-feedback-text' : undefined}
        className="mt-2 block w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900"
      />

      {fieldError && (
        <p id="err-feedback-text" className="mt-1 text-xs text-rose-600">
          {fieldError}
        </p>
      )}

      <div className="mt-3 flex justify-end">
        <button
          type="submit"
          disabled={busy || !text.trim()}
          className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy && <Spinner className="h-4 w-4 text-white" />}
          <span>{busy ? 'Submitting...' : 'Submit feedback'}</span>
        </button>
      </div>
    </form>
  );
}