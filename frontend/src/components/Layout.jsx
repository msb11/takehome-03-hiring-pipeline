import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { AlertCountProvider, useAlertCount } from '../context/AlertCountContext.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { homePathFor, isRecruiter } from '../lib/roles.js';
import Icon from './Icon.jsx';

const RECRUITER_NAV = [
  { to: '/dashboard', label: 'Dashboard', icon: 'dashboard' },
  { to: '/applications', label: 'Applications', icon: 'list' },
  { to: '/openings', label: 'Openings', icon: 'briefcase' },
  { to: '/alerts', label: 'Alerts', icon: 'bell', showBadge: true },
];

const INTERVIEWER_NAV = [{ to: '/applications', label: 'My Applications', icon: 'list' }];

function BrandMark({ to }) {
  return (
    <Link to={to} className="inline-flex items-center gap-2.5 text-slate-900">
      <svg className="h-7 w-7 shrink-0" viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <rect width="32" height="32" rx="8" fill="#0F172A" />
        <rect x="6" y="18" width="5" height="8" rx="1.5" fill="#FFFFFF" />
        <rect x="13.5" y="12" width="5" height="14" rx="1.5" fill="#FFFFFF" />
        <rect x="21" y="6" width="5" height="20" rx="1.5" fill="#FFFFFF" />
      </svg>
      <span className="text-base font-semibold tracking-tight">Meridian</span>
    </Link>
  );
}

function navLinkClass({ isActive }) {
  return isActive
    ? 'flex items-center justify-between rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white'
    : 'flex items-center justify-between rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900';
}

function SidebarContent({ links, count, user, roleLabel, onSignOut }) {
  return (
    <div className="flex h-full flex-col justify-between p-4">
      <div>
        <div className="px-1 pb-6 pt-1">
          <BrandMark to={homePathFor(user?.role)} />
        </div>
        <nav aria-label="Primary" className="space-y-1">
          {links.map((item) => (
            <NavLink key={item.to} to={item.to} className={navLinkClass}>
              <span className="flex items-center gap-2.5">
                <Icon name={item.icon} className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </span>
              {item.showBadge && typeof count === 'number' && count > 0 && (
                <span
                  aria-label={`${count} stalled applications`}
                  className="rounded-full bg-rose-600 px-1.5 py-0.5 text-xs font-semibold leading-none text-white"
                >
                  {count > 99 ? '99+' : count}
                </span>
              )}
            </NavLink>
          ))}
        </nav>
      </div>

      <div className="border-t border-slate-200/80 pt-4">
        <div className="px-1">
          <p className="truncate text-sm font-medium text-slate-900">{user?.name}</p>
          <p className="text-xs text-slate-600">{roleLabel}</p>
        </div>
        <button
          type="button"
          onClick={onSignOut}
          className="mt-3 w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Sign out
        </button>
      </div>
    </div>
  );
}

function LayoutShell() {
  const { user, signOut } = useAuth();
  const { count } = useAlertCount();
  const location = useLocation();
  const navigate = useNavigate();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const recruiter = isRecruiter(user);
  const links = recruiter ? RECRUITER_NAV : INTERVIEWER_NAV;
  const roleLabel = recruiter ? 'Recruiter' : 'Interviewer';

  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (!drawerOpen) return undefined;
    function onKeyDown(event) {
      if (event.key === 'Escape') setDrawerOpen(false);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen]);

  function handleSignOut() {
    signOut();
    navigate('/login', { replace: true });
  }

  return (
    <div className="min-h-screen">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-slate-900 focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-white"
      >
        Skip to main content
      </a>

      <aside className="hidden border-r border-slate-200/80 bg-white md:fixed md:inset-y-0 md:flex md:w-60 md:flex-col">
        <SidebarContent
          links={links}
          count={count}
          user={user}
          roleLabel={roleLabel}
          onSignOut={handleSignOut}
        />
      </aside>

      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-200/80 bg-white px-4 py-3 md:hidden">
        <BrandMark to={homePathFor(user?.role)} />
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          aria-label="Open navigation menu"
          aria-expanded={drawerOpen}
          className="rounded-lg border border-slate-200 p-2 text-slate-700 hover:bg-slate-50"
        >
          <Icon name="menu" className="h-5 w-5" />
        </button>
      </header>

      {drawerOpen && (
        <div className="fixed inset-0 z-40 md:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />
          <div className="fixed inset-y-0 left-0 flex w-64 max-w-[85vw] flex-col bg-white shadow-xl">
            <div className="flex justify-end px-3 pt-3">
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close navigation menu"
                className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              >
                <Icon name="close" className="h-5 w-5" />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              <SidebarContent
                links={links}
                count={count}
                user={user}
                roleLabel={roleLabel}
                onSignOut={handleSignOut}
              />
            </div>
          </div>
        </div>
      )}

      <div className="md:pl-60">
        <main id="main" className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

export default function Layout() {
  return (
    <AlertCountProvider>
      <LayoutShell />
    </AlertCountProvider>
  );
}