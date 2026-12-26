import React, { useEffect, useRef, useState } from 'react';
import {
  AlertOctagon,
  Check,
  Copy,
  Download,
  Printer,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { fromBase64Url, toBase64Url, utf8Decode, utf8Encode } from '../lib/crypto';
import { exportSinglePdf, renderCertificateCanvas } from '../lib/renderer';
import type {
  CertTemplate,
  SignedCertificate,
  StudentRow,
  VerificationResult,
} from '../types/cert';

interface VerifyWorkspaceProps {
  authToken: string;
  isAdmin: boolean;
  templates: CertTemplate[];
  signedRecords: SignedCertificate[];
  initialRecord?: SignedCertificate | null;
  baseUrl: string;
  onStatusChanged: () => void;
}

export const VerifyWorkspace: React.FC<VerifyWorkspaceProps> = ({
  authToken,
  isAdmin,
  templates,
  signedRecords,
  initialRecord,
  baseUrl,
  onStatusChanged,
}) => {
  const [queryInput, setQueryInput] = useState(
    initialRecord?.verifyUrl || signedRecords[0]?.verifyUrl || ''
  );
  const [result, setResult] = useState<VerificationResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const runVerification = async (raw: string) => {
    const inp = raw.trim();
    if (!inp) return;
    setBusy(true);
    try {
      const res = await fetch('/api/public/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: inp }),
      });
      const data = (await res.json()) as VerificationResult;
      setResult(data);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (initialRecord) {
      setQueryInput(initialRecord.verifyUrl);
      runVerification(initialRecord.verifyUrl);
    } else if (signedRecords[0] && !result) {
      setQueryInput(signedRecords[0].verifyUrl);
      runVerification(signedRecords[0].verifyUrl);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialRecord]);

  const simulateTamper = () => {
    const matched = signedRecords.find(
      (r) => r.verifyUrl === queryInput.trim() || r.id === queryInput.trim()
    ) || signedRecords[0];
    if (!matched) return;
    const [pB64, sigB64] = matched.token.split('.');
    try {
      const payload = JSON.parse(utf8Decode(fromBase64Url(pB64)));
      const origName = String(payload.d?.['Student Name'] || 'Student');
      payload.d = {
        ...payload.d,
        'Student Name': origName.endsWith(' (Altered)')
          ? origName.replace(' (Altered)', '')
          : `${origName} (Altered)`,
      };
      const tamperedToken = `${toBase64Url(utf8Encode(JSON.stringify(payload)))}.${sigB64}`;
      const tamperedUrl = `${baseUrl.replace(/\/+$/, '')}/#p=${tamperedToken}`;
      setQueryInput(tamperedUrl);
      runVerification(tamperedUrl);
    } catch {
      // ignore
    }
  };

  const handleToggleRevoke = async () => {
    if (!result?.payload?.id) return;
    const nextStatus = result.status === 'revoked' ? 'valid' : 'revoked';
    await fetch(`/api/admin/certificates/${encodeURIComponent(result.payload.id)}/status`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({ status: nextStatus }),
    });
    await runVerification(queryInput);
    onStatusChanged();
  };

  const matchedTemplate =
    templates.find((t) => t.id === result?.payload?.t) || templates[0];

  const reconstructedRow: StudentRow | null = result?.payload
    ? {
        'Certificate ID': result.payload.id,
        'Issued Date': result.payload.iss,
        ...result.payload.d,
      }
    : null;

  useEffect(() => {
    let cancelled = false;
    const cv = canvasRef.current;
    if (!cv || !result?.valid || !matchedTemplate || !reconstructedRow) return;
    const draw = () => {
      if (cancelled) return;
      renderCertificateCanvas(cv, matchedTemplate, reconstructedRow, queryInput, {
        scale: 0.7,
      }).catch(() => {});
    };
    draw();
    document.fonts?.ready.then(draw).catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [result, matchedTemplate, reconstructedRow, queryInput]);

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <section className="bg-white border border-slate-200 rounded-xl p-7 space-y-5">
        <div className="space-y-1.5">
          <div className="text-xs font-semibold text-amber-700">
            Official Credential Verification Registry
          </div>
          <h1 className="text-2xl font-bold text-slate-950 font-display">
            Verify Official Megathil Credentials
          </h1>
          <p className="text-sm text-slate-600 max-w-2xl">
            Live preview of your public <code className="font-mono">verify-megathil.netlify.app</code> website. Public keys remain hidden from visitors and verification runs silently against your signed register.
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            runVerification(queryInput);
          }}
          className="flex flex-wrap gap-2 p-2 bg-slate-50 border border-slate-200 rounded-xl"
        >
          <input
            type="text"
            value={queryInput}
            onChange={(e) => setQueryInput(e.target.value)}
            placeholder="Enter Certificate ID (e.g. MGT-2026-0001-K7Q2M9) or scan URL..."
            className="flex-1 min-w-[260px] px-3.5 py-2.5 bg-white border border-slate-200 rounded-lg font-mono text-xs"
          />
          <button
            type="submit"
            disabled={busy}
            className="px-5 py-2.5 rounded-lg bg-[#1b2a47] text-white text-xs font-semibold hover:bg-slate-900 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {busy ? 'Checking...' : 'Verify Credential'}
          </button>
          <button
            type="button"
            onClick={simulateTamper}
            disabled={!signedRecords.length}
            className="px-3.5 py-2.5 rounded-lg border border-red-200 text-red-700 bg-red-50/50 text-xs font-semibold hover:bg-red-50 disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            Simulate Tamper Check
          </button>
        </form>

        {signedRecords.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-slate-500">Quick test student:</span>
            {signedRecords.slice(0, 5).map((rec) => (
              <button
                key={rec.id}
                type="button"
                onClick={() => {
                  setQueryInput(rec.verifyUrl);
                  runVerification(rec.verifyUrl);
                }}
                className="px-2.5 py-1 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-medium"
              >
                {rec.publicFields['Student Name'] || rec.id}
              </button>
            ))}
          </div>
        )}
      </section>

      {result && (
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div
            className={`flex flex-wrap items-start justify-between gap-4 p-4 rounded-xl border ${
              result.valid
                ? 'bg-emerald-50/70 border-emerald-200'
                : 'bg-red-50/70 border-red-200'
            }`}
          >
            <div className="flex items-start gap-3">
              {result.valid ? (
                <ShieldCheck className="w-6 h-6 text-emerald-700 shrink-0 mt-0.5" />
              ) : result.status === 'tampered' ? (
                <AlertOctagon className="w-6 h-6 text-red-700 shrink-0 mt-0.5" />
              ) : (
                <ShieldAlert className="w-6 h-6 text-red-700 shrink-0 mt-0.5" />
              )}
              <div>
                <h2
                  className={`text-base font-bold ${
                    result.valid ? 'text-emerald-900' : 'text-red-900'
                  }`}
                >
                  {result.headline}
                </h2>
                <p className="text-sm text-slate-700 mt-0.5">{result.detail}</p>
              </div>
            </div>

            {isAdmin && result.payload && (
              <button
                type="button"
                onClick={handleToggleRevoke}
                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                {result.status === 'revoked' ? 'Restore Valid Status' : 'Revoke Certificate'}
              </button>
            )}
          </div>

          {result.payload && (
            <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-1 border-t border-slate-200">
              <div className="pt-3">
                <dt className="text-xs text-slate-500">Certificate ID</dt>
                <dd className="text-sm font-mono font-semibold text-slate-900 mt-0.5 tabular-nums">
                  {result.payload.id}
                </dd>
              </div>
              <div className="pt-3">
                <dt className="text-xs text-slate-500">Issued Date</dt>
                <dd className="text-sm font-semibold text-slate-900 mt-0.5 tabular-nums">
                  {result.payload.iss}
                </dd>
              </div>
              {Object.entries(result.payload.d).map(([k, v]) => (
                <div key={k} className="pt-3">
                  <dt className="text-xs text-slate-500">{k}</dt>
                  <dd className="text-sm font-semibold text-slate-900 mt-0.5">{v}</dd>
                </div>
              ))}
            </dl>
          )}

          {result.valid && matchedTemplate && reconstructedRow && (
            <div className="space-y-4 pt-2 border-t border-slate-200">
              <div className="bg-slate-100 border border-slate-200 rounded-lg p-3">
                <canvas
                  id="cert-print-surface"
                  ref={canvasRef}
                  className="w-full h-auto rounded bg-white shadow-sm"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      exportSinglePdf(
                        matchedTemplate,
                        reconstructedRow,
                        queryInput,
                        `${result.payload!.id}.pdf`
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1b2a47] text-white text-xs font-semibold hover:bg-slate-900"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download Official PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const cv = canvasRef.current;
                      if (!cv) return;
                      const a = document.createElement('a');
                      a.href = cv.toDataURL('image/png');
                      a.download = `${result.payload!.id}.png`;
                      a.click();
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download PNG
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    Print
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(queryInput);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1600);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    {copied ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    {copied ? 'Link Copied' : 'Copy Verify Link'}
                  </button>
                </div>
                <span className="text-xs text-slate-500 tabular-nums">
                  Verified {result.checkedAt}
                </span>
              </div>
            </div>
          )}
        </section>
      )}

      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1.5">
          <div className="text-xs font-mono font-semibold text-amber-700">01</div>
          <h3 className="text-sm font-semibold text-slate-900">Tamper-Evident Signatures</h3>
          <p className="text-xs text-slate-600">
            Every certificate ID is paired with a digital signature verified silently against our registry.
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1.5">
          <div className="text-xs font-mono font-semibold text-amber-700">02</div>
          <h3 className="text-sm font-semibold text-slate-900">Clean Camera QR Scan</h3>
          <p className="text-xs text-slate-600">
            Short verification URLs create large, uncluttered QR modules for instant scanning on mobile cameras.
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1.5">
          <div className="text-xs font-mono font-semibold text-amber-700">03</div>
          <h3 className="text-sm font-semibold text-slate-900">Live Google Sheet Sync</h3>
          <p className="text-xs text-slate-600">
            Changes and revocations in your synced Google Sheet reflect immediately on the public site.
          </p>
        </div>
      </section>
    </div>
  );
};
