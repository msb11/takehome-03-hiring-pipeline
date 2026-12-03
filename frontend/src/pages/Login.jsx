import { useEffect, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ErrorBlock, LoadingBlock, Spinner } from '../components/States.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { homePathFor } from '../lib/roles.js';

const DEMO_ACCOUNTS = [
  { name: 'Priya Sharma', role: 'Recruiter', email: 'recruiter@demo.com' },
  { name: 'Sanjay Rao', role: 'Recruiter', email: 'recruiter2@demo.com' },
  { name: 'Arjun Verma', role: 'Interviewer', email: 'interviewer1@demo.com' },
  { name: 'Neha Gupta', role: 'Interviewer', email: 'interviewer2@demo.com' },
  { name: 'Karan Malhotra', role: 'Interviewer', email: 'interviewer3@demo.com' },
];

const SHOW_DEMO_LOGINS = import.meta.env.VITE_SHOW_DEMO_LOGINS !== 'false';

export default function Login() {
  const { user, loading, bootError, retryBoot, signIn } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    document.title = 'Sign in · Meridian';
  }, []);

  if (loading) {
    return (
      <div className="mx-auto max-w-md px-4 py-16">
        <LoadingBlock label="Checking your session..." />
      </div>
    );
  }

  if (bootError) {
    return (
      <div className="mx-auto max-w-md px-4 py-16">
        <ErrorBlock error={bootError} onRetry={retryBoot} />
      </div>
    );
  }

  const from = location.state?.from;
  const safeFrom =
    typeof from === 'string' && from.startsWith('/') && !from.startsWith('/login') ? from : null;

  if (user) {
    return <Navigate to={safeFrom || homePathFor(user.role)} replace />;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setPending(true);
    try {
      const signedInUser = await signIn(email.trim(), password);
      navigate(safeFrom || homePathFor(signedInUser.role), { replace: true });
    } catch (err) {
      setError(err?.message || 'Unable to sign in. Please try again.');
    } finally {
      setPending(false);
    }
  }

  function fillDemoAccount(demoEmail) {
    setEmail(demoEmail);
    setPassword('password123');
    setError('');
  }

  return (
    <main id="main" className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-4 py-10">
      <div className="rounded-xl border border-slate-200/80 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">Meridian</p>
        <h1 className="mt-1 text-xl font-semibold text-slate-900">Sign in to Hiring Pipeline</h1>
        <p className="mt-1 text-sm text-slate-600">
          Enter your recruiter or interviewer credentials to continue.
        </p>

        {error && (
          <div
            id="login-error"
            role="alert"
            className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label htmlFor="login-email" className="block text-sm font-medium text-slate-700">
              Email
            </label>
            <input
              id="login-email"
              name="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-describedby={error ? 'login-error' : undefined}
              className="mt-1 block w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900"
            />
          </div>

          <div>
            <label htmlFor="login-password" className="block text-sm font-medium text-slate-700">
              Password
            </label>
            <input
              id="login-password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-describedby={error ? 'login-error' : undefined}
              className="mt-1 block w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900"
            />
          </div>

          <button
            type="submit"
            disabled={pending}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {pending && <Spinner className="h-4 w-4 text-white" />}
            <span>{pending ? 'Signing in...' : 'Sign in'}</span>
          </button>
        </form>

        {SHOW_DEMO_LOGINS && (
          <div className="mt-6 border-t border-slate-200/80 pt-5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                Demo accounts (click to fill)
              </p>
              <span className="text-xs text-slate-600">Password: password123</span>
            </div>
            <div className="mt-2.5 grid grid-cols-1 gap-2">
              {DEMO_ACCOUNTS.map((account) => (
                <button
                  key={account.email}
                  type="button"
                  onClick={() => fillDemoAccount(account.email)}
                  className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-left text-sm hover:bg-slate-100"
                >
                  <span className="font-medium text-slate-900">{account.name}</span>
                  <span className="text-xs text-slate-600">
                    {account.role} · {account.email}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </main>
  );
}