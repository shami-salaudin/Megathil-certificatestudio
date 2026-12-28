import React, { useEffect, useState } from 'react';
import {
  Check,
  CloudUpload,
  Code2,
  Copy,
  Download,
  KeyRound,
  PlugZap,
  RefreshCw,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { GoogleSheetEditor } from './GoogleSheetEditor';
import type {
  AdminConfigView,
  AuthUser,
  BatchSummary,
  CertTemplate,
  LmsApiKeyInfo,
} from '../types/cert';

interface AdminWorkspaceProps {
  authToken: string;
  templates: CertTemplate[];
  batches: BatchSummary[];
  onRefreshAll: () => Promise<void>;
}

type AdminSection = 'publish' | 'sheet' | 'team' | 'keys' | 'lms';

export const AdminWorkspace: React.FC<AdminWorkspaceProps> = ({
  authToken,
  templates,
  batches,
  onRefreshAll,
}) => {
  const [section, setSection] = useState<AdminSection>('publish');
  const [config, setConfig] = useState<AdminConfigView | null>(null);
  const [managers, setManagers] = useState<AuthUser[]>([]);
  const [lmsKeys, setLmsKeys] = useState<LmsApiKeyInfo[]>([]);
  const [appsScriptCode, setAppsScriptCode] = useState('');

  // Form states for Admin secrets (only ever sent to server, never stored in browser)
  const [googleScriptUrl, setGoogleScriptUrl] = useState('');
  const [googleAdminKey, setGoogleAdminKey] = useState('');
  const [netlifySiteId, setNetlifySiteId] = useState('');
  const [netlifyAuthToken, setNetlifyAuthToken] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [orgName, setOrgName] = useState('');

  // Manager invite form
  const [mgrName, setMgrName] = useState('');
  const [mgrEmail, setMgrEmail] = useState('');
  const [mgrPin, setMgrPin] = useState('');
  const [resetPins, setResetPins] = useState<Record<string, string>>({});

  // LMS key form + test issue
  const [lmsLabel, setLmsLabel] = useState('Megathil Mobile App & LMS');
  const [newApiKeyPlain, setNewApiKeyPlain] = useState<string | null>(null);
  const [testLmsResult, setTestLmsResult] = useState<string | null>(null);

  const [feedback, setFeedback] = useState<string | null>(null);
  const [duplicateWarning, setDuplicateWarning] = useState<{
    batchId: string;
    count: number;
    sample: string[];
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [copiedGs, setCopiedGs] = useState(false);
  const [confirmDeleteBatchId, setConfirmDeleteBatchId] = useState<string | null>(null);

  const loadAdminData = async () => {
    const headers = { Authorization: `Bearer ${authToken}` };
    const [cfgRes, mgrRes, keyRes, gsRes] = await Promise.all([
      fetch('/api/admin/config', { headers }),
      fetch('/api/admin/managers', { headers }),
      fetch('/api/admin/lms-keys', { headers }),
      fetch('/api/admin/apps-script', { headers }),
    ]);
    if (cfgRes.ok) {
      const c = (await cfgRes.json()) as AdminConfigView;
      setConfig(c);
      setBaseUrl(c.baseUrl);
      setOrgName(c.orgName);
    }
    if (mgrRes.ok) setManagers((await mgrRes.json()).users || []);
    if (keyRes.ok) setLmsKeys((await keyRes.json()).keys || []);
    if (gsRes.ok) setAppsScriptCode((await gsRes.json()).code || '');
  };

  useEffect(() => {
    loadAdminData().catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/config', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          orgName,
          baseUrl,
          googleScriptUrl,
          googleAdminKey,
          netlifySiteId,
          netlifyAuthToken,
        }),
      });
      if (!res.ok) throw new Error('Failed to save settings.');
      setGoogleScriptUrl('');
      setGoogleAdminKey('');
      setNetlifySiteId('');
      setNetlifyAuthToken('');
      await loadAdminData();
      await onRefreshAll();
      setFeedback('Settings saved securely on server.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Save error.');
    } finally {
      setBusy(false);
    }
  };

  const handlePingSheet = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/sheet/ping', {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = await res.json();
      if (data.ok) {
        setFeedback(`Google Sheet connected. ${data.count ?? 0} certificates logged.`);
      } else {
        setFeedback(data.error || 'Could not reach Google Sheet.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handlePingNetlify = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/netlify/ping', {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const text = await res.text();
      let data: { ok?: boolean; name?: string; url?: string; error?: string } = {};
      try {
        data = JSON.parse(text);
      } catch {
        // non-JSON response
      }
      if (res.ok && data.ok) {
        setFeedback(`Netlify connected: ${data.name} (${data.url}). Auto-Deploy is ready.`);
      } else {
        setFeedback(data.error || `Netlify check failed (${res.status}).`);
      }
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Could not reach Netlify.');
    } finally {
      setBusy(false);
    }
  };

  const handlePublishBatch = async (batchId: string, overwrite = false) => {
    setBusy(true);
    setFeedback(null);
    setDuplicateWarning(null);
    try {
      const res = await fetch(`/api/admin/batches/${batchId}/publish-sheet`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ overwrite }),
      });
      const data = await res.json();
      if (data.ok) {
        setFeedback(
          `Synced to Google Sheet (${data.added ?? 0} added, ${data.updated ?? 0} updated, ${data.unchanged ?? 0} unchanged).`
        );
        await onRefreshAll();
      } else if (data.duplicateCount > 0) {
        setDuplicateWarning({
          batchId,
          count: data.duplicateCount,
          sample: Array.isArray(data.duplicates) ? data.duplicates : [],
        });
        setFeedback(
          `Stopped before overwriting ${data.duplicateCount} existing Certificate ID(s) with changed data.`
        );
      } else {
        setFeedback(data.error || 'Publish failed.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteBatch = async (batch: BatchSummary) => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/batches/${encodeURIComponent(batch.id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not cancel batch.');
      setConfirmDeleteBatchId(null);
      if (duplicateWarning?.batchId === batch.id) setDuplicateWarning(null);
      await onRefreshAll();
      setFeedback(
        batch.syncedToSheet
          ? `Removed "${batch.title}" from the studio queue. Existing records in Google Sheet are unchanged.`
          : `Cancelled and removed pending batch "${batch.title}".`
      );
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Could not remove batch.');
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadOrDeployNetlify = async (autoDeploy: boolean) => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/netlify-export-bundle', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const bundle = await res.json();
      if (!res.ok) throw new Error(bundle.error || 'Failed to prepare Netlify package.');

      const { buildNetlifyZipBlob } = await import('../lib/netlifyExporter');
      const zipBlob = await buildNetlifyZipBlob({
        site: bundle.site,
        publicKeyB64: bundle.publicKeyB64,
        pqPublicKeyB64: bundle.pqPublicKeyB64,
        templates,
        records: bundle.records,
      });

      if (!autoDeploy) {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(zipBlob);
        a.download = 'verification-website.zip';
        a.click();
        setFeedback('Downloaded verification-website.zip (public keys hidden from portal UI).');
      } else {
        const ab = await zipBlob.arrayBuffer();
        const bytes = new Uint8Array(ab);
        const chunks: string[] = [];
        const chunkSize = 0x8000;
        for (let i = 0; i < bytes.length; i += chunkSize) {
          chunks.push(String.fromCharCode(...bytes.subarray(i, i + chunkSize)));
        }
        const zipBase64 = btoa(chunks.join(''));
        const upRes = await fetch('/api/admin/netlify-deploy-zip', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({ zipBase64 }),
        });
        const rawText = await upRes.text();
        let upData: { ok?: boolean; url?: string; error?: string } = {};
        try {
          upData = JSON.parse(rawText);
        } catch {
          // non-JSON response (e.g. 413 / 502 HTML from Netlify)
        }
        if (!upRes.ok) {
          if (upRes.status === 413) {
            throw new Error(
              'Deploy ZIP is too large for serverless upload (over 6 MB). Click "Download Netlify ZIP" and drag it into Netlify instead.'
            );
          }
          throw new Error(upData.error || `Netlify deploy failed (HTTP ${upRes.status}).`);
        }
        setFeedback(`Deployed live to ${upData.url}`);
      }
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Netlify action failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateManager = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/admin/managers', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({ name: mgrName, email: mgrEmail, pin: mgrPin }),
    });
    const data = await res.json();
    if (!res.ok) {
      setFeedback(data.error || 'Could not create manager.');
      return;
    }
    setMgrName('');
    setMgrEmail('');
    setMgrPin('');
    await loadAdminData();
    setFeedback(`Created Certificate Manager account for ${data.user.email}.`);
  };

  const handleManagerUpdate = async (id: string, body: Record<string, unknown>) => {
    await fetch(`/api/admin/managers/${id}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify(body),
    });
    await loadAdminData();
  };

  const handleRotateKey = async () => {
    await fetch('/api/admin/keys/rotate', {
      method: 'POST',
      headers: { Authorization: `Bearer ${authToken}` },
    });
    await loadAdminData();
    setFeedback('Rotated hybrid Ed25519 + ML-DSA-65 keypairs on server. Re-deploy Netlify ZIP for new batches.');
  };

  const handleUpgradeLegacyPq = async (importFromSheet = false) => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/keys/upgrade-pq', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ importFromSheet }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not upgrade legacy records.');
      await loadAdminData();
      const parts: string[] = [];
      if (data.upgraded > 0) {
        parts.push(`Upgraded ${data.upgraded} vault certificate(s)`);
      }
      if (importFromSheet) {
        parts.push(
          `imported & PQ-signed ${data.importedFromSheet || 0} Google Sheet certificate(s) out of ${data.totalSheetRows || 0} total rows`
        );
      }
      setFeedback(
        `${parts.join(' and ') || 'All existing certificates are already PQ-protected'}${
          data.skipped ? ` (${data.skipped} skipped — signed by an older key)` : ''
        }. Next, deploy the Netlify verification site to publish them.`
      );
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Upgrade failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateLmsKey = async () => {
    const res = await fetch('/api/admin/lms-keys', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({ label: lmsLabel }),
    });
    const data = await res.json();
    if (res.ok) {
      setNewApiKeyPlain(data.apiKey);
      await loadAdminData();
    }
  };

  const handleTestLmsIssue = async () => {
    if (!newApiKeyPlain) {
      setTestLmsResult('Generate an API key first to test live issuance.');
      return;
    }
    const res = await fetch('/api/v1/certificates/issue', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': newApiKeyPlain,
      },
      body: JSON.stringify({
        studentName: 'Meenakshi Sundaram',
        department: 'B.Tech AI & Data Science',
        year: '2026',
        program: 'Megathil LMS Full-Stack Track',
        templateId: templates[0]?.id || 'megathil',
      }),
    });
    const data = await res.json();
    setTestLmsResult(JSON.stringify(data, null, 2));
    await onRefreshAll();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 bg-white border border-slate-200 rounded-xl p-4">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs overflow-x-auto">
          {(
            [
              ['publish', 'Google Sheet & Netlify'],
              ['sheet', 'Sync & Edit Sheet'],
              ['team', 'Team Access (Managers)'],
              ['keys', 'Ed25519 Key Vault'],
              ['lms', 'LMS & Mobile App API'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSection(id)}
              className={`px-3.5 py-2 rounded-md font-medium whitespace-nowrap transition-colors ${
                section === id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {feedback && (
          <span className="text-xs font-medium text-indigo-800 bg-indigo-50 px-3 py-1.5 rounded-lg">
            {feedback}
          </span>
        )}
      </div>

      {section === 'sheet' && (
        <GoogleSheetEditor
          authToken={authToken}
          templates={templates}
          sheetConfigured={!!config?.sheetUrlConfigured}
          onSyncedToVault={onRefreshAll}
        />
      )}

      {section === 'publish' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
            {/* Credentials & Auto-Sync Config */}
            <form
              onSubmit={handleSaveConfig}
              className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 flex flex-col justify-between"
            >
              <div className="space-y-3 text-xs">
                <h2 className="text-base font-semibold text-slate-900">
                  Google Sheet &amp; Netlify Connection
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="space-y-1">
                    <span className="text-slate-600 font-medium">Organization Name</span>
                    <input
                      type="text"
                      value={orgName}
                      onChange={(e) => setOrgName(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-600 font-medium">Public Verify URL</span>
                    <input
                      type="url"
                      value={baseUrl}
                      onChange={(e) => setBaseUrl(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                    />
                  </label>
                </div>

                <label className="block space-y-1">
                  <span className="text-slate-600 font-medium">
                    Apps Script Web App URL{' '}
                    {config?.sheetUrlConfigured && `(Configured: ${config.sheetApiUrlMask})`}
                  </span>
                  <input
                    type="url"
                    value={googleScriptUrl}
                    onChange={(e) => setGoogleScriptUrl(e.target.value)}
                    placeholder="Paste new https://script.google.com/macros/s/.../exec to update"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-slate-600 font-medium">
                    Google Apps Script Admin Key (stored strictly on server)
                  </span>
                  <input
                    type="password"
                    value={googleAdminKey}
                    onChange={(e) => setGoogleAdminKey(e.target.value)}
                    placeholder="Leave blank to keep existing key"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                  />
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-200">
                  <label className="space-y-1">
                    <span className="text-slate-600 font-medium">
                      Netlify Site ID (optional auto-deploy)
                    </span>
                    <input
                      type="text"
                      value={netlifySiteId}
                      onChange={(e) => setNetlifySiteId(e.target.value)}
                      placeholder={config?.netlifySiteIdMask || 'Site API ID'}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-600 font-medium">Netlify Personal Access Token</span>
                    <input
                      type="password"
                      value={netlifyAuthToken}
                      onChange={(e) => setNetlifyAuthToken(e.target.value)}
                      placeholder="Leave blank to use ZIP drop"
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                    />
                  </label>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center gap-2">
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
                >
                  Save Server Config
                </button>
                <button
                  type="button"
                  onClick={handlePingSheet}
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <PlugZap className="w-3.5 h-3.5" />
                  Test Google Sheet
                </button>
                <button
                  type="button"
                  onClick={handlePingNetlify}
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <PlugZap className="w-3.5 h-3.5" />
                  Test Netlify
                </button>
              </div>
            </form>

            {/* Batch Queue & 1-Click Publish */}
            <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between space-y-4">
              <div className="space-y-3">
                <h2 className="text-base font-semibold text-slate-900">
                  Publish Batches to Google Sheet &amp; Netlify
                </h2>
                <p className="text-xs text-slate-600">
                  Review batches prepared by you or your Certificate Managers, push to Google Sheets in 1 click, and deploy or download the Netlify portal.
                </p>

                {duplicateWarning && (
                  <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-2">
                    <div>
                      <strong>Overwrite Protection Triggered:</strong>{' '}
                      {duplicateWarning.count} existing certificate(s) already in Google Sheet have different data (
                      <code className="font-mono">{duplicateWarning.sample.slice(0, 3).join(', ')}</code>
                      {duplicateWarning.count > 3 ? '...' : ''}).
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handlePublishBatch(duplicateWarning.batchId, true)}
                        disabled={busy}
                        className="px-3 py-1 rounded bg-amber-700 text-white font-semibold hover:bg-amber-800"
                      >
                        Confirm Overwrite in Sheet
                      </button>
                      <button
                        type="button"
                        onClick={() => setDuplicateWarning(null)}
                        className="px-2.5 py-1 rounded border border-amber-300 text-amber-900"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                <div className="max-h-60 overflow-y-auto space-y-2">
                  {!batches.length ? (
                    <p className="text-xs text-slate-500 py-6 text-center border border-dashed border-slate-200 rounded-lg">
                      No batches created yet. Create one in Batch &amp; Sign.
                    </p>
                  ) : (
                    batches.map((b) => {
                      const confirming = confirmDeleteBatchId === b.id;
                      return (
                        <div
                          key={b.id}
                          className="flex items-center justify-between gap-3 p-3 border border-slate-200 rounded-lg text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 truncate">{b.title}</div>
                            <div className="text-slate-500">
                              By {b.createdByName} · {b.count} certs ·{' '}
                              {b.syncedToSheet ? 'Synced to Sheet' : 'Pending upload'}
                            </div>
                          </div>
                          {confirming ? (
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleDeleteBatch(b)}
                                disabled={busy}
                                className="px-2.5 py-1.5 rounded-lg bg-red-600 text-white font-semibold hover:bg-red-700 whitespace-nowrap disabled:opacity-50"
                              >
                                {b.syncedToSheet ? 'Remove' : 'Cancel Batch'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteBatchId(null)}
                                disabled={busy}
                                className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                              >
                                Keep
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => handlePublishBatch(b.id, false)}
                                disabled={busy}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-semibold hover:bg-indigo-700 whitespace-nowrap disabled:opacity-50"
                              >
                                <CloudUpload className="w-3.5 h-3.5" />
                                {b.syncedToSheet ? 'Re-sync' : 'Push to Sheet'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteBatchId(b.id)}
                                disabled={busy}
                                title={b.syncedToSheet ? 'Remove from studio queue' : 'Cancel pending batch'}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:text-red-600 hover:border-red-200 hover:bg-red-50 whitespace-nowrap disabled:opacity-50"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>{b.syncedToSheet ? 'Remove' : 'Cancel'}</span>
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => handleDownloadOrDeployNetlify(false)}
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download Netlify ZIP
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadOrDeployNetlify(true)}
                    disabled={busy || !config?.netlifyConfigured}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 disabled:opacity-40"
                  >
                    <CloudUpload className="w-3.5 h-3.5" />
                    Auto-Deploy to Netlify
                  </button>
                </div>
                {!config?.netlifyConfigured && (
                  <p className="text-[11px] text-slate-500">
                    To enable Auto-Deploy, enter your Netlify Site ID (or <span className="font-mono">verify-megathil.netlify.app</span>) and Personal Access Token on the left, then click <strong>Save Server Config</strong>.
                  </p>
                )}
              </div>
            </section>
          </div>

          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Google Apps Script (<code className="font-mono">Code.gs v5.2 — Auto-Template Sync, Zero-Loss &amp; Privacy Hardened</code>)
                </h3>
                <p className="text-xs text-slate-500">
                  Paste into Extensions → Apps Script in your EXISTING Google Sheet, set a new long random ADMIN_KEY, and deploy as a New Version of your existing Web App so your URL stays unchanged.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(appsScriptCode);
                  setCopiedGs(true);
                  setTimeout(() => setCopiedGs(false), 1600);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium"
              >
                {copiedGs ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedGs ? 'Copied' : 'Copy Code.gs'}
              </button>
            </div>
            <pre className="max-h-64 overflow-auto p-4 rounded-lg bg-slate-950 text-slate-100 text-[11px] font-mono">
              {appsScriptCode}
            </pre>
          </section>
        </div>
      )}

      {section === 'team' && (
        <div className="grid grid-cols-1 lg:grid-cols-[360px_1fr] gap-5 items-start">
          <form
            onSubmit={handleCreateManager}
            className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 text-xs"
          >
            <div className="flex items-center gap-2 text-slate-900">
              <UserPlus className="w-4 h-4 text-indigo-600" />
              <h2 className="text-base font-semibold">Add Certificate Manager</h2>
            </div>
            <p className="text-slate-600">
              Certificate Managers can design templates and download PDFs &amp; Excel registers—with zero access to signing keys or Admin controls.
            </p>
            <label className="block space-y-1">
              <span className="font-medium text-slate-700">Name</span>
              <input
                type="text"
                required
                value={mgrName}
                onChange={(e) => setMgrName(e.target.value)}
                placeholder="Designer Name"
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-medium text-slate-700">Username or Email</span>
              <input
                type="text"
                required
                value={mgrEmail}
                onChange={(e) => setMgrEmail(e.target.value)}
                placeholder="e.g. designer1"
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-medium text-slate-700">Login PIN (4+ chars)</span>
              <input
                type="text"
                required
                minLength={4}
                value={mgrPin}
                onChange={(e) => setMgrPin(e.target.value)}
                placeholder="e.g. 4829"
                className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
              />
            </label>
            <button
              type="submit"
              className="w-full py-2.5 px-4 rounded-lg bg-indigo-600 text-white font-semibold hover:bg-indigo-700"
            >
              Grant Manager Access
            </button>
          </form>

          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-slate-700" />
              <h2 className="text-base font-semibold text-slate-900">
                Certificate Managers ({managers.length})
              </h2>
            </div>
            {!managers.length ? (
              <p className="text-xs text-slate-500 py-8 text-center border border-dashed border-slate-200 rounded-lg">
                No Certificate Managers added yet. Add one on the left or approve self-signups here.
              </p>
            ) : (
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
                {managers.map((m) => (
                  <div
                    key={m.id}
                    className="p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <div className="font-semibold text-slate-900">{m.name}</div>
                      <div className="text-slate-500">
                        {m.email} · Status:{' '}
                        <span
                          className={
                            m.status === 'active'
                              ? 'text-emerald-700 font-semibold'
                              : m.status === 'pending'
                                ? 'text-amber-700 font-semibold'
                                : 'text-red-700 font-semibold'
                          }
                        >
                          {m.status}
                        </span>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        placeholder="New PIN"
                        value={resetPins[m.id] || ''}
                        onChange={(e) =>
                          setResetPins((prev) => ({ ...prev, [m.id]: e.target.value }))
                        }
                        className="w-24 px-2 py-1 border border-slate-200 rounded font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (!resetPins[m.id] || resetPins[m.id].length < 4) return;
                          handleManagerUpdate(m.id, { pin: resetPins[m.id] });
                          setResetPins((prev) => ({ ...prev, [m.id]: '' }));
                        }}
                        className="px-2.5 py-1 rounded border border-slate-200 hover:bg-slate-50"
                      >
                        Set PIN
                      </button>
                      {m.status !== 'active' ? (
                        <button
                          type="button"
                          onClick={() => handleManagerUpdate(m.id, { status: 'active' })}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 text-white font-semibold"
                        >
                          <UserCheck className="w-3.5 h-3.5" />
                          Approve
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleManagerUpdate(m.id, { status: 'disabled' })}
                          className="px-2.5 py-1 rounded border border-slate-200 text-slate-600 hover:bg-slate-50"
                        >
                          Disable
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={async () => {
                          await fetch(`/api/admin/managers/${m.id}`, {
                            method: 'DELETE',
                            headers: { Authorization: `Bearer ${authToken}` },
                          });
                          loadAdminData();
                        }}
                        className="p-1.5 text-red-600 hover:bg-red-50 rounded"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {section === 'keys' && config && (
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 max-w-2xl">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-2">
              <KeyRound className="w-5 h-5 text-[#6d28f5]" />
              <div>
                <h2 className="text-base font-semibold text-[#071b52]">
                  Hybrid Post-Quantum Key Vault (Ed25519 + ML-DSA-65)
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Every new certificate is dual-signed with classical Ed25519 and NIST FIPS 204 ML-DSA-65. Private keys remain strictly on the server.
                </p>
              </div>
            </div>
          </div>

          <div className="p-4 bg-[#f8faff] border border-slate-200 rounded-xl space-y-2.5 text-xs">
            <div className="flex justify-between gap-4">
              <span className="text-slate-500">Algorithm Suite</span>
              <span className="font-mono font-semibold text-[#0d9488]">
                Ed25519 + {config.pqAlg || 'ML-DSA-65'} (FIPS 204)
              </span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-slate-500">Active Key ID</span>
              <span className="font-mono font-semibold text-slate-900">{config.keyId}</span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-slate-500">Created</span>
              <span className="tabular-nums text-slate-700">{config.keyCreatedAt}</span>
            </div>
            <div className="pt-2 border-t border-slate-200">
              <div className="text-slate-500 mb-1">Ed25519 Public Verification Key (32 bytes)</div>
              <div className="font-mono text-[11px] break-all text-slate-900 select-all">
                {config.publicKeyB64}
              </div>
            </div>
            {config.pqPublicKeyB64 && (
              <div className="pt-2 border-t border-slate-200">
                <div className="text-slate-500 mb-1">
                  ML-DSA-65 Post-Quantum Public Key (1,952 bytes)
                </div>
                <div className="font-mono text-[10px] break-all text-slate-700 select-all max-h-24 overflow-y-auto bg-white p-2 rounded border border-slate-200">
                  {config.pqPublicKeyB64}
                </div>
              </div>
            )}
          </div>

          {((typeof config.legacyRecordCount === 'number' && config.legacyRecordCount > 0) ||
            config.sheetUrlConfigured) && (
            <div className="p-4 bg-violet-50/70 border border-violet-200 rounded-xl space-y-3 text-xs">
              <p className="text-violet-950 leading-relaxed">
                {config.legacyRecordCount ? (
                  <>
                    <strong>{config.legacyRecordCount}</strong> certificate(s) inside the Studio vault predate ML-DSA-65.
                  </>
                ) : (
                  <>All certificates in the Studio vault are PQ-protected.</>
                )}{' '}
                {config.sheetUrlConfigured && (
                  <>
                    Your live Google Sheet certificates stay untouched (no Sheet edits, no printed QR changes)—click{' '}
                    <strong>Import &amp; Upgrade Google Sheet to PQ</strong> to pull all 500+ Sheet certificates and dual-sign them for your Netlify verification site.
                  </>
                )}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                {typeof config.legacyRecordCount === 'number' && config.legacyRecordCount > 0 && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleUpgradeLegacyPq(false)}
                    className="px-3.5 py-2 rounded-lg bg-white border border-violet-300 text-violet-900 font-semibold hover:bg-violet-100/60 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                  >
                    Upgrade Vault Only ({config.legacyRecordCount})
                  </button>
                )}
                {config.sheetUrlConfigured && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleUpgradeLegacyPq(true)}
                    className="px-4 py-2 rounded-lg bg-[#6d28f5] text-white font-semibold hover:bg-[#5b21b6] disabled:opacity-50 whitespace-nowrap cursor-pointer"
                  >
                    {busy ? 'Upgrading...' : 'Import & Upgrade Google Sheet to PQ'}
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleRotateKey}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Rotate Hybrid Keypairs
            </button>
          </div>
        </section>
      )}

      {section === 'lms' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 text-xs">
            <div className="flex items-center gap-2">
              <Code2 className="w-4 h-4 text-indigo-600" />
              <h2 className="text-base font-semibold text-slate-900">
                Megathil Mobile App &amp; LMS Portal API Keys
              </h2>
            </div>
            <p className="text-slate-600">
              Issue certificates automatically when a student completes a course inside your Megathil LMS or mobile app. Every API call signs a QR URL and syncs to Google Sheets.
            </p>

            <div className="flex gap-2">
              <input
                type="text"
                value={lmsLabel}
                onChange={(e) => setLmsLabel(e.target.value)}
                placeholder="Key label (e.g. Megathil Mobile App)"
                className="flex-1 px-3 py-2 border border-slate-200 rounded-lg"
              />
              <button
                type="button"
                onClick={handleCreateLmsKey}
                className="px-4 py-2 rounded-lg bg-indigo-600 text-white font-semibold hover:bg-indigo-700 whitespace-nowrap"
              >
                Create API Key
              </button>
            </div>

            {newApiKeyPlain && (
              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg space-y-1.5">
                <div className="font-semibold text-emerald-900">
                  Copy your new API key now (shown once):
                </div>
                <div className="font-mono text-[11px] break-all select-all text-slate-900">
                  {newApiKeyPlain}
                </div>
                <button
                  type="button"
                  onClick={handleTestLmsIssue}
                  className="mt-1 px-3 py-1.5 rounded bg-emerald-700 text-white font-semibold"
                >
                  Test Live LMS Issue
                </button>
              </div>
            )}

            <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
              {lmsKeys.map((k) => (
                <div key={k.id} className="p-3 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-slate-900">{k.label}</div>
                    <div className="font-mono text-slate-500">{k.prefix}</div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await fetch(`/api/admin/lms-keys/${k.id}`, {
                        method: 'DELETE',
                        headers: { Authorization: `Bearer ${authToken}` },
                      });
                      loadAdminData();
                    }}
                    className="p-1.5 text-red-600 hover:bg-red-50 rounded"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </section>

          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 text-xs">
            <h3 className="text-sm font-semibold text-slate-900">
              Integration Example (Megathil Mobile / LMS)
            </h3>
            <pre className="p-4 rounded-lg bg-slate-950 text-slate-100 font-mono text-[11px] overflow-x-auto leading-relaxed">
{`// Issue certificate automatically on course completion
const res = await fetch('${window.location.origin}/api/v1/certificates/issue', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'x-api-key': 'YOUR_MEGATHIL_LMS_API_KEY'
  },
  body: JSON.stringify({
    studentName: 'Aarav Karthik',
    department: 'B.E. Computer Science',
    year: '2026',
    program: 'Campus to Confidence',
    templateId: 'megathil'
  })
});
const { certificateId, verifyUrl } = await res.json();

// Fetch certificate status inside Mobile App profile
await fetch('${window.location.origin}/api/v1/certificates/' + certificateId, {
  headers: { 'x-api-key': 'YOUR_MEGATHIL_LMS_API_KEY' }
});`}
            </pre>
            {testLmsResult && (
              <pre className="p-3 rounded-lg bg-slate-900 text-emerald-300 font-mono text-[11px] overflow-x-auto">
                {testLmsResult}
              </pre>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
