import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  KeyRound,
  Lock,
  RefreshCw,
  ShieldCheck,
  Unlock,
  Upload,
} from 'lucide-react';
import {
  decryptSecretKey,
  encryptSecretKey,
  generateCertificateId,
  generateEd25519Bundle,
  isSensitiveColumnName,
  signCertificateRecord,
} from '../lib/crypto';
import { exportBatchIndividualPdfZip, exportCombinedPrintPdf } from '../lib/renderer';
import { SAMPLE_COHORT } from '../lib/templates';
import type {
  CertTemplate,
  SignedCertificate,
  SigningKeyBundle,
  SiteConfig,
  StudentRow,
} from '../types/cert';

interface BatchSignWorkspaceProps {
  keyBundle: SigningKeyBundle;
  onChangeKeyBundle: (kb: SigningKeyBundle) => void;
  rawRows: StudentRow[];
  onChangeRawRows: (rows: StudentRow[]) => void;
  signedRecords: SignedCertificate[];
  onChangeSignedRecords: (recs: SignedCertificate[]) => void;
  activeTemplate: CertTemplate;
  siteConfig: SiteConfig;
  onChangeSiteConfig: (cfg: SiteConfig) => void;
  onInspectInVerify: (rec: SignedCertificate) => void;
}

export const BatchSignWorkspace: React.FC<BatchSignWorkspaceProps> = ({
  keyBundle,
  onChangeKeyBundle,
  rawRows,
  onChangeRawRows,
  signedRecords,
  onChangeSignedRecords,
  activeTemplate,
  siteConfig,
  onChangeSiteConfig,
  onInspectInVerify,
}) => {
  const [idPrefix, setIdPrefix] = useState('MGT-2026');
  const [suffixLen, setSuffixLen] = useState(6);
  const [issuedDate, setIssuedDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [passphrase, setPassphrase] = useState('');
  const [keyStatusMsg, setKeyStatusMsg] = useState<string | null>(null);
  const [progressText, setProgressText] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');

  const allColumns = useMemo(() => {
    const set = new Set<string>();
    rawRows.forEach((r) => Object.keys(r).forEach((k) => set.add(k)));
    return Array.from(set);
  }, [rawRows]);

  const sensitiveWarnings = useMemo(
    () => siteConfig.allowedPublicFields.filter((c) => isSensitiveColumnName(c)),
    [siteConfig.allowedPublicFields]
  );

  const handleSpreadsheetUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const data = await file.arrayBuffer();
    const wb = XLSX.read(data, { type: 'array' });
    const firstSheet = wb.Sheets[wb.SheetNames[0]];
    const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, { defval: '' });
    const normalized: StudentRow[] = json.map((r) => {
      const out: StudentRow = {};
      Object.keys(r).forEach((k) => {
        out[k.trim()] = String(r[k] ?? '').trim();
      });
      return out;
    });
    onChangeRawRows(normalized);

    const cols = normalized.length ? Object.keys(normalized[0]) : [];
    const safeDefaults = cols.filter((c) => c !== 'Certificate ID' && !isSensitiveColumnName(c));
    if (safeDefaults.length) {
      onChangeSiteConfig({ ...siteConfig, allowedPublicFields: safeDefaults });
    }
    e.target.value = '';
  };

  const loadSampleData = () => {
    onChangeRawRows(SAMPLE_COHORT);
    onChangeSiteConfig({
      ...siteConfig,
      allowedPublicFields: ['Student Name', 'Department', 'Year', 'Program'],
    });
  };

  const togglePublicField = (col: string) => {
    const exists = siteConfig.allowedPublicFields.includes(col);
    const next = exists
      ? siteConfig.allowedPublicFields.filter((c) => c !== col)
      : [...siteConfig.allowedPublicFields, col];
    onChangeSiteConfig({ ...siteConfig, allowedPublicFields: next });
  };

  const handleSignBatch = () => {
    if (!rawRows.length) return;
    if (!keyBundle.secretKeyB64) {
      setKeyStatusMsg('Private key is locked. Unlock it with your passphrase before signing.');
      return;
    }

    const usedIds = new Set<string>();
    const signed: SignedCertificate[] = rawRows.map((row, idx) => {
      let cid = String(row['Certificate ID'] || '').trim();
      if (!cid || usedIds.has(cid)) {
        cid = generateCertificateId(idPrefix, idx, suffixLen);
      }
      usedIds.add(cid);
      return signCertificateRecord({
        row: {
          ...row,
          'Certificate ID': cid,
          'Issued Date': row['Issued Date'] || issuedDate,
        },
        templateId: activeTemplate.id,
        issuedAt: row['Issued Date'] || issuedDate,
        allowedPublicFields: siteConfig.allowedPublicFields,
        keyBundle,
        baseUrl: siteConfig.baseUrl,
      });
    });

    onChangeSignedRecords(signed);
    setKeyStatusMsg(`Signed ${signed.length} certificates with Ed25519 key ${keyBundle.keyId}.`);
  };

  const handleLockKey = async () => {
    if (!passphrase.trim() || !keyBundle.secretKeyB64) {
      setKeyStatusMsg('Enter a passphrase first to encrypt and lock the private key.');
      return;
    }
    try {
      const enc = await encryptSecretKey(keyBundle.secretKeyB64, passphrase.trim());
      onChangeKeyBundle({
        ...keyBundle,
        secretKeyB64: null,
        encryptedSecret: enc,
      });
      setPassphrase('');
      setKeyStatusMsg('Private key encrypted with AES-GCM and locked in memory.');
    } catch (err) {
      setKeyStatusMsg(err instanceof Error ? err.message : 'Failed to lock private key.');
    }
  };

  const handleUnlockKey = async () => {
    if (!passphrase.trim() || !keyBundle.encryptedSecret) return;
    try {
      const sec = await decryptSecretKey(keyBundle.encryptedSecret, passphrase.trim());
      onChangeKeyBundle({
        ...keyBundle,
        secretKeyB64: sec,
      });
      setPassphrase('');
      setKeyStatusMsg('Private key unlocked for signing.');
    } catch {
      setKeyStatusMsg('Wrong passphrase. Could not decrypt signing key.');
    }
  };

  const handleRotateKey = () => {
    const fresh = generateEd25519Bundle(siteConfig.orgName || 'Megathil Endeavours');
    onChangeKeyBundle(fresh);
    setKeyStatusMsg(`Generated new Ed25519 keypair (${fresh.keyId}). Re-sign batches and export Netlify ZIP.`);
  };

  const downloadKeyBackup = () => {
    const blob = new Blob([JSON.stringify(keyBundle, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `megathil-ed25519-${keyBundle.keyId}.keybundle.json`;
    a.click();
  };

  const importKeyBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '')) as SigningKeyBundle;
        if (parsed && parsed.publicKeyB64 && parsed.keyId) {
          onChangeKeyBundle(parsed);
          setKeyStatusMsg(`Loaded signing key ${parsed.keyId}.`);
        }
      } catch {
        setKeyStatusMsg('Invalid key bundle file.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleDownloadIndividualZip = async () => {
    if (!signedRecords.length) return;
    setProgressText('Generating individual signed PDFs...');
    const blob = await exportBatchIndividualPdfZip(activeTemplate, signedRecords, (done, total) => {
      setProgressText(`Rendering PDF ${done} / ${total}...`);
    });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${idPrefix}-certificates-pdfs.zip`;
    a.click();
    setProgressText(null);
  };

  const handleDownloadCombinedPdf = async () => {
    if (!signedRecords.length) return;
    setProgressText('Building combined print PDF...');
    const blob = await exportCombinedPrintPdf(activeTemplate, signedRecords, (done, total) => {
      setProgressText(`Appending page ${done} / ${total}...`);
    });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${idPrefix}-combined-print.pdf`;
    a.click();
    setProgressText(null);
  };

  const handleDownloadExcelRegister = () => {
    if (!signedRecords.length) return;
    const rows = signedRecords.map((r) => ({
      'Certificate ID': r.id,
      ...r.publicFields,
      Status: r.status,
      'Issued At': r.issuedAt,
      'Ed25519 Key ID': r.keyId,
      'Verification URL': r.verifyUrl,
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Signed Register');
    XLSX.writeFile(wb, `${idPrefix}-signed-register.xlsx`);
  };

  const toggleStatus = (id: string) => {
    onChangeSignedRecords(
      signedRecords.map((r) =>
        r.id === id ? { ...r, status: r.status === 'valid' ? 'revoked' : 'valid' } : r
      )
    );
  };

  const filteredRecords = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return signedRecords;
    return signedRecords.filter(
      (r) =>
        r.id.toLowerCase().includes(q) ||
        Object.values(r.publicFields).some((v) => v.toLowerCase().includes(q))
    );
  }, [signedRecords, searchTerm]);

  return (
    <div className="space-y-6">
      {/* Top 2-column control area: Ed25519 Key Vault + Cohort & Security Rules */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
        {/* Ed25519 Signing Key Vault */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Ed25519 Cryptographic Signing Key
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Signs every QR payload locally so verification runs in &lt;5ms without querying a server.
                </p>
              </div>
              <span className="font-mono text-xs text-slate-700 whitespace-nowrap shrink-0">
                Key {keyBundle.keyId} · {keyBundle.secretKeyB64 ? 'Unlocked' : 'Locked'}
              </span>
            </div>

            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs space-y-1.5">
              <div className="flex items-center justify-between text-slate-500">
                <span>Public Key (embedded in Netlify)</span>
                <span className="tabular-nums">Created {keyBundle.createdAt}</span>
              </div>
              <div className="font-mono text-[11px] text-slate-800 break-all select-all">
                {keyBundle.publicKeyB64}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="password"
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
                placeholder={
                  keyBundle.secretKeyB64
                    ? 'Set passphrase to lock private key...'
                    : 'Enter passphrase to unlock signing...'
                }
                className="flex-1 min-w-[200px] px-3 py-2 border border-slate-200 rounded-lg text-xs"
              />
              {keyBundle.secretKeyB64 ? (
                <button
                  type="button"
                  onClick={handleLockKey}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                >
                  <Lock className="w-3.5 h-3.5" />
                  Lock Key
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleUnlockKey}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700 whitespace-nowrap shrink-0"
                >
                  <Unlock className="w-3.5 h-3.5" />
                  Unlock Key
                </button>
              )}
            </div>
            {keyStatusMsg && <p className="text-xs text-slate-600">{keyStatusMsg}</p>}
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={downloadKeyBackup}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Download className="w-3.5 h-3.5" />
              Backup Key Bundle
            </button>
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              Restore Key
              <input type="file" accept=".json" className="hidden" onChange={importKeyBackup} />
            </label>
            <button
              type="button"
              onClick={handleRotateKey}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 ml-auto"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Generate New Keypair
            </button>
          </div>
        </section>

        {/* Cohort Import, Anti-Guessing IDs & Public Field Filter */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Spreadsheet Import &amp; Privacy Filter
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Import .xlsx or .csv rosters and choose only non-private fields to sign into the QR.
                </p>
              </div>
              <span className="text-xs font-medium text-slate-600 tabular-nums whitespace-nowrap shrink-0">
                {rawRows.length} loaded rows
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer">
                <FileSpreadsheet className="w-4 h-4 text-indigo-600" />
                Upload Excel / CSV
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  className="hidden"
                  onChange={handleSpreadsheetUpload}
                />
              </label>
              <button
                type="button"
                onClick={loadSampleData}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Load Sample Cohort (6 Students)
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2.5 text-xs">
              <label className="space-y-1">
                <span className="text-slate-600 font-medium">ID Prefix</span>
                <input
                  type="text"
                  value={idPrefix}
                  onChange={(e) => setIdPrefix(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-600 font-medium">Anti-Guess Suffix</span>
                <select
                  value={suffixLen}
                  onChange={(e) => setSuffixLen(Number(e.target.value))}
                  className="w-full px-2 py-1.5 border border-slate-200 rounded-md bg-white"
                >
                  <option value={6}>6 random chars (Recommended)</option>
                  <option value={8}>8 random chars</option>
                  <option value={4}>4 random chars</option>
                  <option value={0}>Sequential only</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-slate-600 font-medium">Issued Date</span>
                <input
                  type="date"
                  value={issuedDate}
                  onChange={(e) => setIssuedDate(e.target.value)}
                  className="w-full px-2 py-1.5 border border-slate-200 rounded-md font-mono tabular-nums"
                />
              </label>
            </div>

            {allColumns.length > 0 && (
              <div className="space-y-1.5">
                <span className="text-xs font-medium text-slate-600 block">
                  Public fields included in signed QR &amp; review sheet:
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {allColumns
                    .filter((c) => c !== 'Certificate ID')
                    .map((col) => {
                      const active = siteConfig.allowedPublicFields.includes(col);
                      const risky = isSensitiveColumnName(col);
                      return (
                        <button
                          key={col}
                          type="button"
                          onClick={() => togglePublicField(col)}
                          className={`px-2.5 py-1 rounded-md border text-xs transition-colors ${
                            active
                              ? risky
                                ? 'bg-amber-50 border-amber-300 text-amber-900 font-medium'
                                : 'bg-indigo-50 border-indigo-200 text-indigo-900 font-medium'
                              : 'bg-white border-slate-200 text-slate-500'
                          }`}
                        >
                          {col}
                        </button>
                      );
                    })}
                </div>
                {sensitiveWarnings.length > 0 && (
                  <p className="text-xs text-amber-700 flex items-center gap-1.5 pt-1">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    Sensitive columns selected ({sensitiveWarnings.join(', ')}). Consider unchecking before publishing.
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-slate-200 flex items-center justify-between gap-3">
            <span className="text-xs text-slate-500">
              Template: <strong className="text-slate-800">{activeTemplate.name}</strong>
            </span>
            <button
              type="button"
              onClick={handleSignBatch}
              disabled={!rawRows.length || !keyBundle.secretKeyB64}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <KeyRound className="w-3.5 h-3.5" />
              Sign Batch with Ed25519 ({rawRows.length})
            </button>
          </div>
        </section>
      </div>

      {/* Signed Cohort Table & Bulk Outputs */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Signed Certificate Batch ({signedRecords.length})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Each record holds an Ed25519-signed URL hash (<code className="font-mono">#p=...</code>) ready for PDFs, Netlify, and Google Sheets review.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Filter students or IDs..."
              className="px-3 py-1.5 border border-slate-200 rounded-lg text-xs w-52"
            />
            <button
              type="button"
              onClick={handleDownloadIndividualZip}
              disabled={!signedRecords.length || !!progressText}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Individual PDFs ZIP
            </button>
            <button
              type="button"
              onClick={handleDownloadCombinedPdf}
              disabled={!signedRecords.length || !!progressText}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Combined Print PDF
            </button>
            <button
              type="button"
              onClick={handleDownloadExcelRegister}
              disabled={!signedRecords.length}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Signed Excel Register
            </button>
          </div>
        </div>

        {progressText && (
          <div className="px-3 py-2 bg-indigo-50 border border-indigo-200 rounded-lg text-xs text-indigo-900 font-medium">
            {progressText}
          </div>
        )}

        {!signedRecords.length ? (
          <div className="py-12 text-center border border-dashed border-slate-200 rounded-lg space-y-2">
            <p className="text-sm font-medium text-slate-800">No signed certificates yet</p>
            <p className="text-xs text-slate-500">
              Load the sample cohort or upload an Excel/CSV file above, then click &ldquo;Sign Batch with Ed25519&rdquo;.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="py-2.5 px-3 font-semibold">Certificate ID</th>
                  <th className="py-2.5 px-3 font-semibold">Student Name</th>
                  <th className="py-2.5 px-3 font-semibold">Department</th>
                  <th className="py-2.5 px-3 font-semibold">Year</th>
                  <th className="py-2.5 px-3 font-semibold">Status</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredRecords.map((rec) => (
                  <tr key={rec.id} className="hover:bg-slate-50/80">
                    <td className="py-2.5 px-3 font-mono text-slate-900 tabular-nums whitespace-nowrap">
                      {rec.id}
                    </td>
                    <td className="py-2.5 px-3 font-medium text-slate-900">
                      {rec.publicFields['Student Name'] || rec.row['Student Name'] || '—'}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600">
                      {rec.publicFields['Department'] || '—'}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 tabular-nums">
                      {rec.publicFields['Year'] || '—'}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => toggleStatus(rec.id)}
                        className={`inline-flex items-center gap-1 text-xs font-semibold ${
                          rec.status === 'valid' ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {rec.status === 'valid' ? 'Valid' : 'Revoked'}
                      </button>
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap space-x-2">
                      <button
                        type="button"
                        onClick={() => onInspectInVerify(rec)}
                        className="inline-flex items-center gap-1 text-indigo-700 hover:underline font-medium"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        Test Verify
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
