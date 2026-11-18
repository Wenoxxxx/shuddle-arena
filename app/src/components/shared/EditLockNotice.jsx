import { useEffect, useState } from 'react';
import { Lock } from 'lucide-react';

/** Format whole seconds as m:ss for the lock countdown. */
function formatCountdown(seconds) {
  const safe = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
}

/** Show who holds the edit lock and when the record frees up; pass the value from useEditLock. */
export default function EditLockNotice({ lock }) {
  const [now, setNow] = useState(() => Date.now());
  const ticking = lock?.status === 'locked';
  useEffect(() => {
    if (!ticking) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [ticking]);

  if (lock?.status === 'locked') {
    const left = (lock.freeAt - now) / 1000;
    return (
      <div role="status" aria-live="polite" className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
        <Lock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <p>
          <strong>{lock.holder}</strong> is editing this record.{' '}
          {left > 0 ? <>You can edit it in <strong>{formatCountdown(left)}</strong>.</> : 'The lock is free, retrying…'}
        </p>
      </div>
    );
  }
  if (lock?.status === 'stale') {
    return (
      <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
        This record changed while this window was idle. Close it and open it again to load the latest version.
      </p>
    );
  }
  if (lock?.status === 'acquiring') return <p role="status" className="text-xs text-muted-foreground">Checking whether someone else is editing…</p>;
  if (lock?.status === 'held') return <p className="text-xs text-muted-foreground">Others can't edit this record while you have it open.</p>;
  return null;
}
