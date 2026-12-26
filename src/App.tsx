import React, { Component, useEffect, useState } from 'react';
import { BatchSignWorkspace } from './components/BatchSignWorkspace';
import { DeployWorkspace } from './components/DeployWorkspace';
import { StudioWorkspace } from './components/StudioWorkspace';
import { VerifyWorkspace } from './components/VerifyWorkspace';
import {
  generateCertificateId,
  generateEd25519Bundle,
  signCertificateRecord,
} from './lib/crypto';
import { BUILTIN_TEMPLATES, SAMPLE_COHORT } from './lib/templates';
import type {
  CertTemplate,
  SignedCertificate,
  SigningKeyBundle,
  SiteConfig,
  StudentRow,
  WorkspaceTab,
} from './types/cert';

const STORAGE_KEYS = {
  templates: 'mgt_certsign_templates_v2',
  keyBundle: 'mgt_certsign_key_v2',
  siteConfig: 'mgt_certsign_site_v2',
};

const DEFAULT_SITE_CONFIG: SiteConfig = {
  orgName: 'Megathil Endeavours',
  baseUrl: 'https://verify-megathil.netlify.app/',
  sheetApiUrl: '',
  adminKey: '',
  allowedPublicFields: ['Student Name', 'Department', 'Year', 'Program'],
  allowDownloads: true,
  headline: 'Verify a Megathil Certificate',
  footer: 'Megathil Endeavours (OPC) Private Limited · Ed25519 Signed Credentials',
};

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
              Application error caught
            </h1>
            <p className="text-xs text-slate-700 font-mono break-all">
              {this.state.error.message}
            </p>
            <button
              type="button"
              onClick={() => {
                try {
                  localStorage.removeItem(STORAGE_KEYS.templates);
                  localStorage.removeItem(STORAGE_KEYS.keyBundle);
                  localStorage.removeItem(STORAGE_KEYS.siteConfig);
                } catch {
                  // ignore
                }
                window.location.reload();
              }}
              className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold"
            >
              Reset Local State &amp; Reload
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function loadInitialState(): {
  templates: CertTemplate[];
  keyBundle: SigningKeyBundle;
  siteConfig: SiteConfig;
  signedRecords: SignedCertificate[];
} {
  let templates = BUILTIN_TEMPLATES;
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.templates);
    if (raw) {
      const parsed = JSON.parse(raw) as CertTemplate[];
      if (Array.isArray(parsed) && parsed.length) templates = parsed;
    }
  } catch {
    // ignore
  }

  let keyBundle: SigningKeyBundle | null = null;
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.keyBundle);
    if (raw) {
      const parsed = JSON.parse(raw) as SigningKeyBundle;
      if (parsed && parsed.publicKeyB64 && parsed.keyId) keyBundle = parsed;
    }
  } catch {
    // ignore
  }
  if (!keyBundle) {
    keyBundle = generateEd25519Bundle(DEFAULT_SITE_CONFIG.orgName);
  }

  let siteConfig = DEFAULT_SITE_CONFIG;
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.siteConfig);
    if (raw) {
      siteConfig = { ...DEFAULT_SITE_CONFIG, ...JSON.parse(raw), adminKey: '' };
    }
  } catch {
    // ignore
  }

  const tplId = templates[0]?.id || 'megathil-campus';
  const signedRecords = keyBundle.secretKeyB64
    ? SAMPLE_COHORT.map((row, idx) =>
        signCertificateRecord({
          row: {
            ...row,
            'Certificate ID': generateCertificateId('MGT-2026', idx, 6),
          },
          templateId: tplId,
          issuedAt: row['Issued Date'] || '2026-12-26',
          allowedPublicFields: siteConfig.allowedPublicFields,
          keyBundle: keyBundle!,
          baseUrl: siteConfig.baseUrl,
        })
      )
    : [];

  return { templates, keyBundle, siteConfig, signedRecords };
}

function StudioShell() {
  const [initial] = useState(loadInitialState);
  const [tab, setTab] = useState<WorkspaceTab>('studio');
  const [templates, setTemplates] = useState<CertTemplate[]>(initial.templates);
  const [activeTemplateId, setActiveTemplateId] = useState<string>(
    initial.templates[0]?.id || 'megathil-campus'
  );
  const [keyBundle, setKeyBundle] = useState<SigningKeyBundle>(initial.keyBundle);
  const [siteConfig, setSiteConfig] = useState<SiteConfig>(initial.siteConfig);
  const [rawRows, setRawRows] = useState<StudentRow[]>(SAMPLE_COHORT);
  const [signedRecords, setSignedRecords] = useState<SignedCertificate[]>(
    initial.signedRecords
  );
  const [verifyTarget, setVerifyTarget] = useState<SignedCertificate | null>(null);
  const [exportToast, setExportToast] = useState<string | null>(null);

  const activeTemplate =
    templates.find((t) => t.id === activeTemplateId) || templates[0];

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.templates, JSON.stringify(templates));
    } catch {
      // ignore
    }
  }, [templates]);

  useEffect(() => {
    try {
      const toSave: SigningKeyBundle = keyBundle.encryptedSecret
        ? { ...keyBundle, secretKeyB64: null }
        : keyBundle;
      localStorage.setItem(STORAGE_KEYS.keyBundle, JSON.stringify(toSave));
    } catch {
      // ignore
    }
  }, [keyBundle]);

  useEffect(() => {
    try {
      const { adminKey: _omit, ...safeCfg } = siteConfig;
      void _omit;
      localStorage.setItem(STORAGE_KEYS.siteConfig, JSON.stringify(safeCfg));
    } catch {
      // ignore
    }
  }, [siteConfig]);

  const handleUpdateTemplate = (updated: CertTemplate) => {
    setTemplates((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
  };

  const handleImportTemplate = (tpl: CertTemplate) => {
    setTemplates((prev) => [...prev, tpl]);
    setActiveTemplateId(tpl.id);
  };

  const handleToggleRevoke = (id: string) => {
    setSignedRecords((prev) =>
      prev.map((r) =>
        r.id === id ? { ...r, status: r.status === 'valid' ? 'revoked' : 'valid' } : r
      )
    );
  };

  const handleExportNetlifyZip = async () => {
    setExportToast('Packaging verification-website.zip...');
    try {
      const { exportNetlifyVerificationZip } = await import('./lib/netlifyExporter');
      const blob = await exportNetlifyVerificationZip({
        site: siteConfig,
        keyBundle,
        templates,
        records: signedRecords,
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'verification-website.zip';
      a.click();
      URL.revokeObjectURL(url);
      setExportToast('Downloaded verification-website.zip — drop onto Netlify to deploy.');
      setTimeout(() => setExportToast(null), 3500);
    } catch (err) {
      setExportToast(err instanceof Error ? err.message : 'Export failed.');
    }
  };

  const previewRecord = signedRecords[0] || null;
  const previewRow: StudentRow = previewRecord?.row || {
    ...SAMPLE_COHORT[0],
    'Certificate ID': 'MGT-2026-0001-PREVIEW',
  };

  const navItems: { id: WorkspaceTab; label: string }[] = [
    { id: 'studio', label: 'Studio' },
    { id: 'batch', label: 'Batch & Sign' },
    { id: 'verify', label: 'Verify Portal' },
    { id: 'deploy', label: 'Netlify & Sheet' },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-[1440px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#studio"
            onClick={(e) => {
              e.preventDefault();
              setTab('studio');
            }}
            className="text-lg font-extrabold tracking-tight text-slate-950 whitespace-nowrap shrink-0 font-display"
          >
            Megathil CertSign
          </a>

          <nav className="flex items-center gap-6 overflow-x-auto">
            {navItems.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`text-sm font-medium whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                    active
                      ? 'border-indigo-600 text-slate-950 font-semibold'
                      : 'border-transparent text-slate-600 hover:text-slate-950'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={handleExportNetlifyZip}
              className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 transition-colors whitespace-nowrap shrink-0"
            >
              Export Netlify ZIP
            </button>
          </div>
        </div>
      </header>

      {exportToast && (
        <div className="bg-slate-900 text-white text-xs py-2 px-6 text-center">
          {exportToast}
        </div>
      )}

      <main className="flex-1 max-w-[1440px] w-full mx-auto px-6 py-6">
        {tab === 'studio' && (
          <StudioWorkspace
            templates={templates}
            activeTemplateId={activeTemplate.id}
            onSelectTemplate={setActiveTemplateId}
            onUpdateTemplate={handleUpdateTemplate}
            onImportTemplate={handleImportTemplate}
            previewRow={previewRow}
            previewRecord={previewRecord}
            baseUrl={siteConfig.baseUrl}
          />
        )}

        {tab === 'batch' && (
          <BatchSignWorkspace
            keyBundle={keyBundle}
            onChangeKeyBundle={setKeyBundle}
            rawRows={rawRows}
            onChangeRawRows={setRawRows}
            signedRecords={signedRecords}
            onChangeSignedRecords={setSignedRecords}
            activeTemplate={activeTemplate}
            siteConfig={siteConfig}
            onChangeSiteConfig={setSiteConfig}
            onInspectInVerify={(rec) => {
              setVerifyTarget(rec);
              setTab('verify');
            }}
          />
        )}

        {tab === 'verify' && (
          <VerifyWorkspace
            templates={templates}
            keyBundle={keyBundle}
            siteConfig={siteConfig}
            signedRecords={signedRecords}
            initialRecord={verifyTarget}
            onToggleRevoke={handleToggleRevoke}
          />
        )}

        {tab === 'deploy' && (
          <DeployWorkspace
            siteConfig={siteConfig}
            onChangeSiteConfig={setSiteConfig}
            keyBundle={keyBundle}
            activeTemplate={activeTemplate}
            signedRecords={signedRecords}
            onExportNetlifyZip={handleExportNetlifyZip}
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
