import { useMemo, useState } from 'react';
import { formatDateTime, relativeTime } from '../lib/format.js';

const TYPE_META = {
  CREATED: {
    label: 'Created',
    badge: 'border-slate-200 bg-slate-100 text-slate-700',
  },
  STAGE_CHANGED: {
    label: 'Stage changed',
    badge: 'border-blue-200 bg-blue-50 text-blue-700',
  },
  REJECTED: {
    label: 'Rejected',
    badge: 'border-rose-200 bg-rose-50 text-rose-700',
  },
  REINSTATED: {
    label: 'Reinstated',
    badge: 'border-amber-200 bg-amber-50 text-amber-800',
  },
  FEEDBACK: {
    label: 'Feedback',
    badge: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  },
  INTERVIEWER_ASSIGNED: {
    label: 'Interviewer assigned',
    badge: 'border-violet-200 bg-violet-50 text-violet-700',
  },
  INTERVIEWER_REMOVED: {
    label: 'Interviewer removed',
    badge: 'border-slate-200 bg-slate-100 text-slate-700',
  },
};

export default function Timeline({ events = [] }) {
  const [newestFirst, setNewestFirst] = useState(false);

  const ordered = useMemo(() => {
    const list = Array.isArray(events) ? events : [];
    return newestFirst ? [...list].reverse() : list;
  }, [events, newestFirst]);

  return (
    <section
      aria-labelledby="timeline-heading"
      className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="timeline-heading" className="text-base font-semibold text-slate-900">
            Timeline
          </h2>
          <p className="text-xs text-slate-600">
            Permanent audit log of stage moves, panel changes, and interview feedback.
          </p>
        </div>

        {ordered.length > 1 && (
          <button
            type="button"
            aria-pressed={newestFirst}
            onClick={() => setNewestFirst((v) => !v)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            {newestFirst ? 'Oldest first' : 'Newest first'}
          </button>
        )}
      </div>

      {ordered.length === 0 ? (
        <p className="mt-4 text-sm text-slate-600">No timeline events recorded yet.</p>
      ) : (
        <ol className="mt-4 divide-y divide-slate-200/80">
          {ordered.map((event) => {
            const meta = TYPE_META[event.type] || {
              label: event.type,
              badge: 'border-slate-200 bg-slate-100 text-slate-700',
            };
            const showBody =
              (event.type === 'FEEDBACK' || event.type === 'REJECTED') &&
              typeof event.body === 'string' &&
              event.body.trim().length > 0;

            return (
              <li key={event.id} className="py-3.5 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex rounded-full border px-2 py-0.5 text-xs font-medium ${meta.badge}`}
                    >
                      {meta.label}
                    </span>
                    {event.actor?.name && (
                      <span className="text-xs text-slate-600">by {event.actor.name}</span>
                    )}
                  </div>
                  <time
                    dateTime={event.createdAt}
                    title={formatDateTime(event.createdAt)}
                    className="text-xs text-slate-600"
                  >
                    {relativeTime(event.createdAt)}
                  </time>
                </div>

                <p className="mt-1.5 text-sm text-slate-900">{event.summary}</p>

                {showBody && (
                  <blockquote className="mt-2 whitespace-pre-wrap rounded-lg border-l-2 border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-700">
                    {event.body}
                  </blockquote>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}