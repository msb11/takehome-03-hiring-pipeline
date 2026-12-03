import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { listApplications, listOpeningApplications, listOpenings } from '../api/api.js';
import { useAlertCount } from '../context/AlertCountContext.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { useAsync } from '../hooks/useAsync.js';
import { useListFilters } from '../hooks/useListFilters.js';
import { toApiQuery } from '../lib/query.js';
import { isRecruiter } from '../lib/roles.js';
import ApplicationFilters from './ApplicationFilters.jsx';
import ApplicationFormModal from './ApplicationFormModal.jsx';
import ApplicationsTable from './ApplicationsTable.jsx';
import Icon from './Icon.jsx';
import Pagination from './Pagination.jsx';
import { EmptyState, ErrorBlock, LoadingBlock } from './States.jsx';

export default function ApplicationsList({
  pinnedOpening = null,
  canAdd = true,
  addDisabledReason = '',
}) {
  const { user } = useAuth();
  const recruiter = isRecruiter(user);
  const { refresh: refreshAlertCount } = useAlertCount();
  const toast = useToast();
  const navigate = useNavigate();

  const { filters, update, setPage, clear } = useListFilters();
  const [createOpen, setCreateOpen] = useState(false);

  const apiQuery = useMemo(() => {
    const query = toApiQuery(filters);
    if (pinnedOpening) delete query.jobOpeningId;
    return query;
  }, [filters, pinnedOpening]);

  const { data, error, loading, reload } = useAsync(
    (signal) =>
      pinnedOpening
        ? listOpeningApplications(pinnedOpening.id, apiQuery, { signal })
        : listApplications(apiQuery, { signal }),
    [pinnedOpening?.id, apiQuery],
  );

  // Recruiters load openings once for the filter dropdown and Create Application modal;
  // interviewers never call /api/openings.
  const { data: openingsRes } = useAsync(
    (signal) => {
      if (!recruiter || pinnedOpening) return Promise.resolve(null);
      return listOpenings({ archived: 'include' }, { signal });
    },
    [recruiter, pinnedOpening?.id],
  );

  const openings = openingsRes?.data || [];

  useEffect(() => {
    if (data && data.totalPages > 0 && filters.page > data.totalPages) {
      update({ page: data.totalPages });
    }
  }, [data, filters.page, update]);

  const rows = data?.data || [];
  const hasActiveFilters =
    Boolean(filters.q) ||
    (!pinnedOpening && Boolean(filters.jobOpeningId)) ||
    filters.stage.length > 0 ||
    Boolean(filters.source) ||
    (recruiter && filters.archived !== 'exclude');

  function handleCreated(res) {
    setCreateOpen(false);
    toast.success('Application created.');
    if (Array.isArray(res?.otherApplications) && res.otherApplications.length > 0) {
      toast.info(`Candidate has ${res.otherApplications.length} earlier application(s) on file.`);
    }
    refreshAlertCount();
    if (res?.application?.id) {
      navigate(`/applications/${res.application.id}`);
    } else {
      reload();
    }
  }

  return (
    <div className="space-y-4">
      {recruiter && (
        <div className="flex flex-wrap items-center justify-end gap-3">
          {!canAdd && addDisabledReason && (
            <span className="text-xs text-slate-600">{addDisabledReason}</span>
          )}
          <button
            type="button"
            disabled={!canAdd}
            title={!canAdd ? addDisabledReason : undefined}
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Icon name="plus" className="h-4 w-4" />
            <span>New application</span>
          </button>
        </div>
      )}

      <ApplicationFilters
        filters={filters}
        onUpdate={update}
        onClear={clear}
        openings={recruiter && !pinnedOpening ? openings : null}
        showArchivedFilter={recruiter && !pinnedOpening}
      />

      {loading && !data ? (
        <LoadingBlock label="Loading applications..." />
      ) : error && !data ? (
        <ErrorBlock error={error} onRetry={reload} />
      ) : (
        <>
          {error && <ErrorBlock error={error} onRetry={reload} />}

          {rows.length === 0 ? (
            hasActiveFilters ? (
              <EmptyState
                title="No matching applications"
                action={
                  <button
                    type="button"
                    onClick={clear}
                    className="rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-slate-800"
                  >
                    Clear filters
                  </button>
                }
              >
                No applications matched your current search or filter settings.
              </EmptyState>
            ) : !recruiter ? (
              <EmptyState title="No assigned applications">
                You have not been assigned any applications yet.
              </EmptyState>
            ) : (
              <EmptyState
                title="No applications yet"
                action={
                  canAdd ? (
                    <button
                      type="button"
                      onClick={() => setCreateOpen(true)}
                      className="rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-slate-800"
                    >
                      New application
                    </button>
                  ) : null
                }
              >
                Add a candidate application to start moving them through the hiring pipeline.
              </EmptyState>
            )
          ) : (
            <div className="overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
              <ApplicationsTable
                rows={rows}
                sort={filters.sort}
                order={filters.order}
                onSortChange={update}
                loading={loading}
              />
              <Pagination
                page={data?.page || filters.page}
                pageSize={data?.pageSize || filters.pageSize}
                total={data?.total || 0}
                totalPages={data?.totalPages || 1}
                onPageChange={setPage}
              />
            </div>
          )}
        </>
      )}

      {recruiter && (
        <ApplicationFormModal
          open={createOpen}
          onClose={() => setCreateOpen(false)}
          onSaved={handleCreated}
          mode="create"
          openings={openings}
          pinnedOpening={pinnedOpening}
        />
      )}
    </div>
  );
}