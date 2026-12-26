import React, { useState } from 'react';
import { KeyRound, ShieldCheck, UserPlus } from 'lucide-react';
import type { AuthUser } from '../types/cert';

interface AuthGateProps {
  hasAdmin: boolean;
  envAdminConfigured: boolean;
  onAuthenticated: (token: string, user: AuthUser) => void;
}

export const AuthGate: React.FC<AuthGateProps> = ({
  hasAdmin,
  envAdminConfigured,
  onAuthenticated,
}) => {
  const [mode, setMode] = useState<'login' | 'signup' | 'claim'>(
    !hasAdmin && !envAdminConfigured ? 'claim' : 'login'
  );
  const [name, setName] = useState('');
  const [email, setEmail] = useState('sit.megathil@gmail.com');
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      if (mode === 'claim') {
        const res = await fetch('/api/auth/claim-admin', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: name || 'Megathil Admin', email, pin }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Could not create admin account.');
        onAuthenticated(data.token, data.user);
      } else if (mode === 'signup') {
        const res = await fetch('/api/auth/manager-signup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name, email, pin }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Could not sign up.');
        setInfo(data.message);
        setMode('login');
        setPin('');
      } else {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, pin }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Login failed.');
        onAuthenticated(data.token, data.user);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4 py-10">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-7 space-y-6">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-indigo-700 font-semibold text-xs">
            <ShieldCheck className="w-4 h-4" />
            <span>Megathil Endeavours</span>
          </div>
          <h1 className="text-2xl font-bold text-slate-950 font-display">
            {mode === 'claim'
              ? 'Setup Admin Access'
              : mode === 'signup'
                ? 'Certificate Manager Sign Up'
                : 'Sign in to CertSign Studio'}
          </h1>
          <p className="text-xs text-slate-600">
            {mode === 'claim'
              ? 'Create your primary Admin email and passcode to control signing keys, managers, Google Sheets, and Netlify.'
              : mode === 'signup'
                ? 'Register with your work email and a personal PIN. Your Admin approves access in one click.'
                : 'Sign in as Admin (full control) or Certificate Manager (design & download PDFs/Excel).'}
          </p>
        </div>

        {(hasAdmin || envAdminConfigured) && (
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg text-xs">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`py-2 rounded-md font-medium transition-colors ${
                mode === 'login' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Sign In with PIN
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setEmail('');
                setError(null);
              }}
              className={`py-2 rounded-md font-medium transition-colors ${
                mode === 'signup' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Manager Sign Up
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {(mode === 'claim' || mode === 'signup') && (
            <label className="block space-y-1 text-xs">
              <span className="font-medium text-slate-700">Full Name</span>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={mode === 'claim' ? 'Thendral Rajendran' : 'Certificate Designer Name'}
                className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm"
              />
            </label>
          )}

          <label className="block space-y-1 text-xs">
            <span className="font-medium text-slate-700">Email Address</span>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@megathil.com"
              className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm"
            />
          </label>

          <label className="block space-y-1 text-xs">
            <span className="font-medium text-slate-700">
              {mode === 'claim' ? 'Admin Passcode / PIN (min 4 chars)' : 'Personal PIN / Passcode'}
            </span>
            <input
              type="password"
              required
              minLength={4}
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="••••••"
              className="w-full px-3 py-2.5 border border-slate-300 rounded-lg font-mono text-sm"
            />
          </label>

          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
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
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 disabled:opacity-50"
          >
            {mode === 'signup' ? <UserPlus className="w-4 h-4" /> : <KeyRound className="w-4 h-4" />}
            {busy
              ? 'Please wait...'
              : mode === 'claim'
                ? 'Claim Admin & Enter Studio'
                : mode === 'signup'
                  ? 'Request Manager Access'
                  : 'Sign In'}
          </button>
        </form>
      </div>
    </div>
  );
};
