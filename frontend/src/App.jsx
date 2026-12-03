import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import Layout from './components/Layout.jsx';
import RequireRole from './components/RequireRole.jsx';
import WakeBanner from './components/WakeBanner.jsx';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import { ToastProvider } from './context/ToastContext.jsx';
import { homePathFor } from './lib/roles.js';
import Alerts from './pages/Alerts.jsx';
import ApplicationDetail from './pages/ApplicationDetail.jsx';
import Applications from './pages/Applications.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Login from './pages/Login.jsx';
import NotFound from './pages/NotFound.jsx';
import OpeningDetail from './pages/OpeningDetail.jsx';
import Openings from './pages/Openings.jsx';

function HomeRedirect() {
  const { user } = useAuth();
  return <Navigate to={homePathFor(user?.role)} replace />;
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
                  <Route path="/dashboard" element={<Dashboard />} />
                  <Route path="/openings" element={<Openings />} />
                  <Route path="/openings/:id" element={<OpeningDetail />} />
                  <Route path="/alerts" element={<Alerts />} />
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