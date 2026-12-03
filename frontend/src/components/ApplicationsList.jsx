import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  downloadPipelineCsv,
  listApplications,
  listOpeningApplications,
  listOpenings,
} from '../api/api.js';
import { useAlertCount } from '../context/AlertCountContext.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { useAsync } from '../hooks/useAsync.js';
import { useListFilters } from '../hooks/useListFilters.js';
import { saveBlob } from '../lib/download.js';
import { toApiQuery } from '../lib/query.js';
import { isRecruiter } from '../lib/roles.js';
import ApplicationFilters from './ApplicationFilters.jsx';
import ApplicationFormModal from './ApplicationFormModal.jsx';
import ApplicationsTable from './ApplicationsTable.jsx';
import BulkBar from './BulkBar.jsx';
import Icon from './Icon.jsx';
import Pagination from './Pagination.jsx';
import { EmptyState, ErrorBlock, LoadingBlock, Spinner } from './States.jsx';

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
  const [selectedIds, setSelectedIds] = useState([]);
  const [exporting, setExporting] = useState(false);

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
  const stageKey = filters.stage.join(',');

  // Clear per-page selection whenever page, filters, or sort change (F9).
  useEffect(() => {
    setSelectedIds([]);
  }, [
    pinnedOpening?.id,
    filters.page,
    filters.pageSize,
    filters.q,
    filters.jobOpeningId,
    stageKey,
    filters.source,
    filters.sort,
    filters.order,
    filters.archived,
  ]);

  const hasActiveFilters =
    Boolean(filters.q) ||
    (!pinnedOpening && Boolean(filters.jobOpeningId)) ||
    filters.stage.length > 0 ||
    Boolean(filters.source) ||
    (recruiter && filters.archived !== 'exclude');

  function toggleRow(id) {
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((item) => item !== id);
      if (prev.length >= 100) return prev;
      return [...prev, id];
    });
  }

  function toggleAll() {
    const pageIds = rows.map((r) => r.id);
    const allPicked = pageIds.length > 0 && pageIds.every((id) => selectedIds.includes(id));
    setSelectedIds(allPicked ? [] : pageIds.slice(0, 100));
  }

  async function handleExportCsv() {
    setExporting(true);
    try {
      const { blob, filename } = await downloadPipelineCsv();
      saveBlob(blob, filename);
      toast.success(`Exported ${filename}.`);
    } catch (err) {
      toast.error(err?.message || 'Unable to export pipeline CSV.');
    } finally {
      setExporting(false);
    }
  }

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

  function handleBulkDone() {
    setSelectedIds([]);
    reload();
    refreshAlertCount();
  }

  return (
    <div className="space-y-4">
      {recruiter && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          {!pinnedOpening ? (
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={exporting}
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {exporting ? (
                  <Spinner className="h-4 w-4 text-slate-700" />
                ) : (
                  <Icon name="download" className="h-4 w-4" />
                )}
                <span>Export pipeline snapshot</span>
              </button>
              <span className="text-xs text-slate-600">
                Active applications in non-archived openings; filters are not applied
              </span>
            </div>
          ) : (
            <div />
          )}

          <div className="flex flex-wrap items-center gap-3">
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
                selectable={recruiter}
                selectedIds={selectedIds}
                onToggleRow={toggleRow}
                onToggleAll={toggleAll}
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
        <BulkBar
          selectedIds={selectedIds}
          onClear={() => setSelectedIds([])}
          onDone={handleBulkDone}
        />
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