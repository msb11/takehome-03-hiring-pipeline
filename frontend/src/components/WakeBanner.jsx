import { useEffect, useState } from 'react';
import { pingHealth } from '../api/api.js';
import { Spinner } from './States.jsx';

function waitMs(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    function onAbort() {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    }
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

export default function WakeBanner() {
  const [phase, setPhase] = useState('checking');
  const [showWaking, setShowWaking] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let timedOut = false;

    setPhase('checking');
    setShowWaking(false);

    const slowTimer = setTimeout(() => {
      setShowWaking(true);
    }, 2000);

    const maxTimer = setTimeout(() => {
      timedOut = true;
      controller.abort();
      setPhase('failed');
    }, 90000);

    async function pollSequentially() {
      while (!controller.signal.aborted && !timedOut) {
        try {
          await pingHealth({ signal: controller.signal });
          if (controller.signal.aborted) return;
          clearTimeout(slowTimer);
          clearTimeout(maxTimer);
          setPhase('ready');
          return;
        } catch (err) {
          if (err?.name === 'AbortError' || controller.signal.aborted || timedOut) return;
          try {
            await waitMs(3000, controller.signal);
          } catch {
            return;
          }
        }
      }
    }

    pollSequentially();

    return () => {
      clearTimeout(slowTimer);
      clearTimeout(maxTimer);
      controller.abort();
    };
  }, [attempt]);

  if (phase === 'ready') return null;
  if (phase === 'checking' && !showWaking) return null;

  return (
    <div
      role="status"
      className={
        phase === 'failed'
          ? 'border-b border-rose-200 bg-rose-50 text-rose-900'
          : 'border-b border-amber-200 bg-amber-50 text-amber-900'
      }
    >
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm sm:px-6">
        <div className="flex items-center gap-2">
          {phase === 'checking' && <Spinner className="h-4 w-4 text-amber-700" />}
          <span>
            {phase === 'failed'
              ? 'Cannot reach the server.'
              : 'Server is waking up. The first request after idle can take up to a minute.'}
          </span>
        </div>
        {phase === 'failed' && (
          <button
            type="button"
            onClick={() => setAttempt((n) => n + 1)}
            className="rounded-lg border border-rose-300 bg-white px-2.5 py-1 text-xs font-medium text-rose-800 hover:bg-rose-100"
          >
            Retry
          </button>
        )}
      </div>
    </div>
  );
}