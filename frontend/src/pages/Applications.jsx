import { useEffect } from 'react';
import ApplicationsList from '../components/ApplicationsList.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { isRecruiter } from '../lib/roles.js';

export default function Applications() {
  const { user } = useAuth();
  const recruiter = isRecruiter(user);
  const title = recruiter ? 'Applications' : 'My Applications';

  useEffect(() => {
    document.title = `${title} · Meridian`;
  }, [title]);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{title}</h1>
        <p className="mt-1 text-sm text-slate-600">
          {recruiter
            ? 'Search, filter, and track candidates across your hiring pipeline.'
            : 'Candidates assigned to your interview panel.'}
        </p>
      </div>

      <ApplicationsList />
    </div>
  );
}