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
import {
  fromBase64Url,
  slugifyId,
  toBase64Url,
  utf8Decode,
  utf8Encode,
  verifySignedToken,
} from '../lib/crypto';
import { exportSinglePdf, renderCertificateCanvas } from '../lib/renderer';
import type {
  CertTemplate,
  SignedCertificate,
  SigningKeyBundle,
  SiteConfig,
  StudentRow,
  VerificationResult,
} from '../types/cert';

interface VerifyWorkspaceProps {
  templates: CertTemplate[];
  keyBundle: SigningKeyBundle;
  siteConfig: SiteConfig;
  signedRecords: SignedCertificate[];
  initialRecord?: SignedCertificate | null;
  onToggleRevoke: (id: string) => void;
}

export const VerifyWorkspace: React.FC<VerifyWorkspaceProps> = ({
  templates,
  keyBundle,
  siteConfig,
  signedRecords,
  initialRecord,
  onToggleRevoke,
}) => {
  const [queryInput, setQueryInput] = useState(
    initialRecord?.verifyUrl || signedRecords[0]?.verifyUrl || ''
  );
  const [result, setResult] = useState<VerificationResult | null>(null);
  const [copied, setCopied] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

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

  // Re-evaluate if signedRecords revocation state changes
  useEffect(() => {
    if (queryInput.trim()) {
      runVerification(queryInput);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signedRecords]);

  const runVerification = (raw: string) => {
    const inp = raw.trim();
    if (!inp) return;

    const revokedSlugs = new Set(
      signedRecords.filter((r) => r.status === 'revoked').map((r) => r.slug)
    );

    // 1. Token / signed URL verification (Option 1 offline Ed25519)
    if (inp.includes('.') && (inp.includes('#p=') || inp.length > 44)) {
      const res = verifySignedToken(inp, keyBundle.publicKeyB64, keyBundle.keyId, revokedSlugs);
      setResult(res);
      return;
    }

    // 2. Fallback: Manual ID lookup against batch register (mirrors Netlify shard / Google Sheet lookup)
    const slug = slugifyId(inp);
    const match = signedRecords.find((r) => r.slug === slug);
    const checkedAt = new Date().toLocaleString();
    if (!match) {
      setResult({
        valid: false,
        status: 'invalid_format',
        headline: 'Certificate not found',
        detail: `No record matching "${inp}" exists in the active register. Scan the signed QR code or verify the full Certificate ID.`,
        checkedAt,
      });
      return;
    }

    if (match.status === 'revoked') {
      setResult({
        valid: false,
        status: 'revoked',
        headline: 'Certificate has been revoked',
        detail: `Certificate ID ${match.id} is marked revoked in the review register.`,
        payload: {
          v: 1,
          id: match.id,
          t: match.templateId,
          iss: match.issuedAt,
          k: match.keyId,
          d: match.publicFields,
        },
        keyMatched: true,
        revocationCheckedVia: 'local',
        checkedAt,
      });
      return;
    }

    setResult({
      valid: true,
      status: 'valid',
      headline: `Verified in ${siteConfig.orgName} register`,
      detail: `Certificate ID ${match.id} is active and matches Ed25519 key ${match.keyId}.`,
      payload: {
        v: 1,
        id: match.id,
        t: match.templateId,
        iss: match.issuedAt,
        k: match.keyId,
        d: match.publicFields,
      },
      keyMatched: true,
      revocationCheckedVia: 'local',
      checkedAt,
    });
  };

  const simulateTamper = () => {
    const source = queryInput.trim() || signedRecords[0]?.verifyUrl || '';
    const m = source.match(/([A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+)/);
    if (!m) return;
    const [pB64, sigB64] = m[1].split('.');
    try {
      const payload = JSON.parse(utf8Decode(fromBase64Url(pB64)));
      const origName = String(payload.d?.['Student Name'] || 'Student');
      payload.d = {
        ...payload.d,
        'Student Name': origName.endsWith(' X') ? origName.slice(0, -2) : `${origName} (Altered)`,
      };
      const tamperedToken = `${toBase64Url(utf8Encode(JSON.stringify(payload)))}.${sigB64}`;
      const tamperedUrl = `${siteConfig.baseUrl.replace(/\/+$/, '')}/#p=${tamperedToken}`;
      setQueryInput(tamperedUrl);
      runVerification(tamperedUrl);
    } catch {
      // ignore
    }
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
        scale: 0.75,
      }).catch(() => {});
    };
    draw();
    document.fonts?.ready.then(draw).catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [result, matchedTemplate, reconstructedRow, queryInput]);

  const handleDownloadPng = () => {
    const cv = canvasRef.current;
    if (!cv || !result?.payload) return;
    const a = document.createElement('a');
    a.href = cv.toDataURL('image/png');
    a.download = `${result.payload.id}.png`;
    a.click();
  };

  const handleCopyLink = () => {
    navigator.clipboard?.writeText(queryInput);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              Live Verification Portal Simulator
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Simulates the exact Netlify verification experience: offline Ed25519 signature verification + Google Sheet revocation check + live canvas rendering.
            </p>
          </div>
          <span className="font-mono text-xs text-slate-600 whitespace-nowrap shrink-0">
            Active Public Key: {keyBundle.keyId}
          </span>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            runVerification(queryInput);
          }}
          className="flex flex-wrap gap-2"
        >
          <input
            type="text"
            value={queryInput}
            onChange={(e) => setQueryInput(e.target.value)}
            placeholder="Paste signed QR URL (#p=...) or enter Certificate ID..."
            className="flex-1 min-w-[260px] px-3.5 py-2.5 border border-slate-300 rounded-lg font-mono text-xs"
          />
          <button
            type="submit"
            className="px-4 py-2.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 whitespace-nowrap shrink-0"
          >
            Verify Credential
          </button>
          <button
            type="button"
            onClick={simulateTamper}
            disabled={!signedRecords.length}
            className="px-3.5 py-2.5 rounded-lg border border-red-200 text-red-700 bg-red-50/50 text-xs font-semibold hover:bg-red-50 disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            Simulate Tampered QR
          </button>
        </form>

        {signedRecords.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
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

            {result.payload && signedRecords.some((r) => r.id === result.payload?.id) && (
              <button
                type="button"
                onClick={() => onToggleRevoke(result.payload!.id)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                {result.status === 'revoked' ? 'Restore Valid Status' : 'Test Revocation'}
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
                <dt className="text-xs text-slate-500">Ed25519 Key ID</dt>
                <dd className="text-sm font-mono font-semibold text-slate-900 mt-0.5">
                  {result.payload.k}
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
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download PDF
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadPng}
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
                    onClick={handleCopyLink}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? 'Link Copied' : 'Copy Verify URL'}
                  </button>
                </div>
                <span className="text-xs text-slate-500 tabular-nums">
                  Checked {result.checkedAt}
                </span>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
};
