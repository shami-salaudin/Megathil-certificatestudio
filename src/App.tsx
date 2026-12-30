import React, { Component, useCallback, useEffect, useState } from 'react';
import { AdminWorkspace } from './components/AdminWorkspace';
import { AuthGate } from './components/AuthGate';
import { BatchSignWorkspace } from './components/BatchSignWorkspace';
import { StudioWorkspace } from './components/StudioWorkspace';
import { VerifyWorkspace } from './components/VerifyWorkspace';
import { BUILTIN_TEMPLATES, SAMPLE_COHORT } from './lib/megathilTemplates';
import type {
  AuthUser,
  BatchSummary,
  CertTemplate,
  SignedCertificate,
  StudentRow,
  WorkspaceTab,
} from './types/cert';

class AppErrorBoundary extends Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (this.state.error) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
          <div className="max-w-lg w-full bg-white border border-red-200 rounded-xl p-6 space-y-3">
            <h1 className="text-base font-bold text-red-900">
              Something went wrong
            </h1>
            <p className="text-xs text-slate-700 font-mono break-all">
              {this.state.error.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold"
            >
              Reload Studio
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function mergeTemplates(serverList: CertTemplate[]): CertTemplate[] {
  const byId = new Map<string, CertTemplate>();
  BUILTIN_TEMPLATES.forEach((t) => byId.set(t.id, t));
  serverList.forEach((t) => {
    if (t && t.id && Array.isArray(t.els)) {
      byId.set(t.id, t);
    }
  });
  return Array.from(byId.values());
}

function StudioShell() {
  const [booting, setBooting] = useState(true);
  const [bootError, setBootError] = useState<string | null>(null);
  const [authStatus, setAuthStatus] = useState<{
    hasAdmin: boolean;
    envAdminConfigured: boolean;
  }>({ hasAdmin: false, envAdminConfigured: false });
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);

  const [tab, setTab] = useState<WorkspaceTab>('studio');
  const [templates, setTemplates] = useState<CertTemplate[]>(BUILTIN_TEMPLATES);
  const [activeTemplateId, setActiveTemplateId] = useState<string>(
    BUILTIN_TEMPLATES[0].id
  );
  const [rawRows, setRawRows] = useState<StudentRow[]>(SAMPLE_COHORT);
  const [batches, setBatches] = useState<BatchSummary[]>([]);
  const [activeBatchId, setActiveBatchId] = useState<string | null>(null);
  const [baseUrl, setBaseUrl] = useState<string>('https://verify-megathil.netlify.app/');
  const [verifyTarget, setVerifyTarget] = useState<SignedCertificate | null>(null);

  const activeTemplate =
    templates.find((t) => t.id === activeTemplateId) || templates[0];
  const activeBatch =
    batches.find((b) => b.id === activeBatchId) || batches[0] || null;

  useEffect(() => {
    let active = true;
    fetch('/api/auth/status')
      .then(async (r) => {
        const data = await r.json().catch(() => ({}));
        if (!r.ok) {
          throw new Error(data.error || `Server error (${r.status})`);
        }
        return data;
      })
      .then((data) => {
        if (!active) return;
        setAuthStatus({
          hasAdmin: !!data.hasAdmin,
          envAdminConfigured: !!data.envAdminConfigured,
        });
      })
      .catch((err) => {
        if (!active) return;
        setBootError(err instanceof Error ? err.message : 'Unable to reach studio backend.');
      })
      .finally(() => {
        if (active) setBooting(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const loadWorkspaceData = useCallback(async (token: string) => {
    const headers = { Authorization: `Bearer ${token}` };
    const [tplRes, batchRes, siteRes] = await Promise.all([
      fetch('/api/templates', { headers }),
      fetch('/api/batches', { headers }),
      fetch('/api/site/public-settings', { headers }),
    ]);

    if (tplRes.status === 401 || batchRes.status === 401) {
      setAuthToken(null);
      setUser(null);
      return;
    }

    if (tplRes.ok) {
      const data = await tplRes.json();
      setTemplates(mergeTemplates(data.templates || []));
    }
    if (batchRes.ok) {
      const data = await batchRes.json();
      const list = (data.batches || []) as BatchSummary[];
      setBatches(list);
      setActiveBatchId((prev) =>
        prev && list.some((b) => b.id === prev) ? prev : list[0]?.id || null
      );
    }
    if (siteRes.ok) {
      const data = await siteRes.json();
      if (data.baseUrl) setBaseUrl(data.baseUrl);
    }
  }, []);

  useEffect(() => {
    if (authToken && user) {
      loadWorkspaceData(authToken).catch(() => {});
    }
  }, [authToken, user, loadWorkspaceData]);

  const handleAuthenticated = (token: string, authedUser: AuthUser) => {
    setAuthToken(token);
    setUser(authedUser);
    setTab('studio');
    setAuthStatus((prev) => ({
      ...prev,
      hasAdmin: prev.hasAdmin || authedUser.role === 'admin',
    }));
  };

  const handleSignOut = () => {
    setAuthToken(null);
    setUser(null);
    setBatches([]);
    setActiveBatchId(null);
    setVerifyTarget(null);
    setTab('studio');
  };

  const handleUpdateTemplate = (updated: CertTemplate) => {
    setTemplates((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
  };

  const handleImportTemplate = (tpl: CertTemplate) => {
    setTemplates((prev) => [...prev, tpl]);
    setActiveTemplateId(tpl.id);
  };

  const handleSaveTemplateToServer = async (tpl: CertTemplate) => {
    if (!authToken) return;
    const res = await fetch('/api/templates', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({ template: tpl }),
    });
    if (!res.ok) throw new Error('Could not save template.');
  };

  const handleDeleteTemplate = async (id: string) => {
    const isBuiltin = BUILTIN_TEMPLATES.some((t) => t.id === id);
    if (isBuiltin) return;
    setTemplates((prev) => {
      const next = prev.filter((t) => t.id !== id);
      if (activeTemplateId === id) {
        setActiveTemplateId(next[0]?.id || BUILTIN_TEMPLATES[0].id);
      }
      return next;
    });
    if (!authToken) return;
    await fetch(`/api/templates/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${authToken}` },
    }).catch(() => {});
  };

  if (booting) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 bg-[#f6f8fc] text-sm text-slate-600">
        <img
          src="/assets/cert/megathil.png"
          alt="Megathil"
          referrerPolicy="no-referrer"
          className="h-12 w-auto object-contain"
        />
        <span className="font-medium text-[#0b2d8a]">Loading CertSign Studio...</span>
      </div>
    );
  }

  if (bootError) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f6f8fc] p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
          <div className="h-1 mgt-spectrum-bar" />
          <div className="p-6 space-y-4">
            <img
              src="/assets/cert/megathil.png"
              alt="Megathil"
              referrerPolicy="no-referrer"
              className="h-9 w-auto object-contain"
            />
            <h1 className="text-base font-bold text-slate-950 font-display">
              Studio storage unavailable
            </h1>
            <p className="text-xs text-slate-600 leading-relaxed">{bootError}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-lg mgt-brand-btn text-white text-xs font-semibold transition-all"
            >
              Retry
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!authToken || !user) {
    return (
      <AuthGate
        hasAdmin={authStatus.hasAdmin}
        envAdminConfigured={authStatus.envAdminConfigured}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  const allSignedRecords: SignedCertificate[] = batches.flatMap((b) => b.records || []);
  const previewRecord = activeBatch?.records?.[0] || null;
  const previewRow: StudentRow = previewRecord?.row || {
    ...rawRows[0],
    'Certificate ID': 'MGT-2026-0001-PREVIEW',
  };

  const navItems: { id: WorkspaceTab; label: string }[] =
    user.role === 'admin'
      ? [
          { id: 'studio', label: 'Studio' },
          { id: 'batch', label: 'Batch & Sign' },
          { id: 'verify', label: 'Verify Portal' },
          { id: 'admin', label: 'Admin' },
        ]
      : [
          { id: 'studio', label: 'Studio' },
          { id: 'batch', label: 'Batch & Downloads' },
        ];

  return (
    <div className="min-h-screen flex flex-col text-slate-900">
      <header className="bg-white/95 backdrop-blur border-b border-slate-200/80 sticky top-0 z-30">
        <div className="h-[3px] w-full mgt-spectrum-bar" />
        <div className="max-w-[1440px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#studio"
            onClick={(e) => {
              e.preventDefault();
              setTab('studio');
            }}
            className="inline-flex items-center whitespace-nowrap shrink-0"
            aria-label="Megathil CertSign Studio"
          >
            <img
              src="/assets/cert/megathil.png"
              alt="Megathil"
              referrerPolicy="no-referrer"
              className="h-9 w-auto object-contain"
            />
          </a>

          <nav className="flex items-center gap-6 overflow-x-auto">
            {navItems.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`relative text-sm whitespace-nowrap shrink-0 py-2 transition-colors ${
                    active
                      ? 'text-[#0b2d8a] font-semibold'
                      : 'text-slate-600 font-medium hover:text-[#0b2d8a]'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span className="absolute inset-x-0 bottom-0 h-[2.5px] rounded-full mgt-spectrum-bar" />
                  )}
                </button>
              );
            })}
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={handleSignOut}
              className="px-4 py-2 rounded-lg bg-[#0b2d8a] text-white text-xs font-semibold hover:bg-[#071d5c] transition-colors whitespace-nowrap shrink-0"
            >
              Sign Out ({user.role === 'admin' ? 'Admin' : 'Manager'})
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1440px] w-full mx-auto px-6 py-6">
        {tab === 'studio' && (
          <StudioWorkspace
            templates={templates}
            activeTemplateId={activeTemplate.id}
            builtinTemplateIds={BUILTIN_TEMPLATES.map((t) => t.id)}
            onSelectTemplate={setActiveTemplateId}
            onUpdateTemplate={handleUpdateTemplate}
            onImportTemplate={handleImportTemplate}
            onDeleteTemplate={handleDeleteTemplate}
            onSaveTemplateToServer={handleSaveTemplateToServer}
            previewRow={previewRow}
            previewRecord={previewRecord}
            baseUrl={baseUrl}
          />
        )}

        {tab === 'batch' && (
          <BatchSignWorkspace
            user={user}
            authToken={authToken}
            activeTemplate={activeTemplate}
            rawRows={rawRows}
            onChangeRawRows={setRawRows}
            batches={batches}
            activeBatch={activeBatch}
            onBatchCreated={(batch) => {
              setBatches((prev) => [batch, ...prev]);
              setActiveBatchId(batch.id);
            }}
            onSelectBatch={(batch) => {
              setActiveBatchId(batch.id);
              if (templates.some((t) => t.id === batch.templateId)) {
                setActiveTemplateId(batch.templateId);
              }
            }}
            onDeleteBatch={async (batch) => {
              if (!authToken) return false;
              const res = await fetch(`/api/batches/${encodeURIComponent(batch.id)}`, {
                method: 'DELETE',
                headers: { Authorization: `Bearer ${authToken}` },
              });
              if (!res.ok) return false;
              setBatches((prev) => {
                const next = prev.filter((b) => b.id !== batch.id);
                if (activeBatchId === batch.id) {
                  setActiveBatchId(next[0]?.id || null);
                }
                return next;
              });
              return true;
            }}
            onInspectInVerify={
              user.role === 'admin'
                ? (rec) => {
                    setVerifyTarget(rec);
                    setTab('verify');
                  }
                : undefined
            }
          />
        )}

        {tab === 'verify' && user.role === 'admin' && (
          <VerifyWorkspace
            authToken={authToken}
            isAdmin={true}
            templates={templates}
            signedRecords={allSignedRecords}
            initialRecord={verifyTarget}
            baseUrl={baseUrl}
            onStatusChanged={() => {
              loadWorkspaceData(authToken).catch(() => {});
            }}
          />
        )}

        {tab === 'admin' && user.role === 'admin' && (
          <AdminWorkspace
            authToken={authToken}
            templates={templates}
            batches={batches}
            onRefreshAll={() => loadWorkspaceData(authToken)}
          />
        )}
      </main>
    </div>
  );
}

export function App() {
  return (
    <AppErrorBoundary>
      <StudioShell />
    </AppErrorBoundary>
  );
}

export default App;
