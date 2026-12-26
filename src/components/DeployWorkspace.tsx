import React, { useMemo, useState } from 'react';
import { Check, CloudUpload, Copy, Download, ExternalLink, PlugZap } from 'lucide-react';
import {
  buildAppsScriptSource,
  pingSheetApi,
  publishBatchToSheet,
  updateSheetCertificateStatus,
} from '../lib/appsScript';
import type {
  CertTemplate,
  SignedCertificate,
  SigningKeyBundle,
  SiteConfig,
} from '../types/cert';

interface DeployWorkspaceProps {
  siteConfig: SiteConfig;
  onChangeSiteConfig: (cfg: SiteConfig) => void;
  keyBundle: SigningKeyBundle;
  activeTemplate: CertTemplate;
  signedRecords: SignedCertificate[];
  onExportNetlifyZip: () => void;
}

export const DeployWorkspace: React.FC<DeployWorkspaceProps> = ({
  siteConfig,
  onChangeSiteConfig,
  keyBundle,
  activeTemplate,
  signedRecords,
  onExportNetlifyZip,
}) => {
  const [copiedGs, setCopiedGs] = useState(false);
  const [sheetBusy, setSheetBusy] = useState(false);
  const [sheetFeedback, setSheetFeedback] = useState<string | null>(null);

  const appsScriptCode = useMemo(
    () => buildAppsScriptSource(keyBundle.publicKeyB64, keyBundle.keyId),
    [keyBundle.publicKeyB64, keyBundle.keyId]
  );

  const handleCopyGs = () => {
    navigator.clipboard?.writeText(appsScriptCode);
    setCopiedGs(true);
    setTimeout(() => setCopiedGs(false), 1800);
  };

  const handleDownloadGs = () => {
    const blob = new Blob([appsScriptCode], { type: 'text/plain;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'Code.gs';
    a.click();
  };

  const handlePing = async () => {
    if (!siteConfig.sheetApiUrl.trim() || !siteConfig.adminKey.trim()) {
      setSheetFeedback('Enter both your Apps Script Web App URL and Admin Key first.');
      return;
    }
    setSheetBusy(true);
    setSheetFeedback(null);
    try {
      const res = await pingSheetApi(siteConfig.sheetApiUrl, siteConfig.adminKey);
      if (res.ok) {
        setSheetFeedback(`Connected to Google Sheet. ${res.count ?? 0} certificates currently logged.`);
      } else {
        setSheetFeedback(res.error || 'Connection failed.');
      }
    } catch (err) {
      setSheetFeedback(err instanceof Error ? err.message : 'Network error reaching Apps Script.');
    } finally {
      setSheetBusy(false);
    }
  };

  const handlePublishBatch = async (overwrite = false) => {
    if (!siteConfig.sheetApiUrl.trim() || !siteConfig.adminKey.trim()) {
      setSheetFeedback('Enter both your Apps Script Web App URL and Admin Key first.');
      return;
    }
    if (!signedRecords.length) {
      setSheetFeedback('Sign a certificate batch first in Batch & Sign.');
      return;
    }
    setSheetBusy(true);
    setSheetFeedback(null);
    try {
      const res = await publishBatchToSheet({
        sheetApiUrl: siteConfig.sheetApiUrl,
        adminKey: siteConfig.adminKey,
        records: signedRecords,
        template: activeTemplate,
        site: siteConfig,
        overwrite,
      });
      if (res.ok) {
        setSheetFeedback(
          `Synced to Google Sheet: ${res.added ?? 0} added, ${res.updated ?? 0} updated, ${res.skipped ?? 0} unchanged.`
        );
      } else if (res.duplicateCount) {
        setSheetFeedback(
          `${res.duplicateCount} IDs already exist with different data. Click "Publish (Overwrite Existing)" if intentional.`
        );
      } else {
        setSheetFeedback(res.error || 'Publish failed.');
      }
    } catch (err) {
      setSheetFeedback(err instanceof Error ? err.message : 'Network error publishing to Sheet.');
    } finally {
      setSheetBusy(false);
    }
  };

  const handleSyncRevocations = async () => {
    if (!siteConfig.sheetApiUrl.trim() || !siteConfig.adminKey.trim() || !signedRecords.length) {
      return;
    }
    setSheetBusy(true);
    try {
      const res = await updateSheetCertificateStatus({
        sheetApiUrl: siteConfig.sheetApiUrl,
        adminKey: siteConfig.adminKey,
        updates: signedRecords.map((r) => ({ id: r.id, status: r.status })),
      });
      if (res.ok) {
        setSheetFeedback(`Updated ${res.changed ?? 0} status records in Google Sheet.`);
      } else {
        setSheetFeedback(res.error || 'Could not sync statuses.');
      }
    } catch (err) {
      setSheetFeedback(err instanceof Error ? err.message : 'Error updating Sheet status.');
    } finally {
      setSheetBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
        {/* Netlify Static Package Settings */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                1. Netlify Verification Portal (Static Edge)
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Generates a self-contained <code className="font-mono">verification-website.zip</code> with bundled Ed25519 verification, PDF generator, <code className="font-mono">noindex</code> headers, and sharded lookup fallback.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span className="text-slate-600 font-medium">Organization Name</span>
                <input
                  type="text"
                  value={siteConfig.orgName}
                  onChange={(e) => onChangeSiteConfig({ ...siteConfig, orgName: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-600 font-medium">Netlify Portal Base URL</span>
                <input
                  type="url"
                  value={siteConfig.baseUrl}
                  onChange={(e) => onChangeSiteConfig({ ...siteConfig, baseUrl: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                />
              </label>
              <label className="space-y-1 sm:col-span-2">
                <span className="text-slate-600 font-medium">Portal Headline</span>
                <input
                  type="text"
                  value={siteConfig.headline}
                  onChange={(e) => onChangeSiteConfig({ ...siteConfig, headline: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </label>
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={siteConfig.allowDownloads}
                onChange={(e) =>
                  onChangeSiteConfig({ ...siteConfig, allowDownloads: e.target.checked })
                }
                className="rounded border-slate-300 text-indigo-600"
              />
              Allow verified visitors to download PDF, PNG, and Print copies
            </label>

            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600 space-y-1">
              <div className="font-semibold text-slate-800">Included inside Netlify ZIP:</div>
              <div>
                • <code className="font-mono">index.html</code> (Ed25519 key{' '}
                <code className="font-mono">{keyBundle.keyId}</code> embedded, zero crypto CDN)
              </div>
              <div>
                • <code className="font-mono">vendor/nacl-fast.min.js</code> &amp;{' '}
                <code className="font-mono">vendor/jspdf.umd.min.js</code>
              </div>
              <div>
                • <code className="font-mono">templates.json</code>,{' '}
                <code className="font-mono">revoked.json</code> &amp; sharded{' '}
                <code className="font-mono">index/*.json</code>
              </div>
              <div>
                • <code className="font-mono">_headers</code> (<code className="font-mono">X-Robots-Tag: noindex</code>) &amp; <code className="font-mono">robots.txt</code>
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-200 flex items-center justify-between gap-3">
            <a
              href="https://app.netlify.com/drop"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              Open Netlify Drop
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
            <button
              type="button"
              onClick={onExportNetlifyZip}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Export Netlify ZIP
            </button>
          </div>
        </section>

        {/* Google Sheet Team Review Register */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                2. Google Sheet Team Review &amp; Revocation Register
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Syncs human-readable student rows to Google Sheets so your team can review batches, audit issuances, or flip Status to <code className="font-mono">revoked</code>.
              </p>
            </div>

            <div className="space-y-3 text-xs">
              <label className="block space-y-1">
                <span className="text-slate-600 font-medium">
                  Apps Script Web App URL (<code className="font-mono">/exec</code>)
                </span>
                <input
                  type="url"
                  value={siteConfig.sheetApiUrl}
                  onChange={(e) =>
                    onChangeSiteConfig({ ...siteConfig, sheetApiUrl: e.target.value })
                  }
                  placeholder="https://script.google.com/macros/s/.../exec"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-slate-600 font-medium">
                  Admin Key (kept in memory for this session only)
                </span>
                <input
                  type="password"
                  value={siteConfig.adminKey}
                  onChange={(e) => onChangeSiteConfig({ ...siteConfig, adminKey: e.target.value })}
                  placeholder="Matches ADMIN_KEY inside your Code.gs"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                />
              </label>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handlePing}
                disabled={sheetBusy}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <PlugZap className="w-3.5 h-3.5" />
                Test Connection
              </button>
              <button
                type="button"
                onClick={() => handlePublishBatch(false)}
                disabled={sheetBusy || !signedRecords.length}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-40"
              >
                <CloudUpload className="w-3.5 h-3.5" />
                Push Batch to Sheet ({signedRecords.length})
              </button>
              <button
                type="button"
                onClick={handleSyncRevocations}
                disabled={sheetBusy || !signedRecords.length}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
              >
                Sync Statuses
              </button>
            </div>

            {sheetFeedback && (
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-800">
                {sheetFeedback}
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-slate-200 text-xs text-slate-500">
            Improvements over v1: uses <code className="font-mono">TextFinder</code> instead of scanning all rows, caches revocations &amp; templates in <code className="font-mono">CacheService</code>, and logs an <code className="font-mono">AuditLog</code> tab.
          </div>
        </section>
      </div>

      {/* Upgraded Apps Script Code Viewer */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Upgraded Google Apps Script (<code className="font-mono">Code.gs</code>)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Pre-configured with your active Ed25519 Public Key (<code className="font-mono">{keyBundle.keyId}</code>). Paste into Extensions → Apps Script in your Google Sheet.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopyGs}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              {copiedGs ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedGs ? 'Copied Code.gs' : 'Copy Code.gs'}
            </button>
            <button
              type="button"
              onClick={handleDownloadGs}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Download className="w-3.5 h-3.5" />
              Download Code.gs
            </button>
          </div>
        </div>
        <pre className="max-h-80 overflow-auto p-4 rounded-lg bg-slate-950 text-slate-100 text-[11px] leading-relaxed font-mono">
          {appsScriptCode}
        </pre>
      </section>
    </div>
  );
};
