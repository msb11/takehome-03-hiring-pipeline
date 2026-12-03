import { Link, Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { homePathFor } from '../lib/roles.js';
import { ErrorBlock, LoadingBlock } from './States.jsx';

function Forbidden({ role }) {
  return (
    <div className="mx-auto max-w-lg py-12">
      <div className="rounded-xl border border-slate-200/80 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <p className="text-xs font-semibold uppercase tracking-wide text-rose-600">403 Forbidden</p>
        <h1 className="mt-1 text-xl font-semibold text-slate-900">
          You do not have access to this page
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Your account role does not have permission to view this section.
        </p>
        <div className="mt-5">
          <Link
            to={homePathFor(role)}
            className="inline-flex rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-slate-800"
          >
            Return home
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function RequireRole({ roles }) {
  const { user, loading, bootError, retryBoot, signOut } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <LoadingBlock label="Checking your session..." />
      </div>
    );
  }

  if (bootError) {
    return (
      <div className="mx-auto max-w-lg px-4 py-12">
        <ErrorBlock
          error={bootError}
          onRetry={retryBoot}
          action={
            <button
              type="button"
              onClick={signOut}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Sign out
            </button>
          }
        />
      </div>
    );
  }

  if (!user) {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: `${location.pathname}${location.search}` }}
      />
    );
  }

  if (roles && roles.length > 0 && !roles.includes(user.role)) {
    return <Forbidden role={user.role} />;
  }

  return <Outlet />;
}