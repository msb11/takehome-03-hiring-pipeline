import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { getApplication, getTimeline } from '../api/api.js';
import ApplicationFormModal from '../components/ApplicationFormModal.jsx';
import FeedbackForm from '../components/FeedbackForm.jsx';
import PanelCard from '../components/PanelCard.jsx';
import StageActions from '../components/StageActions.jsx';
import StageBadge from '../components/StageBadge.jsx';
import { ErrorBlock, LoadingBlock } from '../components/States.jsx';
import Timeline from '../components/Timeline.jsx';
import { useAlertCount } from '../context/AlertCountContext.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { useAsync } from '../hooks/useAsync.js';
import { daysSince, formatDate, formatDateTime, pluralize } from '../lib/format.js';
import { isInterviewer, isRecruiter } from '../lib/roles.js';
import { isActiveStage, isStalledHint, STAGE_LABELS } from '../lib/stages.js';

export default function ApplicationDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const { refresh: refreshAlertCount } = useAlertCount();
  const toast = useToast();

  const recruiter = isRecruiter(user);
  const interviewer = isInterviewer(user);
  const [editOpen, setEditOpen] = useState(false);

  const {
    data: appRes,
    error: appError,
    loading: appLoading,
    reload: reloadApp,
  } = useAsync((signal) => getApplication(id, { signal }), [id]);

  const {
    data: timelineRes,
    error: timelineError,
    loading: timelineLoading,
    reload: reloadTimeline,
  } = useAsync((signal) => getTimeline(id, { signal }), [id]);

  const application = appRes?.application || null;
  const events = timelineRes?.events || [];

  useEffect(() => {
    document.title = application
      ? `${application.candidateName} · Meridian`
      : 'Application detail · Meridian';
  }, [application]);

  function handleMutated() {
    reloadApp();
    reloadTimeline();
    refreshAlertCount();
  }

  function handleEdited() {
    setEditOpen(false);
    toast.success('Candidate details updated.');
    reloadApp();
    reloadTimeline();
  }

  const backLabel = recruiter ? 'Applications' : 'My Applications';

  if (appLoading && !application) {
    return (
      <div className="space-y-4">
        <Link to="/applications" className="text-sm font-medium text-slate-600 hover:text-slate-900">
          ← {backLabel}
        </Link>
        <LoadingBlock label="Loading application..." />
      </div>
    );
  }

  if (appError && !application) {
    return (
      <div className="space-y-4">
        <Link to="/applications" className="text-sm font-medium text-slate-600 hover:text-slate-900">
          ← {backLabel}
        </Link>
        <ErrorBlock
          error={appError}
          onRetry={reloadApp}
          action={
            <Link
              to="/applications"
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Back to {backLabel.toLowerCase()}
            </Link>
          }
        />
      </div>
    );
  }

  if (!application) return null;

  const panel = Array.isArray(application.panel) ? application.panel : [];
  const isOnPanel = interviewer && panel.some((member) => member.userId === user?.id);
  const otherApplications =
    recruiter && Array.isArray(application.otherApplications) ? application.otherApplications : [];
  const opening = application.jobOpening;
  const stalled = isStalledHint(application);
  const days = daysSince(application.stageEnteredAt);

  return (
    <div className="space-y-5">
      <div>
        <Link to="/applications" className="text-sm font-medium text-slate-600 hover:text-slate-900">
          ← {backLabel}
        </Link>

        <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
                {application.candidateName}
              </h1>
              <StageBadge stage={application.stage} />
              {application.stage === 'REJECTED' && application.rejectedFromStage && (
                <span className="rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                  Rejected from{' '}
                  {STAGE_LABELS[application.rejectedFromStage] || application.rejectedFromStage}
                </span>
              )}
              {stalled && (
                <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                  Stalled ({days}d)
                </span>
              )}
            </div>

            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-600">
              <span>{application.candidateEmail}</span>
              {opening && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex flex-wrap items-center gap-1.5">
                    {recruiter ? (
                      <Link
                        to={`/openings/${opening.id}`}
                        className="font-medium text-slate-800 underline-offset-2 hover:underline"
                      >
                        {opening.title}
                      </Link>
                    ) : (
                      <span className="font-medium text-slate-800">{opening.title}</span>
                    )}
                    {opening.status === 'CLOSED' && (
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">
                        Closed
                      </span>
                    )}
                    {opening.archivedAt && (
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">
                        Archived
                      </span>
                    )}
                  </span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span>Source: {application.source}</span>
              <span aria-hidden="true">·</span>
              <span>Applied {formatDate(application.createdAt)}</span>
              {isActiveStage(application.stage) && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{pluralize(days, 'day')} in stage</span>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {recruiter && <StageActions application={application} onChanged={handleMutated} />}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <section
            aria-labelledby="candidate-details-heading"
            className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 id="candidate-details-heading" className="text-base font-semibold text-slate-900">
                Candidate Details
              </h2>
              {recruiter && (
                <button
                  type="button"
                  onClick={() => setEditOpen(true)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Edit
                </button>
              )}
            </div>

            <dl className="mt-4 grid grid-cols-1 gap-x-4 gap-y-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs font-medium text-slate-600">Full name</dt>
                <dd className="mt-0.5 font-medium text-slate-900">{application.candidateName}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-600">Email</dt>
                <dd className="mt-0.5 text-slate-900">{application.candidateEmail}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-600">Source</dt>
                <dd className="mt-0.5 text-slate-900">{application.source}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-slate-600">Last updated</dt>
                <dd className="mt-0.5 text-slate-900">{formatDateTime(application.updatedAt)}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs font-medium text-slate-600">Notes</dt>
                <dd className="mt-1 whitespace-pre-wrap rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2 text-slate-700">
                  {application.notes || 'No notes added.'}
                </dd>
              </div>
            </dl>
          </section>

          {isOnPanel ? (
            <FeedbackForm applicationId={application.id} onAdded={reloadTimeline} />
          ) : (
            <div className="rounded-xl border border-slate-200/80 bg-white px-5 py-3.5 text-sm text-slate-600 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
              Only interviewers assigned to this application can leave feedback.
            </div>
          )}

          {timelineLoading && !timelineRes ? (
            <LoadingBlock label="Loading timeline..." />
          ) : timelineError && !timelineRes ? (
            <ErrorBlock error={timelineError} onRetry={reloadTimeline} />
          ) : (
            <Timeline events={events} />
          )}
        </div>

        <div className="space-y-5">
          <PanelCard application={application} canManage={recruiter} onChanged={handleMutated} />

          {otherApplications.length > 0 && (
            <section
              aria-labelledby="other-apps-heading"
              className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
            >
              <h2 id="other-apps-heading" className="text-base font-semibold text-slate-900">
                Other applications by this person
              </h2>
              <ul className="mt-3 divide-y divide-slate-200/80">
                {otherApplications.map((item) => (
                  <li key={item.id} className="py-2.5 first:pt-0 last:pb-0">
                    <div className="flex items-start justify-between gap-2">
                      <Link
                        to={`/applications/${item.id}`}
                        className="text-sm font-medium text-slate-900 underline-offset-2 hover:underline"
                      >
                        {item.jobOpening?.title || 'Application'}
                      </Link>
                      <StageBadge stage={item.stage} />
                    </div>
                    <p className="mt-1 text-xs text-slate-600">
                      Applied {formatDate(item.createdAt)}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>

      {recruiter && (
        <ApplicationFormModal
          open={editOpen}
          onClose={() => setEditOpen(false)}
          onSaved={handleEdited}
          mode="edit"
          application={application}
        />
      )}
    </div>
  );
}