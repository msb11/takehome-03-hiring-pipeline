import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { AuthContext } from '../context/AuthContext.jsx';
import RequireRole from './RequireRole.jsx';

function SecretPage({ onRender }) {
  if (onRender) onRender();
  return <div>Secret Recruiter Page</div>;
}

function renderGuarded(authValue, { roles, onRender } = {}) {
  const value = {
    user: null,
    loading: false,
    bootError: null,
    retryBoot: vi.fn(),
    signIn: vi.fn(),
    signOut: vi.fn(),
    ...authValue,
  };

  return render(
    <AuthContext.Provider value={value}>
      <MemoryRouter initialEntries={['/dashboard']}>
        <Routes>
          <Route path="/login" element={<div>Login Page</div>} />
          <Route element={<RequireRole roles={roles} />}>
            <Route path="/dashboard" element={<SecretPage onRender={onRender} />} />
          </Route>
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  );
}

describe('RequireRole', () => {
  it('redirects anonymous users to /login without mounting the child', () => {
    const spy = vi.fn();
    renderGuarded({ user: null, loading: false }, { roles: ['RECRUITER'], onRender: spy });

    expect(screen.getByText('Login Page')).toBeInTheDocument();
    expect(spy).not.toHaveBeenCalled();
  });

  it('shows LoadingBlock without redirecting while session is loading', () => {
    const spy = vi.fn();
    renderGuarded({ user: null, loading: true }, { roles: ['RECRUITER'], onRender: spy });

    expect(screen.getByRole('status')).toHaveTextContent(/checking your session/i);
    expect(screen.queryByText('Login Page')).not.toBeInTheDocument();
    expect(spy).not.toHaveBeenCalled();
  });

  it('shows access screen to an interviewer on a recruiter route and never renders the child', () => {
    const spy = vi.fn();
    renderGuarded(
      { user: { id: 'u2', name: 'Arjun Verma', role: 'INTERVIEWER' }, loading: false },
      { roles: ['RECRUITER'], onRender: spy },
    );

    expect(screen.getByText(/you do not have access to this page/i)).toBeInTheDocument();
    expect(screen.queryByText('Secret Recruiter Page')).not.toBeInTheDocument();
    expect(spy).not.toHaveBeenCalled();
  });

  it('renders the protected page for an authorized recruiter', () => {
    const spy = vi.fn();
    renderGuarded(
      { user: { id: 'u1', name: 'Priya Sharma', role: 'RECRUITER' }, loading: false },
      { roles: ['RECRUITER'], onRender: spy },
    );

    expect(screen.getByText('Secret Recruiter Page')).toBeInTheDocument();
    expect(spy).toHaveBeenCalledTimes(1);
  });
});