import { STAGE_LABELS } from '../lib/stages.js';
import Icon from './Icon.jsx';
import Modal from './Modal.jsx';

export const CODE_LABELS = {
  INVALID_TRANSITION: 'Not allowed',
  NOT_FOUND: 'Not found',
  STAGE_CONFLICT: 'Changed by someone else',
  INTERNAL: 'Server error',
};

export default function BulkResultsModal({ open, result, onClose }) {
  const items = Array.isArray(result?.results) ? result.results : [];
  const title = result?.action === 'REJECT' ? 'Bulk reject results' : 'Bulk advance results';

  return (
    <Modal open={open && Boolean(result)} onClose={onClose} title={title}>
      {result && (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-2 rounded-lg border border-slate-200/80 bg-slate-50 p-3 text-center text-xs">
            <div>
              <p className="text-slate-600">Requested</p>
              <p className="mt-0.5 text-base font-semibold tabular-nums text-slate-900">
                {result.requested}
              </p>
            </div>
            <div>
              <p className="text-slate-600">Succeeded</p>
              <p className="mt-0.5 text-base font-semibold tabular-nums text-emerald-700">
                {result.succeeded}
              </p>
            </div>
            <div>
              <p className="text-slate-600">Refused</p>
              <p className="mt-0.5 text-base font-semibold tabular-nums text-rose-700">
                {result.refused}
              </p>
            </div>
          </div>

          {result.duplicatesIgnored > 0 && (
            <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
              {result.duplicatesIgnored} duplicate selection(s) ignored.
            </p>
          )}

          <ul className="max-h-72 divide-y divide-slate-200/80 overflow-y-auto rounded-lg border border-slate-200/80">
            {items.map((item, idx) => {
              const ok = item.status === 'SUCCEEDED';
              const name = item.candidateName || `Unknown candidate (${item.id})`;
              const codeLabel = item.code ? CODE_LABELS[item.code] || item.code : null;

              return (
                <li key={`${item.id}-${idx}`} className="p-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium text-slate-900">{name}</span>
                    {ok ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
                        <Icon name="check" className="h-3.5 w-3.5" />
                        <span>Succeeded</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-xs font-medium text-rose-700">
                        <Icon name="x" className="h-3.5 w-3.5" />
                        <span>Refused</span>
                      </span>
                    )}
                  </div>

                  {ok ? (
                    <p className="mt-1 text-xs text-slate-600">
                      {STAGE_LABELS[item.fromStage] || item.fromStage} to{' '}
                      {STAGE_LABELS[item.toStage] || item.toStage}
                    </p>
                  ) : (
                    <div className="mt-1 space-y-0.5 text-xs text-slate-600">
                      <p>
                        {codeLabel && (
                          <span className="mr-1.5 rounded bg-slate-100 px-1.5 py-0.5 font-medium text-slate-700">
                            {codeLabel}
                          </span>
                        )}
                        {item.stage && (
                          <span>Current stage: {STAGE_LABELS[item.stage] || item.stage}</span>
                        )}
                      </p>
                      {item.reason && <p className="text-rose-700">{item.reason}</p>}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}