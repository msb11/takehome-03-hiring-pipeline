export function Spinner({ className = 'h-4 w-4' }) {
  return (
    <svg className={`animate-spin ${className}`} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
    </svg>
  );
}

export function LoadingBlock({ label = 'Loading...' }) {
  return (
    <div
      role="status"
      className="flex items-center justify-center gap-3 rounded-xl border border-slate-200/80 bg-white px-6 py-12 text-sm text-slate-600 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
    >
      <Spinner className="h-5 w-5 text-slate-900" />
      <span>{label}</span>
    </div>
  );
}

export function ErrorBlock({ error, onRetry, action }) {
  const message = error?.message || 'Something went wrong. Please try again.';
  const canRetry =
    typeof onRetry === 'function' &&
    (error?.code === 'NETWORK' || (typeof error?.status === 'number' && error.status >= 500));

  return (
    <div
      role="alert"
      className="rounded-xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-900 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
    >
      <p className="font-semibold">Unable to load data</p>
      <p className="mt-1 text-rose-800">{message}</p>
      {(canRetry || action) && (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          {canRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800"
            >
              Retry
            </button>
          )}
          {action}
        </div>
      )}
    </div>
  );
}

export function EmptyState({ title, children, action }) {
  return (
    <div className="rounded-xl border border-slate-200/80 bg-white px-6 py-12 text-center shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      <h2 className="text-base font-semibold text-slate-900">{title}</h2>
      {children && <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">{children}</p>}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}