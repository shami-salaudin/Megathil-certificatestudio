import React, { useState } from 'react';
import {
  DownloadCloud,
  FileSpreadsheet,
  Plus,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type {
  CertTemplate,
  SheetColumnMapping,
  SheetRowItem,
  SheetTabInfo,
} from '../types/cert';

interface GoogleSheetEditorProps {
  authToken: string;
  templates: CertTemplate[];
  sheetConfigured: boolean;
  onSyncedToVault: () => Promise<void>;
}

function autoDetectColumn(headers: string[], candidates: string[]): string {
  for (const cand of candidates) {
    const exact = headers.find((h) => h.toLowerCase() === cand.toLowerCase());
    if (exact) return exact;
  }
  for (const cand of candidates) {
    const partial = headers.find((h) => h.toLowerCase().includes(cand.toLowerCase()));
    if (partial) return partial;
  }
  return '';
}

export const GoogleSheetEditor: React.FC<GoogleSheetEditorProps> = ({
  authToken,
  templates,
  sheetConfigured,
  onSyncedToVault,
}) => {
  const [tabs, setTabs] = useState<SheetTabInfo[]>([]);
  const [selectedTab, setSelectedTab] = useState<string>('');
  const [rawHeaders, setRawHeaders] = useState<string[]>([]);
  const [displayHeaders, setDisplayHeaders] = useState<string[]>([]);
  const [rows, setRows] = useState<SheetRowItem[]>([]);
  const [deletedRowNumbers, setDeletedRowNumbers] = useState<number[]>([]);
  const [search, setSearch] = useState('');
  const [templateId, setTemplateId] = useState(templates[0]?.id || 'megathil');
  const [signMissing, setSignMissing] = useState(true);
  const [writeTokensOnImport, setWriteTokensOnImport] = useState(false);
  const [defaultIssuedAt, setDefaultIssuedAt] = useState('12.12.2026');
  const [mapping, setMapping] = useState<SheetColumnMapping>({
    studentName: 'Student Name',
    department: 'Department',
    year: 'Year',
    program: 'Program',
    certificateId: 'Certificate ID',
    issuedDate: 'Issued Date',
    status: 'Status',
  });
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const hydratePulledRows = (hdrs: string[], pulledRows: SheetRowItem[]) => {
    const extraKeys: string[] = [];
    const hydrated = pulledRows.map((row) => {
      const next: SheetRowItem = { ...row };
      const jsonCol = hdrs.includes('Public JSON')
        ? 'Public JSON'
        : hdrs.includes('Data')
          ? 'Data'
          : '';
      const rawJson = jsonCol ? String(row[jsonCol] || '').trim() : '';
      if (rawJson.startsWith('{')) {
        try {
          const parsed = JSON.parse(rawJson) as Record<string, unknown>;
          Object.entries(parsed).forEach(([k, v]) => {
            if (!extraKeys.includes(k) && !hdrs.includes(k)) {
              extraKeys.push(k);
            }
            if (next[k] == null || next[k] === '') {
              next[k] = v == null ? '' : String(v);
            }
          });
        } catch {
          // ignore malformed JSON
        }
      }
      return next;
    });

    const combinedHeaders = [...hdrs, ...extraKeys];
    setRawHeaders(hdrs);
    setDisplayHeaders(combinedHeaders);
    setRows(hydrated);
    setDeletedRowNumbers([]);
    setMapping({
      studentName:
        autoDetectColumn(combinedHeaders, ['Student Name', 'Full Name', 'Name', 'Candidate']) ||
        combinedHeaders[0] ||
        'Student Name',
      department: autoDetectColumn(combinedHeaders, ['Department', 'Dept', 'Branch', 'Course']),
      year: autoDetectColumn(combinedHeaders, ['Year', 'Batch', 'Semester']),
      program: autoDetectColumn(combinedHeaders, ['Program', 'Event', 'Training', 'Workshop']),
      certificateId:
        autoDetectColumn(combinedHeaders, ['Certificate ID', 'Cert ID', 'Certificate No', 'ID']) ||
        'Certificate ID',
      issuedDate: autoDetectColumn(combinedHeaders, ['Issued Date', 'Issued At', 'Issued', 'Date']),
      status: autoDetectColumn(combinedHeaders, ['Status', 'State']) || 'Status',
    });
  };

  const loadTabs = async () => {
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/admin/sheet/tabs', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(
          data.error ||
            'Could not list sheet tabs. Paste & deploy Code.gs v5.1 as a New Version inside your existing Google Sheet Apps Script.'
        );
      }
      const list = (data.tabs || []) as SheetTabInfo[];
      setTabs(list);
      const preferred =
        list.find((t) => t.name.toLowerCase() === 'certificates')?.name ||
        list[0]?.name ||
        'Certificates';
      setSelectedTab(preferred);
      await pullTabRows(preferred);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to connect to Google Sheet.');
    } finally {
      setBusy(false);
    }
  };

  const pullTabRows = async (tabName: string) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/admin/sheet/pull', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ tab: tabName }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Could not read sheet tab.');
      }
      const hdrs = (data.headers || []) as string[];
      const pulledRows = (data.rows || []) as SheetRowItem[];
      hydratePulledRows(hdrs, pulledRows);
      if (Array.isArray(data.tabs)) setTabs(data.tabs);
      setSelectedTab(data.tab || tabName);
      setStatusMsg(`Loaded ${pulledRows.length} existing rows from tab "${data.tab || tabName}".`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to read tab.');
    } finally {
      setBusy(false);
    }
  };

  const handleImportExistingToVault = async () => {
    const tab = selectedTab || 'Certificates';
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/admin/sheet/import-to-vault', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          tab,
          templateId,
          defaultIssuedAt,
          writeTokensBack: writeTokensOnImport,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Import failed.');
      }
      await onSyncedToVault();
      if (writeTokensOnImport) {
        await pullTabRows(tab);
      }
      setStatusMsg(
        `Safely imported ${data.importedCount} existing certificates from "${data.tab}" into Studio Batches & Netlify Portal (every original Certificate ID preserved).${
          data.writtenBack ? ` Updated ${data.writtenBack} signature columns in Sheet.` : ''
        }`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Import failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleCellChange = (rowIdx: number, col: string, value: string) => {
    setRows((prev) =>
      prev.map((r, i) => (i === rowIdx ? { ...r, [col]: value, _dirty: true } : r))
    );
  };

  const handleAddRow = () => {
    const blank: SheetRowItem = { _dirty: true };
    displayHeaders.forEach((h) => {
      blank[h] = h.toLowerCase() === 'status' ? 'valid' : '';
    });
    setRows((prev) => [blank, ...prev]);
  };

  const handleDeleteRow = (rowIdx: number) => {
    const target = rows[rowIdx];
    if (target?._rowNumber) {
      setDeletedRowNumbers((prev) => [...prev, Number(target._rowNumber)]);
    }
    setRows((prev) => prev.filter((_, i) => i !== rowIdx));
  };

  const handleSaveToSheet = async () => {
    if (!selectedTab) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/admin/sheet/save-edits', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          tab: selectedTab,
          headers: rawHeaders,
          rows,
          deletes: deletedRowNumbers,
          mapping,
          templateId,
          signMissing,
          defaultIssuedAt,
        }),
      });
      const rawText = await res.text();
      let data: {
        ok?: boolean;
        error?: string;
        updated?: number;
        added?: number;
        deleted?: number;
        syncedRecordsCount?: number;
      } = {};
      try {
        data = JSON.parse(rawText);
      } catch {
        throw new Error(`Google Sheet returned an unexpected response (HTTP ${res.status}).`);
      }
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Could not save edits to Google Sheet.');
      }
      setDeletedRowNumbers([]);
      await pullTabRows(selectedTab);
      await onSyncedToVault();
      setStatusMsg(
        `Saved to Google Sheet "${selectedTab}" (${data.updated ?? 0} updated, ${data.added ?? 0} added, ${data.deleted ?? 0} deleted, ${data.syncedRecordsCount ?? 0} certificates synced).`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setBusy(false);
    }
  };

  const visibleHeaders = displayHeaders.filter(
    (h) => h !== 'Slug' && h !== 'Data' && h !== 'Public JSON' && h !== 'Signature Token'
  );

  const filteredRows = rows
    .map((r, idx) => ({ r, idx }))
    .filter(({ r }) => {
      const q = search.trim().toLowerCase();
      if (!q) return true;
      return visibleHeaders.some((h) => String(r[h] || '').toLowerCase().includes(q));
    });

  return (
    <div className="space-y-5">
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Sync, Import &amp; Edit Your Existing Google Sheet
            </h2>
            <p className="text-xs text-slate-600 mt-0.5 max-w-2xl">
              Connect your existing Megathil Google Sheet to import all previously issued student certificates with their exact Certificate IDs intact, or edit rows inline without losing any records.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={loadTabs}
              disabled={busy || !sheetConfigured}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 disabled:opacity-40 whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              {tabs.length ? 'Refresh Tabs & Pull Sheet' : 'Connect & Pull Existing Sheet'}
            </button>
          </div>
        </div>

        <div className="p-3.5 rounded-lg bg-emerald-50/70 border border-emerald-200 flex items-start gap-2.5 text-xs text-emerald-950">
          <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
          <div>
            <strong>Zero Data Loss Protection:</strong> Your existing columns (
            <code className="font-mono">Slug, Certificate ID, Status, Template, Issued, Data</code>) and previously issued Certificate IDs are never overwritten or renumbered.
          </div>
        </div>

        {!sheetConfigured && (
          <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
            Configure your existing Apps Script Web App URL &amp; a fresh long Admin Key in <strong>Google Sheet &amp; Netlify</strong> first, then deploy <strong>Code.gs v5.1</strong> as a <em>New version</em> of your existing deployment so your Web App URL stays the same.
          </div>
        )}

        {errorMsg && (
          <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
            {errorMsg}
          </div>
        )}
        {statusMsg && (
          <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
            {statusMsg}
          </div>
        )}

        {tabs.length > 0 && (
          <>
            <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50 border rounded-lg p-3.5 text-xs">
              <div className="space-y-1">
                <div className="font-semibold text-slate-900">
                  Import Previously Issued Certificates into Portal
                </div>
                <label className="inline-flex items-center gap-2 text-slate-600">
                  <input
                    type="checkbox"
                    checked={writeTokensOnImport}
                    onChange={(e) => setWriteTokensOnImport(e.target.checked)}
                    className="rounded border-slate-300 text-indigo-600"
                  />
                  Also append signed Verify URLs &amp; tokens to trailing columns (keeps existing A–F untouched)
                </label>
              </div>
              <button
                type="button"
                onClick={handleImportExistingToVault}
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1b2a47] text-white font-semibold hover:bg-slate-900 disabled:opacity-40 whitespace-nowrap"
              >
                <DownloadCloud className="w-3.5 h-3.5" />
                {busy ? 'Importing...' : `Import "${selectedTab || 'Certificates'}" into Studio`}
              </button>
            </div>

            <div className="pt-2 grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
              <label className="space-y-1">
                <span className="text-slate-600 font-medium">Existing Sheet Tab</span>
                <select
                  value={selectedTab}
                  onChange={(e) => pullTabRows(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  {tabs.map((t) => (
                    <option key={t.name} value={t.name}>
                      {t.name} ({t.rows} rows)
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-slate-600 font-medium">Default Certificate Template</span>
                <select
                  value={templateId}
                  onChange={(e) => setTemplateId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  {templates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-slate-600 font-medium">Student Name Column</span>
                <select
                  value={mapping.studentName}
                  onChange={(e) => setMapping({ ...mapping, studentName: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
                >
                  {displayHeaders.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-slate-600 font-medium">Default Issued Date</span>
                <input
                  type="text"
                  value={defaultIssuedAt}
                  onChange={(e) => setDefaultIssuedAt(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                />
              </label>
            </div>
          </>
        )}

        {displayHeaders.length > 0 && (
          <div className="pt-2 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 text-slate-700">
                <input
                  type="checkbox"
                  checked={signMissing}
                  onChange={(e) => setSignMissing(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600"
                />
                Sign rows &amp; sync edits back to Sheet
              </label>
            </div>
            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter sheet rows..."
                  className="pl-8 pr-3 py-1.5 border border-slate-200 rounded-lg w-48"
                />
              </div>
              <button
                type="button"
                onClick={handleAddRow}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 text-slate-700 font-medium hover:bg-slate-50"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Row
              </button>
              <button
                type="button"
                onClick={handleSaveToSheet}
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-slate-900 text-white font-semibold hover:bg-slate-800 disabled:opacity-40"
              >
                <Save className="w-3.5 h-3.5" />
                {busy ? 'Syncing...' : 'Save & Sync Sheet'}
              </button>
            </div>
          </div>
        )}
      </section>

      {displayHeaders.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          {filteredRows.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">
              <FileSpreadsheet className="w-6 h-6 text-slate-400 mx-auto mb-2" />
              No rows match your filter in <strong>{selectedTab}</strong>.
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-700">
                    <th className="py-2.5 px-2.5 font-semibold w-10">#</th>
                    {visibleHeaders.map((h) => (
                      <th key={h} className="py-2.5 px-2.5 font-semibold whitespace-nowrap">
                        {h}
                      </th>
                    ))}
                    <th className="py-2.5 px-2.5 font-semibold text-right w-14">Del</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredRows.map(({ r, idx }) => (
                    <tr key={`${r._rowNumber || 'new'}-${idx}`} className="hover:bg-slate-50/70">
                      <td className="py-1.5 px-2.5 font-mono text-slate-400 tabular-nums">
                        {r._rowNumber || 'New'}
                      </td>
                      {visibleHeaders.map((h) => {
                        const val = String(r[h] ?? '');
                        const isStatus = h.toLowerCase() === 'status';
                        return (
                          <td key={h} className="py-1.5 px-1.5 min-w-[130px]">
                            {isStatus ? (
                              <select
                                value={val.toLowerCase() === 'revoked' ? 'revoked' : 'valid'}
                                onChange={(e) => handleCellChange(idx, h, e.target.value)}
                                className="w-full px-2 py-1 border border-slate-200 rounded bg-white text-xs"
                              >
                                <option value="valid">valid</option>
                                <option value="revoked">revoked</option>
                              </select>
                            ) : (
                              <input
                                type="text"
                                value={val}
                                onChange={(e) => handleCellChange(idx, h, e.target.value)}
                                className="w-full px-2 py-1 border border-transparent hover:border-slate-200 focus:border-indigo-400 focus:bg-white bg-transparent rounded outline-none"
                              />
                            )}
                          </td>
                        );
                      })}
                      <td className="py-1.5 px-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => handleDeleteRow(idx)}
                          title="Delete row on next Save"
                          className="p-1 text-red-600 hover:bg-red-50 rounded"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
};

