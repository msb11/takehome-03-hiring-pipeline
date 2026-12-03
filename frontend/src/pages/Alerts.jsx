import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { dismissAlert, listAlerts } from '../api/api.js';
import StageBadge from '../components/StageBadge.jsx';
import { EmptyState, ErrorBlock, LoadingBlock, Spinner } from '../components/States.jsx';
import { useAlertCount } from '../context/AlertCountContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { useAsync } from '../hooks/useAsync.js';
import { formatDateTime } from '../lib/format.js';

export default function Alerts() {
  const toast = useToast();
  const { refresh: refreshAlertCount } = useAlertCount();
  const [dismissingId, setDismissingId] = useState(null);

  useEffect(() => {
    document.title = 'Stalled Alerts · Meridian';
  }, []);

  const { data, error, loading, reload } = useAsync(
    (signal) => listAlerts({ signal }),
    [],
  );

  const thresholdDays = data?.thresholdDays ?? 10;
  const rows = Array.isArray(data?.data) ? data.data : [];

  async function handleDismiss(row) {
    setDismissingId(row.applicationId);
    try {
      await dismissAlert(row.applicationId);
      toast.success(`Dismissed stalled alert for ${row.candidateName}.`);
      reload();
      refreshAlertCount();
    } catch (err) {
      if (err?.code === 'NOT_STALLED') {
        toast.info(err.message || 'This application has moved on.');
        reload();
        refreshAlertCount();
      } else {
        toast.error(err?.message || 'Unable to dismiss alert.');
      }
    } finally {
      setDismissingId(null);
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Stalled Alerts ({thresholdDays}+ days)
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Active applications in non-archived openings that have stayed in the same stage for more
          than {thresholdDays} days.
        </p>
      </div>

      {loading && !data ? (
        <LoadingBlock label="Loading stalled alerts..." />
      ) : error && !data ? (
        <ErrorBlock error={error} onRetry={reload} />
      ) : (
        <>
          {error && <ErrorBlock error={error} onRetry={reload} />}

          {data?.truncated && (
            <div
              role="status"
              className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
            >
              Showing the 200 longest-stalled of {data.total}.
            </div>
          )}

          {rows.length === 0 ? (
            <EmptyState title="No stalled applications">
              No active applications have exceeded {thresholdDays} days in their current stage. If a
              dismissed candidate advances to another stage and stalls again, a new alert will
              appear here automatically.
            </EmptyState>
          ) : (
            <div className="overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200/80 text-left text-sm">
                  <caption className="sr-only">Stalled applications</caption>
                  <thead className="bg-slate-50/80 text-xs font-semibold uppercase tracking-wide text-slate-600">
                    <tr>
                      <th scope="col" className="px-4 py-3">
                        Candidate
                      </th>
                      <th scope="col" className="px-4 py-3">
                        Opening
                      </th>
                      <th scope="col" className="px-4 py-3">
                        Stage
                      </th>
                      <th scope="col" className="px-4 py-3 text-right">
                        Days in stage
                      </th>
                      <th scope="col" className="px-4 py-3">
                        Interviewers
                      </th>
                      <th scope="col" className="px-4 py-3 text-right">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/80 bg-white">
                    {rows.map((row) => {
                      const isDismissing = dismissingId === row.applicationId;
                      const interviewers = Array.isArray(row.interviewers)
                        ? row.interviewers
                        : [];

                      return (
                        <tr
                          key={row.applicationId}
                          className={
                            isDismissing ? 'bg-slate-50 opacity-60' : 'hover:bg-slate-50/70'
                          }
                        >
                          <td className="px-4 py-3">
                            <div className="font-medium text-slate-900">{row.candidateName}</div>
                            <div className="text-xs text-slate-600">{row.candidateEmail}</div>
                          </td>
                          <td className="px-4 py-3">
                            {row.jobOpening ? (
                              <div>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <Link
                                    to={`/openings/${row.jobOpening.id}`}
                                    className="font-medium text-slate-800 underline-offset-2 hover:underline"
                                  >
                                    {row.jobOpening.title}
                                  </Link>
                                  {row.jobOpening.status === 'CLOSED' && (
                                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">
                                      Closed
                                    </span>
                                  )}
                                </div>
                                <div className="text-xs text-slate-600">
                                  {row.jobOpening.department}
                                </div>
                              </div>
                            ) : (
                              <span className="text-slate-500">-</span>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <StageBadge stage={row.stage} />
                          </td>
                          <td
                            className="px-4 py-3 text-right font-semibold tabular-nums text-amber-800"
                            title={`Entered stage ${formatDateTime(row.stageEnteredAt)}`}
                          >
                            {row.daysInStage}d
                          </td>
                          <td className="px-4 py-3 text-slate-700">
                            {interviewers.length > 0 ? (
                              interviewers.join(', ')
                            ) : (
                              <span className="text-slate-500">None assigned</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-2">
                              <Link
                                to={`/applications/${row.applicationId}`}
                                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                              >
                                Open
                              </Link>
                              <button
                                type="button"
                                disabled={isDismissing}
                                onClick={() => handleDismiss(row)}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
                              >
                                {isDismissing && <Spinner className="h-3 w-3 text-slate-700" />}
                                <span>Dismiss</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}