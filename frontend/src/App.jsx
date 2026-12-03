import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import Layout from './components/Layout.jsx';
import RequireRole from './components/RequireRole.jsx';
import WakeBanner from './components/WakeBanner.jsx';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import { ToastProvider } from './context/ToastContext.jsx';
import { homePathFor } from './lib/roles.js';
import ApplicationDetail from './pages/ApplicationDetail.jsx';
import Applications from './pages/Applications.jsx';
import Login from './pages/Login.jsx';
import NotFound from './pages/NotFound.jsx';
import OpeningDetail from './pages/OpeningDetail.jsx';
import Openings from './pages/Openings.jsx';

function HomeRedirect() {
  const { user } = useAuth();
  return <Navigate to={homePathFor(user?.role)} replace />;
}

function ComingSoon({ title }) {
  return (
    <div className="rounded-xl border border-slate-200/80 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      <h1 className="text-xl font-semibold text-slate-900">{title}</h1>
      <p className="mt-2 text-sm text-slate-600">
        This screen will be implemented in an upcoming phase.
      </p>
    </div>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <BrowserRouter>
          <WakeBanner />
          <Routes>
            <Route path="/login" element={<Login />} />

            <Route element={<RequireRole />}>
              <Route element={<Layout />}>
                <Route path="/" element={<HomeRedirect />} />
                <Route path="/applications" element={<Applications />} />
                <Route path="/applications/:id" element={<ApplicationDetail />} />

                <Route element={<RequireRole roles={['RECRUITER']} />}>
                  <Route path="/dashboard" element={<ComingSoon title="Dashboard" />} />
                  <Route path="/openings" element={<Openings />} />
                  <Route path="/openings/:id" element={<OpeningDetail />} />
                  <Route path="/alerts" element={<ComingSoon title="Stalled alerts" />} />
                </Route>
              </Route>
            </Route>

            <Route path="*" element={<NotFound />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ToastProvider>
  );
}