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
      <section className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-[0_20px_50px_-34px_rgba(11,45,138,0.28)]">
        <div className="h-1 w-full mgt-spectrum-bar" />
        <div
          className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 bg-white/95"
        >
          <img
            src="/assets/cert/megathil.png"
            alt="Megathil"
            className="h-9 w-auto object-contain"
            referrerPolicy="no-referrer"
          />
          <div className="flex items-center gap-4 text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#0d9488]">
              <ShieldCheck className="w-4 h-4" />
              Tamper-proof registry
            </span>
            <a
              href="mailto:contactus@megathil.com"
              className="hidden sm:inline font-medium text-slate-600 hover:text-[#0b2d8a]"
            >
              contactus@megathil.com
            </a>
          </div>
        </div>

        <div
          className="p-7 md:p-9 space-y-5 text-center"
          style={{
            background:
              'radial-gradient(680px 260px at 14% 0%, rgba(15, 184, 156, 0.10), transparent 65%), radial-gradient(640px 260px at 88% 0%, rgba(109, 40, 245, 0.09), transparent 65%), radial-gradient(520px 220px at 50% 100%, rgba(232, 72, 156, 0.05), transparent 70%), #f8faff',
          }}
        >
          <div className="space-y-2 max-w-2xl mx-auto">
            <h1 className="text-2xl md:text-3xl font-extrabold text-[#071b52] font-display tracking-tight">
              Verify a{' '}
              <span
                className="bg-clip-text text-transparent"
                style={{
                  backgroundImage:
                    'linear-gradient(95deg, #0b2d8a 0%, #6d28f5 55%, #0fb89c 100%)',
                }}
              >
                Certificate
              </span>
            </h1>
            <p className="text-sm text-slate-600">
              Live preview of your public{' '}
              <code className="font-mono text-xs bg-white px-1.5 py-0.5 rounded border border-slate-200 text-[#0b2d8a]">
                verify-megathil.netlify.app
              </code>{' '}
              portal.
            </p>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              runVerification(queryInput);
            }}
            className="max-w-2xl mx-auto flex flex-col sm:flex-row sm:flex-wrap gap-2 p-2 bg-white border border-slate-200 rounded-2xl shadow-[0_18px_38px_-26px_rgba(11,45,138,0.32)] transition-shadow focus-within:ring-4 focus-within:ring-[#0fb89c]/15 focus-within:border-[#6d28f5]/40"
          >
            <input
              type="text"
              value={queryInput}
              onChange={(e) => setQueryInput(e.target.value)}
              placeholder="Enter Certificate ID (e.g. MGT-2026-0001-K7Q2M9) or scan URL..."
              className="flex-1 min-w-0 sm:min-w-[240px] px-3.5 py-3 sm:py-2.5 bg-slate-50/70 sm:bg-transparent border border-slate-200 sm:border-0 rounded-xl font-mono text-base sm:text-xs text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:outline-none"
            />
            <button
              type="submit"
              disabled={busy}
              className="px-5 py-3 sm:py-2.5 rounded-xl mgt-brand-btn text-white text-sm sm:text-xs font-semibold disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer transition-transform active:scale-[0.97]"
            >
              {busy ? 'Checking...' : 'Verify Credential'}
            </button>
            <button
              type="button"
              onClick={simulateTamper}
              disabled={!signedRecords.length}
              className="px-3.5 py-3 sm:py-2.5 rounded-xl border border-rose-200 text-rose-700 bg-rose-50/70 text-sm sm:text-xs font-semibold hover:bg-rose-50 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer transition-transform active:scale-[0.97]"
            >
              Simulate Tamper
            </button>
          </form>

          {signedRecords.length > 0 && (
            <div className="flex flex-wrap items-center justify-center gap-2 text-xs pt-1">
              <span className="text-slate-500 font-medium">Quick test student:</span>
              {signedRecords.slice(0, 5).map((rec) => (
                <button
                  key={rec.id}
                  type="button"
                  onClick={() => {
                    setQueryInput(rec.verifyUrl);
                    runVerification(rec.verifyUrl);
                  }}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:border-[#0b2d8a]/40 hover:text-[#0b2d8a] text-slate-700 font-medium transition-colors cursor-pointer"
                >
                  {rec.publicFields['Student Name'] || rec.id}
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      {result && (
        <section className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-[0_20px_50px_-36px_rgba(11,45,138,0.28)]">
          <div className="h-1 w-full mgt-spectrum-bar" />
          <div className="p-6 space-y-5">
            <div
              className={`flex flex-wrap items-start justify-between gap-4 p-4 rounded-xl border ${
                result.valid
                  ? 'bg-gradient-to-r from-[#ecfdf5] to-[#f0fdfa] border-[#99f6e4]'
                  : 'bg-red-50/80 border-red-200'
              }`}
            >
              <div className="flex items-start gap-3">
                <div
                  className={`w-9 h-9 rounded-full grid place-items-center shrink-0 mt-0.5 ${
                    result.valid ? 'bg-[#ccfbf1] text-[#0d9488]' : 'bg-red-100 text-red-700'
                  }`}
                >
                  {result.valid ? (
                    <ShieldCheck className="w-5 h-5" />
                  ) : result.status === 'tampered' ? (
                    <AlertOctagon className="w-5 h-5" />
                  ) : (
                    <ShieldAlert className="w-5 h-5" />
                  )}
                </div>
                <div>
                  <h2
                    className={`text-base font-bold font-display ${
                      result.valid ? 'text-[#065f46]' : 'text-red-900'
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
                  className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {result.status === 'revoked' ? 'Restore Valid Status' : 'Revoke Certificate'}
                </button>
              )}
            </div>

            {result.payload && (
              <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                <div className="p-3 rounded-xl bg-[#f8faff] border border-slate-200/80">
                  <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Certificate ID
                  </dt>
                  <dd className="text-sm font-mono font-semibold text-[#071b52] mt-1 tabular-nums break-all">
                    {result.payload.id}
                  </dd>
                </div>
                <div className="p-3 rounded-xl bg-[#f8faff] border border-slate-200/80">
                  <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Issued Date
                  </dt>
                  <dd className="text-sm font-semibold text-slate-900 mt-1 tabular-nums">
                    {result.payload.iss}
                  </dd>
                </div>
                <div className="p-3 rounded-xl bg-[#f8faff] border border-slate-200/80">
                  <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Security
                  </dt>
                  <dd className="text-sm font-semibold text-[#0d9488] mt-1">
                    {result.pqVerified ? 'Ed25519 + ML-DSA-65' : 'Ed25519'}
                  </dd>
                </div>
                {Object.entries(result.payload.d).map(([k, v]) => (
                  <div
                    key={k}
                    className="p-3 rounded-xl bg-[#f8faff] border border-slate-200/80"
                  >
                    <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      {k}
                    </dt>
                    <dd className="text-sm font-semibold text-slate-900 mt-1">{v}</dd>
                  </div>
                ))}
              </dl>
            )}

            {result.valid && matchedTemplate && reconstructedRow && (
              <div className="space-y-4 pt-2 border-t border-slate-100">
                <div className="bg-slate-100/90 border border-slate-200 rounded-xl p-3">
                  <canvas
                    id="cert-print-surface"
                    ref={canvasRef}
                    className="w-full h-auto rounded-lg bg-white shadow-sm"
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
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl mgt-brand-btn text-white text-xs font-semibold cursor-pointer"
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
                      className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download PNG
                    </button>
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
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
                      className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      {copied ? (
                        <Check className="w-3.5 h-3.5 text-[#0d9488]" />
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
          </div>
        </section>
      )}

      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 space-y-1.5 shadow-[0_10px_24px_-22px_rgba(15,184,156,0.55)]">
          <div className="text-xs font-mono font-bold text-[#0d9488]">01</div>
          <h3 className="text-sm font-bold text-[#071b52] font-display">
            Tamper-Evident Signatures
          </h3>
          <p className="text-xs text-slate-600">
            Every certificate ID is paired with a digital signature verified silently against our registry.
          </p>
        </div>
        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 space-y-1.5 shadow-[0_10px_24px_-22px_rgba(109,40,245,0.5)]">
          <div className="text-xs font-mono font-bold text-[#6d28f5]">02</div>
          <h3 className="text-sm font-bold text-[#071b52] font-display">
            Clean Camera QR Scan
          </h3>
          <p className="text-xs text-slate-600">
            Short verification URLs create crisp, uncluttered QR codes for instant scanning on mobile cameras.
          </p>
        </div>
        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 space-y-1.5 shadow-[0_10px_24px_-22px_rgba(232,72,156,0.5)]">
          <div className="text-xs font-mono font-bold text-[#db2777]">03</div>
          <h3 className="text-sm font-bold text-[#071b52] font-display">
            Live Google Sheet Sync
          </h3>
          <p className="text-xs text-slate-600">
            Changes and revocations in your synced Google Sheet reflect immediately on the public site.
          </p>
        </div>
      </section>
    </div>
  );
};
