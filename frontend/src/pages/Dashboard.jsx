import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { getDashboard } from '../api/api.js';
import Icon from '../components/Icon.jsx';
import { ErrorBlock, LoadingBlock, Spinner } from '../components/States.jsx';
import WeeklyChart from '../components/WeeklyChart.jsx';
import { useAsync } from '../hooks/useAsync.js';
import { formatDateTime, relativeTime } from '../lib/format.js';
import { STAGE_LABELS, STAGE_STYLES, STAGES } from '../lib/stages.js';

const HEADLINE_CARDS = [
  {
    key: 'openPositions',
    label: 'Open positions',
    caption: 'Currently open and non-archived roles',
  },
  {
    key: 'activeApplications',
    label: 'Active applications',
    caption: 'Candidates in Applied through Offer',
  },
  {
    key: 'interviewsThisWeek',
    label: 'Interviews this week',
    caption: 'Entered Interview in the last 7 days',
  },
  {
    key: 'hiresThisMonth',
    label: 'Hires this month',
    caption: 'Currently hired this calendar month (UTC)',
  },
];

export default function Dashboard() {
  useEffect(() => {
    document.title = 'Dashboard · Meridian';
  }, []);

  const { data, error, loading, reload } = useAsync(
    (signal) => getDashboard({ signal }),
    [],
  );

  if (loading && !data) {
    return (
      <div className="space-y-5">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Dashboard</h1>
        <LoadingBlock label="Loading pipeline metrics..." />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="space-y-5">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Dashboard</h1>
        <ErrorBlock error={error} onRetry={reload} />
      </div>
    );
  }

  if (!data) return null;

  const headline = data.headline || {};
  const byStage = data.byStage || {};
  const byOpening = Array.isArray(data.byOpening) ? data.byOpening : [];
  const totalByStage = STAGES.reduce((sum, stage) => sum + (byStage[stage] ?? 0), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Dashboard</h1>
          <p className="mt-1 text-sm text-slate-600">
            Pipeline overview across open positions and active candidates.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {data.generatedAt && (
            <span
              title={formatDateTime(data.generatedAt)}
              className="text-xs text-slate-600"
            >
              Updated {relativeTime(data.generatedAt)}
            </span>
          )}
          <button
            type="button"
            disabled={loading}
            onClick={reload}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            {loading && <Spinner className="h-3.5 w-3.5 text-slate-700" />}
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {error && <ErrorBlock error={error} onRetry={reload} />}

      <section
        aria-label="Key metrics"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        {HEADLINE_CARDS.map((card) => (
          <div
            key={card.key}
            className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
          >
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              {card.label}
            </p>
            <p className="mt-2 text-3xl font-semibold tabular-nums text-slate-900">
              {headline[card.key] ?? 0}
            </p>
            <p className="mt-1.5 text-xs text-slate-600">{card.caption}</p>
          </div>
        ))}
      </section>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-5">
        <section
          aria-labelledby="by-stage-heading"
          className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] lg:col-span-2"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 id="by-stage-heading" className="text-base font-semibold text-slate-900">
              Pipeline by stage
            </h2>
            <span className="text-xs tabular-nums text-slate-600">{totalByStage} total</span>
          </div>

          <div className="mt-4 space-y-3.5">
            {STAGES.map((stage) => {
              const count = byStage[stage] ?? 0;
              const pct = totalByStage > 0 ? Math.round((count / totalByStage) * 100) : 0;
              const barClass = STAGE_STYLES[stage]?.bar || 'bg-slate-600';

              return (
                <div key={stage}>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-800">{STAGE_LABELS[stage]}</span>
                    <span className="tabular-nums text-slate-600">
                      {count} ({pct}%)
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={`h-full rounded-full ${barClass}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <div className="lg:col-span-3">
          <WeeklyChart weekly={data.weekly || []} />
        </div>
      </div>

      <section
        aria-labelledby="by-opening-heading"
        className="overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
      >
        <div className="border-b border-slate-200/80 px-5 py-4">
          <h2 id="by-opening-heading" className="text-base font-semibold text-slate-900">
            By job opening
          </h2>
          <p className="mt-0.5 text-xs text-slate-600">
            Active and stage-by-stage candidate counts across non-archived openings.
          </p>
        </div>

        {byOpening.length === 0 ? (
          <p className="px-5 py-8 text-sm text-slate-600">No job openings to summarize yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200/80 text-left text-sm">
              <caption className="sr-only">Pipeline breakdown by job opening</caption>
              <thead className="bg-slate-50/80 text-xs font-semibold uppercase tracking-wide text-slate-600">
                <tr>
                  <th scope="col" className="px-4 py-3">
                    Opening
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
                  {STAGES.map((stage) => (
                    <th key={stage} scope="col" className="px-3 py-3 text-right">
                      {STAGE_LABELS[stage]}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 bg-white">
                {byOpening.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <Link
                        to={`/openings/${row.id}`}
                        className="inline-flex items-center gap-1 font-medium text-slate-900 underline-offset-2 hover:underline"
                      >
                        <span>{row.title}</span>
                        <Icon name="arrow-right" className="h-3.5 w-3.5 text-slate-500" />
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-slate-700">{row.department}</td>
                    <td className="px-4 py-3">
                      {row.status === 'OPEN' ? (
                        <span className="inline-flex rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
                          Open
                        </span>
                      ) : (
                        <span className="inline-flex rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                          Closed
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums text-slate-900">
                      {row.counts?.active ?? 0}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-700">
                      {row.counts?.total ?? 0}
                    </td>
                    {STAGES.map((stage) => (
                      <td key={stage} className="px-3 py-3 text-right tabular-nums text-slate-600">
                        {row.counts?.byStage?.[stage] ?? 0}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}