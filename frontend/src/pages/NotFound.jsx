import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { homePathFor } from '../lib/roles.js';

export default function NotFound() {
  const { user } = useAuth();

  useEffect(() => {
    document.title = 'Page not found · Meridian';
  }, []);

  const homePath = user ? homePathFor(user.role) : '/login';

  return (
    <main id="main" className="mx-auto max-w-lg px-4 py-16">
      <div className="rounded-xl border border-slate-200/80 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">404</p>
        <h1 className="mt-1 text-xl font-semibold text-slate-900">Page not found</h1>
        <p className="mt-2 text-sm text-slate-600">
          The page you are looking for does not exist or may have moved.
        </p>
        <div className="mt-5">
          <Link
            to={homePath}
            className="inline-flex rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-slate-800"
          >
            Return home
          </Link>
        </div>
      </div>
    </main>
  );
}