import React, { useState } from 'react';
import * as XLSX from 'xlsx';
import {
  CheckCircle2,
  CloudUpload,
  Download,
  FileSpreadsheet,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { SAMPLE_COHORT } from '../lib/megathilTemplates';
import { exportBatchIndividualPdfZip, exportCombinedPrintPdf } from '../lib/renderer';
import type {
  AuthUser,
  BatchSummary,
  CertTemplate,
  QrMode,
  SignedCertificate,
  StudentRow,
} from '../types/cert';

interface BatchSignWorkspaceProps {
  user: AuthUser;
  authToken: string;
  activeTemplate: CertTemplate;
  rawRows: StudentRow[];
  onChangeRawRows: (rows: StudentRow[]) => void;
  batches: BatchSummary[];
  activeBatch: BatchSummary | null;
  onBatchCreated: (batch: BatchSummary, msg?: string) => void;
  onSelectBatch: (batch: BatchSummary) => void;
  onDeleteBatch?: (batch: BatchSummary) => Promise<boolean>;
  onInspectInVerify?: (rec: SignedCertificate) => void;
}

export const BatchSignWorkspace: React.FC<BatchSignWorkspaceProps> = ({
  user,
  authToken,
  activeTemplate,
  rawRows,
  onChangeRawRows,
  batches,
  activeBatch,
  onBatchCreated,
  onSelectBatch,
  onDeleteBatch,
  onInspectInVerify,
}) => {
  const [title, setTitle] = useState('Campus to Confidence — Dec 2026');
  const [idPrefix, setIdPrefix] = useState('MGT-2026');
  const [suffixLen, setSuffixLen] = useState(6);
  const [issuedDate, setIssuedDate] = useState('12.12.2026');
  const [qrMode, setQrMode] = useState<QrMode>('short');
  const [autoSyncSheet, setAutoSyncSheet] = useState(user.role === 'admin');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [progressText, setProgressText] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const records = activeBatch?.records || [];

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
    setFeedback(`Loaded ${normalized.length} rows from ${file.name}.`);
    e.target.value = '';
  };

  const handleGenerateBatch = async () => {
    if (!rawRows.length) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/batches/sign', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          title,
          templateId: activeTemplate.id,
          templateName: activeTemplate.name,
          template: activeTemplate,
          idPrefix,
          suffixLen,
          issuedAt: issuedDate,
          qrMode,
          autoSync: user.role === 'admin' ? autoSyncSheet : false,
          rows: rawRows,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not generate certificates.');
      onBatchCreated(data.batch, data.sheetMessage);
      setFeedback(
        data.sheetMessage ||
          `Generated ${data.batch.count} signed certificates ready for PDF & Excel download.`
      );
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Generation failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadIndividualZip = async () => {
    if (!records.length) return;
    setProgressText('Building individual PDFs ZIP...');
    const blob = await exportBatchIndividualPdfZip(activeTemplate, records, (done, total) => {
      setProgressText(`Rendering PDF ${done} / ${total}...`);
    });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${idPrefix}-individual-pdfs.zip`;
    a.click();
    setProgressText(null);
  };

  const handleDownloadCombinedPdf = async () => {
    if (!records.length) return;
    setProgressText('Building combined print PDF...');
    const blob = await exportCombinedPrintPdf(activeTemplate, records, (done, total) => {
      setProgressText(`Appending page ${done} / ${total}...`);
    });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${idPrefix}-combined-print.pdf`;
    a.click();
    setProgressText(null);
  };

  const handleDownloadExcelRegister = () => {
    if (!records.length) return;
    const rows = records.map((r) => ({
      'Certificate ID': r.id,
      ...r.publicFields,
      Status: r.status,
      'Issued Date': r.issuedAt,
      'Verification URL': r.verifyUrl,
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Certificate Register');
    XLSX.writeFile(wb, `${idPrefix}-register.xlsx`);
  };

  const templatePlaceholders = React.useMemo(() => {
    const baseCols = ['Student Name', 'Department', 'Year', 'Program', 'Issued Date'];
    const found = new Set<string>(baseCols);
    activeTemplate.els.forEach((el) => {
      if (el.type !== 'text' || !el.text) return;
      const matches = el.text.matchAll(/\{\{\s*([^}]+?)\s*\}\}/g);
      for (const m of matches) {
        const name = m[1].trim();
        if (name && name.toLowerCase() !== 'certificate id') found.add(name);
      }
    });
    return Array.from(found);
  }, [activeTemplate]);

  const handleDownloadExampleExcel = () => {
    const cols = [...templatePlaceholders, 'Certificate ID'];
    const sampleRows = SAMPLE_COHORT.map((s) => {
      const row: Record<string, string> = {};
      cols.forEach((col) => {
        if (col === 'Certificate ID') {
          row[col] = '';
        } else {
          row[col] = s[col] || (col === 'Issued Date' ? issuedDate : `Sample ${col}`);
        }
      });
      return row;
    });
    const ws = XLSX.utils.json_to_sheet(sampleRows, { header: cols });
    ws['!cols'] = cols.map((c) => ({ wch: Math.max(18, c.length + 6) }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Students');
    const safeName = activeTemplate.id.replace(/[^a-zA-Z0-9_-]+/g, '-');
    XLSX.writeFile(wb, `example-roster-${safeName}.xlsx`);
    setFeedback('Downloaded example Excel template. Fill in your student rows and upload it back.');
  };

  const filtered = records.filter((r) => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return true;
    return (
      r.id.toLowerCase().includes(q) ||
      Object.values(r.publicFields).some((v) => v.toLowerCase().includes(q))
    );
  });

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
        {/* Upload & Batch Configuration (Zero crypto keys exposed to Managers!) */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  1. Upload Roster &amp; Generate Batch
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Import your Excel/CSV list. Cryptographic signing happens automatically on the server.
                </p>
              </div>
              <span className="text-xs font-medium text-slate-600 tabular-nums whitespace-nowrap shrink-0">
                {rawRows.length} rows ready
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
                onClick={handleDownloadExampleExcel}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-indigo-200 bg-indigo-50 text-xs font-semibold text-indigo-900 hover:bg-indigo-100"
              >
                <Download className="w-3.5 h-3.5" />
                Download Example Excel
              </button>
              <button
                type="button"
                onClick={() => onChangeRawRows(SAMPLE_COHORT)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Load Sample 6
              </button>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600 leading-relaxed">
              <span className="font-semibold text-slate-800">Expected columns:</span>{' '}
              <span className="font-mono text-slate-700">
                {templatePlaceholders.join(', ')}
              </span>
              <span className="text-slate-500"> · Certificate ID is optional (leave blank to auto-generate).</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <label className="space-y-1 sm:col-span-2">
                <span className="text-slate-600 font-medium">Batch Name</span>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-600 font-medium">ID Prefix</span>
                <input
                  type="text"
                  value={idPrefix}
                  onChange={(e) => setIdPrefix(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-600 font-medium">Anti-Guess Random Code</span>
                <select
                  value={suffixLen}
                  onChange={(e) => setSuffixLen(Number(e.target.value))}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value={6}>6 chars (Recommended)</option>
                  <option value={8}>8 chars</option>
                  <option value={4}>4 chars</option>
                  <option value={0}>Sequential only</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-slate-600 font-medium">Issued Date</span>
                <input
                  type="text"
                  value={issuedDate}
                  onChange={(e) => setIssuedDate(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-600 font-medium">QR Scan Density</span>
                <select
                  value={qrMode}
                  onChange={(e) => setQrMode(e.target.value as QrMode)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  <option value="short">Clean &amp; Scannable QR (?id= + Full Ed25519 Verification)</option>
                  <option value="embedded">Dense Offline QR (#p= Embedded Signature)</option>
                </select>
              </label>
              <div className="sm:col-span-2 text-slate-600">
                Template: <strong className="ml-1 text-slate-900">{activeTemplate.name}</strong>
              </div>
            </div>

            {user.role === 'admin' ? (
              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={autoSyncSheet}
                  onChange={(e) => setAutoSyncSheet(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600"
                />
                <CloudUpload className="w-3.5 h-3.5 text-slate-500" />
                Automatically upload batch &amp; template to Google Sheet (for live verification)
              </label>
            ) : (
              <div className="flex items-center gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                <CloudUpload className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                <span>
                  Manager batches are saved for <strong>Admin approval</strong> first — nothing is uploaded to Google Sheet until your Admin reviews and pushes it.
                </span>
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-slate-200 flex items-center justify-between gap-3">
            <span className="text-xs text-slate-500">
              {user.role === 'manager'
                ? 'Manager access: signs certificates & queues batch for Admin review (no direct Google Sheet writes or secret keys).'
                : 'Admin access: signs & optionally auto-syncs directly to Google Sheet (overwrite protection active).'}
            </span>
            <button
              type="button"
              onClick={handleGenerateBatch}
              disabled={busy || !rawRows.length}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {busy ? 'Generating...' : `Generate Certificates (${rawRows.length})`}
            </button>
          </div>
        </section>

        {/* Download Ready Outputs & Recent Batches */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                2. Download Ready Deliverables
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Export individual student PDFs, a combined print-ready PDF, or the verification register Excel.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={handleDownloadIndividualZip}
                disabled={!records.length || !!progressText}
                className="flex flex-col items-start gap-1.5 p-3.5 rounded-xl border border-slate-200 hover:bg-slate-50 disabled:opacity-40 text-left"
              >
                <Download className="w-4 h-4 text-indigo-600" />
                <div className="text-xs font-semibold text-slate-900">Individual PDFs ZIP</div>
                <div className="text-[11px] text-slate-500">1 file per student</div>
              </button>
              <button
                type="button"
                onClick={handleDownloadCombinedPdf}
                disabled={!records.length || !!progressText}
                className="flex flex-col items-start gap-1.5 p-3.5 rounded-xl border border-slate-200 hover:bg-slate-50 disabled:opacity-40 text-left"
              >
                <Download className="w-4 h-4 text-indigo-600" />
                <div className="text-xs font-semibold text-slate-900">Combined Print PDF</div>
                <div className="text-[11px] text-slate-500">Multi-page print deck</div>
              </button>
              <button
                type="button"
                onClick={handleDownloadExcelRegister}
                disabled={!records.length}
                className="flex flex-col items-start gap-1.5 p-3.5 rounded-xl border border-slate-200 hover:bg-slate-50 disabled:opacity-40 text-left"
              >
                <FileSpreadsheet className="w-4 h-4 text-indigo-600" />
                <div className="text-xs font-semibold text-slate-900">Signed Excel Register</div>
                <div className="text-[11px] text-slate-500">IDs + QR verify links</div>
              </button>
            </div>

            {progressText && (
              <div className="p-3 bg-indigo-50 border border-indigo-200 rounded-lg text-xs text-indigo-900 font-medium">
                {progressText}
              </div>
            )}
            {feedback && (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800">
                {feedback}
              </div>
            )}

            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-slate-700">Recent Batches</div>
              {!batches.length ? (
                <p className="text-xs text-slate-500">No batches generated yet.</p>
              ) : (
                <div className="max-h-36 overflow-y-auto space-y-1.5">
                  {batches.map((b) => {
                    const sel = activeBatch?.id === b.id;
                    const confirming = confirmDeleteId === b.id;
                    return (
                      <div
                        key={b.id}
                        className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs ${
                          sel ? 'bg-indigo-50 border-indigo-200' : 'border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => onSelectBatch(b)}
                          className="flex-1 min-w-0 flex items-center justify-between gap-2 text-left"
                        >
                          <div className="truncate">
                            <span className="font-semibold text-slate-900">{b.title}</span>
                            <span className="text-slate-500"> · {b.count} certs</span>
                          </div>
                          <span
                            className={`text-[11px] whitespace-nowrap font-medium ${
                              b.syncedToSheet ? 'text-[#0d9488]' : 'text-amber-700'
                            }`}
                          >
                            {b.syncedToSheet ? 'Synced to Sheet' : 'Pending Admin approval'}
                          </span>
                        </button>
                        {onDeleteBatch && (
                          confirming ? (
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={async () => {
                                  const ok = await onDeleteBatch(b);
                                  setConfirmDeleteId(null);
                                  setFeedback(
                                    ok
                                      ? `Removed "${b.title}" from the Studio queue.`
                                      : `Could not remove "${b.title}". Please try again.`
                                  );
                                }}
                                className="px-2 py-0.5 rounded bg-red-600 text-white text-[10px] font-semibold hover:bg-red-700"
                              >
                                Remove
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-1.5 py-0.5 rounded border border-slate-200 text-slate-600 text-[10px] bg-white"
                              >
                                Keep
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(b.id)}
                              title="Cancel or remove batch"
                              className="p-1 rounded text-slate-400 hover:text-red-600 shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </section>
      </div>

      {/* Generated Table */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Batch Records ({records.length})
            </h3>
          </div>
          <input
            type="search"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Filter student or ID..."
            className="px-3 py-1.5 border border-slate-200 rounded-lg text-xs w-56"
          />
        </div>

        {!records.length ? (
          <div className="py-10 text-center border border-dashed border-slate-200 rounded-lg text-xs text-slate-500">
            Click &ldquo;Generate Certificates&rdquo; above to sign and prepare your PDFs and Excel register.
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
                  {onInspectInVerify && (
                    <th className="py-2.5 px-3 font-semibold text-right">Actions</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filtered.map((rec) => (
                  <tr key={rec.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap">
                      {rec.id}
                    </td>
                    <td className="py-2.5 px-3 font-medium text-slate-900">
                      {rec.publicFields['Student Name'] || rec.row['Student Name']}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600">
                      {rec.publicFields['Department'] || '—'}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 tabular-nums">
                      {rec.publicFields['Year'] || '—'}
                    </td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`inline-flex items-center gap-1 font-semibold ${
                          rec.status === 'valid' ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {rec.status === 'valid' ? 'Valid' : 'Revoked'}
                      </span>
                    </td>
                    {onInspectInVerify && (
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onInspectInVerify(rec)}
                          className="inline-flex items-center gap-1 text-indigo-700 hover:underline font-medium"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                          Test Verify
                        </button>
                      </td>
                    )}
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
