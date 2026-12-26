import React, { useState } from 'react';
import { ArrowRight, Eye, EyeOff } from 'lucide-react';
import type { AuthUser } from '../types/cert';

interface AuthGateProps {
  hasAdmin: boolean;
  envAdminConfigured: boolean;
  onAuthenticated: (token: string, user: AuthUser) => void;
}

type AuthMode = 'admin' | 'manager' | 'signup' | 'claim';

export const AuthGate: React.FC<AuthGateProps> = ({
  hasAdmin,
  envAdminConfigured,
  onAuthenticated,
}) => {
  const needsSetup = !hasAdmin && !envAdminConfigured;
  const [mode, setMode] = useState<AuthMode>(needsSetup ? 'claim' : 'admin');
  const [name, setName] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setError(null);
    setInfo(null);
    setPin('');
    setConfirmPin('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);

    if (mode === 'claim') {
      if (pin.length < 4) {
        setError('Passcode must be at least 4 characters.');
        return;
      }
      if (pin !== confirmPin) {
        setError('Passcodes do not match.');
        return;
      }
    }

    setBusy(true);
    try {
      if (mode === 'claim') {
        const res = await fetch('/api/auth/claim-admin', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pin }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Could not save passcode.');
        onAuthenticated(data.token, data.user);
      } else if (mode === 'signup') {
        const res = await fetch('/api/auth/manager-signup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name, identifier, pin }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Could not submit request.');
        setInfo(data.message);
        setMode('manager');
        setName('');
        setPin('');
      } else if (mode === 'admin') {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ role: 'admin', pin }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Incorrect passcode.');
        onAuthenticated(data.token, data.user);
      } else {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ role: 'manager', identifier, pin }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Sign in failed.');
        onAuthenticated(data.token, data.user);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 grid grid-cols-1 lg:grid-cols-[1.05fr_1fr] items-stretch">
      {/* Left institutional panel */}
      <aside className="bg-slate-950 text-white px-8 py-12 lg:px-16 lg:py-16 flex flex-col justify-between">
        <div className="font-display font-extrabold text-lg tracking-tight text-white whitespace-nowrap">
          Megathil CertSign
        </div>

        <div className="max-w-md space-y-6 my-12 lg:my-0">
          <h1
            className="font-display font-bold text-3xl lg:text-4xl leading-tight tracking-tight text-white"
            style={{ textWrap: 'balance' }}
          >
            Certificate design, signing, and live verification.
          </h1>
          <p className="text-sm text-slate-300 leading-relaxed">
            Design templates, generate print-ready cohorts, and sync issued records directly with your verification registry from one private workspace.
          </p>

          <div className="pt-4 border-t border-slate-800 space-y-3 text-sm text-slate-300">
            <div className="flex items-baseline gap-3">
              <span className="font-mono text-xs text-slate-400 tabular-nums">01</span>
              <span>Design and save reusable certificate templates</span>
            </div>
            <div className="flex items-baseline gap-3">
              <span className="font-mono text-xs text-slate-400 tabular-nums">02</span>
              <span>Batch-sign cohorts with clean, scannable QR codes</span>
            </div>
            <div className="flex items-baseline gap-3">
              <span className="font-mono text-xs text-slate-400 tabular-nums">03</span>
              <span>Sync issued records and templates automatically</span>
            </div>
          </div>
        </div>

        <p className="text-xs text-slate-400">
          Private workspace · Authorized personnel only
        </p>
      </aside>

      {/* Right clean access form */}
      <main className="bg-white flex items-center justify-center px-6 py-12 lg:px-16">
        <div className="w-full max-w-sm space-y-7">
          <div className="space-y-1.5">
            <h2 className="font-display font-bold text-2xl tracking-tight text-slate-950">
              {mode === 'claim'
                ? 'Set Admin Passcode'
                : mode === 'signup'
                  ? 'Request Manager Access'
                  : 'Unlock Studio'}
            </h2>
            <p className="text-sm text-slate-600">
              {mode === 'claim'
                ? 'Create a private passcode to protect this studio. No email required.'
                : mode === 'signup'
                  ? 'Choose a display name, username, and PIN for Admin approval.'
                  : mode === 'admin'
                    ? 'Enter your Admin passcode to open the full workspace.'
                    : 'Sign in with your assigned manager username and PIN.'}
            </p>
          </div>

          {!needsSetup && (
            <div
              role="tablist"
              aria-label="Access mode"
              className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg text-xs"
            >
              {(
                [
                  ['admin', 'Admin'],
                  ['manager', 'Manager'],
                  ['signup', 'Request'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  role="tab"
                  aria-selected={mode === id}
                  type="button"
                  onClick={() => switchMode(id)}
                  className={`py-2 px-2 rounded-md font-medium whitespace-nowrap transition-colors ${
                    mode === id
                      ? 'bg-white text-slate-950 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'signup' && (
              <label className="block space-y-1.5 text-xs">
                <span className="font-medium text-slate-700">Display Name</span>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your name"
                  autoComplete="name"
                  className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-900 focus:ring-1 focus:ring-slate-900"
                />
              </label>
            )}

            {(mode === 'manager' || mode === 'signup') && (
              <label className="block space-y-1.5 text-xs">
                <span className="font-medium text-slate-700">Username or Email</span>
                <input
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder={mode === 'signup' ? 'e.g. designer1' : 'Enter username'}
                  autoComplete="username"
                  className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-900 focus:ring-1 focus:ring-slate-900"
                />
              </label>
            )}

            <label className="block space-y-1.5 text-xs">
              <span className="font-medium text-slate-700">
                {mode === 'claim'
                  ? 'Passcode (min 4 characters)'
                  : mode === 'admin'
                    ? 'Admin Passcode'
                    : 'Personal PIN'}
              </span>
              <div className="relative">
                <input
                  type={showPin ? 'text' : 'password'}
                  required
                  minLength={4}
                  autoFocus={mode === 'admin' || mode === 'claim'}
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  placeholder="Enter passcode"
                  autoComplete={mode === 'claim' || mode === 'signup' ? 'new-password' : 'current-password'}
                  className="w-full px-3.5 py-2.5 pr-10 border border-slate-300 rounded-lg font-mono text-sm tracking-wider text-slate-900 placeholder:text-slate-400 placeholder:tracking-normal focus:outline-none focus:border-slate-900 focus:ring-1 focus:ring-slate-900"
                />
                <button
                  type="button"
                  onClick={() => setShowPin((v) => !v)}
                  aria-label={showPin ? 'Hide passcode' : 'Show passcode'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-slate-900"
                >
                  {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </label>

            {mode === 'claim' && (
              <label className="block space-y-1.5 text-xs">
                <span className="font-medium text-slate-700">Confirm Passcode</span>
                <input
                  type={showPin ? 'text' : 'password'}
                  required
                  minLength={4}
                  value={confirmPin}
                  onChange={(e) => setConfirmPin(e.target.value)}
                  placeholder="Re-enter passcode"
                  autoComplete="new-password"
                  className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg font-mono text-sm tracking-wider text-slate-900 placeholder:text-slate-400 placeholder:tracking-normal focus:outline-none focus:border-slate-900 focus:ring-1 focus:ring-slate-900"
                />
              </label>
            )}

            {error && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800"
              >
                {error}
              </div>
            )}
            {info && (
              <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
                {info}
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-slate-950 text-white text-sm font-semibold hover:bg-slate-800 disabled:opacity-50 transition-colors"
            >
              <span>
                {busy
                  ? 'Please wait...'
                  : mode === 'claim'
                    ? 'Save Passcode & Enter'
                    : mode === 'signup'
                      ? 'Send Request'
                      : mode === 'admin'
                        ? 'Unlock Studio'
                        : 'Sign In'}
              </span>
              {!busy && <ArrowRight className="w-4 h-4" />}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
};
