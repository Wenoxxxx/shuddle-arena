import { useState } from 'react';
import { Link } from 'react-router-dom';
import { authApi } from '../../lib/api';

export default function ResetPassword() {
  const token = new URLSearchParams(window.location.search).get('token');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const submit = async event => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await authApi.resetPassword({ token, password });
      setDone(true);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };
  return <main className="flex min-h-dvh items-center justify-center bg-brand-bg p-5">
    <div className="w-full max-w-sm rounded-xl bg-white p-6 shadow-sm">
      <h1 className="mb-3 text-2xl font-bold">Set your password</h1>
      {done ? <p>Password set. <Link to="/auth/login" className="text-brand-accent underline">Sign in</Link>.</p>
        : !token ? <p>This reset link is invalid. <Link to="/auth/forgot-password" className="underline">Request a new link</Link>.</p>
          : <form onSubmit={submit} className="grid gap-3">
            {error && <p role="alert" className="text-destructive">{error}</p>}
            <label className="grid gap-1">New password
              <input type="password" autoComplete="new-password" minLength={8} required value={password}
                onChange={event => setPassword(event.target.value)} className="rounded border p-2" />
            </label>
            <label className="grid gap-1">Confirm password
              <input type="password" autoComplete="new-password" required value={confirm}
                onChange={event => setConfirm(event.target.value)} className="rounded border p-2" />
            </label>
            <button type="submit" disabled={busy || password.length < 8 || password !== confirm}
              className="rounded bg-brand-accent p-2 text-white disabled:opacity-50">{busy ? 'Saving…' : 'Set password'}</button>
          </form>}
    </div>
  </main>;
}
