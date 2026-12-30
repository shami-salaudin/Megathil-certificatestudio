import React, { useEffect, useState } from 'react';
import {
  Archive,
  Check,
  ChevronDown,
  ChevronUp,
  CloudUpload,
  Code2,
  Copy,
  Download,
  History,
  KeyRound,
  Lock,
  PlugZap,
  RefreshCw,
  ShieldAlert,
  Trash2,
  Upload,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { GoogleSheetEditor } from './GoogleSheetEditor';
import type {
  AdminConfigView,
  AuthUser,
  BatchSummary,
  CertTemplate,
  LmsApiKeyInfo,
  RestoreDiffPreview,
  VaultSnapshotMeta,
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
  const [feedbackTone, setFeedbackTone] = useState<'info' | 'success' | 'warning' | 'error'>('info');
  const [activeBatchActionId, setActiveBatchActionId] = useState<string | null>(null);
  const [duplicateWarning, setDuplicateWarning] = useState<{
    batchId: string;
    count: number;
    sample: string[];
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [copiedGs, setCopiedGs] = useState(false);
  const [confirmDeleteBatchId, setConfirmDeleteBatchId] = useState<string | null>(null);

  const showNotice = (msg: string, tone: 'info' | 'success' | 'warning' | 'error' = 'info') => {
    setFeedback(msg);
    setFeedbackTone(tone);
  };

  // Key Vault Failsafe: Archived keys, snapshots, encrypted backup/restore, locked rotate
  const [snapshots, setSnapshots] = useState<VaultSnapshotMeta[]>([]);
  const [snapshotsLoading, setSnapshotsLoading] = useState(false);
  const [showRetiredKeys, setShowRetiredKeys] = useState(false);
  const [rotateModalOpen, setRotateModalOpen] = useState(false);
  const [rotateConfirmText, setRotateConfirmText] = useState('');
  const [rotateError, setRotateError] = useState<string | null>(null);
  const [backupModalOpen, setBackupModalOpen] = useState(false);
  const [backupPass, setBackupPass] = useState('');
  const [backupPassConfirm, setBackupPassConfirm] = useState('');
  const [backupError, setBackupError] = useState<string | null>(null);
  const [restoreModalOpen, setRestoreModalOpen] = useState(false);
  const [restoreSource, setRestoreSource] = useState<'file' | 'snapshot'>('file');
  const [restoreSnapshotId, setRestoreSnapshotId] = useState<string | null>(null);
  const [restoreEnvelope, setRestoreEnvelope] = useState<unknown>(null);
  const [restoreFileName, setRestoreFileName] = useState('');
  const [restorePass, setRestorePass] = useState('');
  const [restorePreview, setRestorePreview] = useState<RestoreDiffPreview | null>(null);
  const [restoreMode, setRestoreMode] = useState<'merge' | 'replace'>('merge');
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [modalBusy, setModalBusy] = useState(false);

  const loadAdminData = async () => {
    const headers = { Authorization: `Bearer ${authToken}` };
    setSnapshotsLoading(true);
    try {
      const [cfgRes, mgrRes, keyRes, gsRes, snapRes] = await Promise.all([
        fetch('/api/admin/config', { headers }),
        fetch('/api/admin/managers', { headers }),
        fetch('/api/admin/lms-keys', { headers }),
        fetch('/api/admin/apps-script', { headers }),
        fetch('/api/admin/snapshots', { headers }),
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
      if (snapRes.ok) setSnapshots((await snapRes.json()).snapshots || []);
    } finally {
      setSnapshotsLoading(false);
    }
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
      const raw = await res.text();
      let data: { ok?: boolean; count?: number; error?: string } = {};
      try {
        data = JSON.parse(raw);
      } catch {
        throw new Error(`Unexpected response from server (HTTP ${res.status}).`);
      }
      if (res.ok && data.ok) {
        showNotice(`Google Sheet connected. ${data.count ?? 0} certificates logged.`, 'success');
      } else {
        showNotice(data.error || `Could not reach Google Sheet (HTTP ${res.status}).`, 'error');
      }
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'Could not reach Google Sheet.', 'error');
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
    setActiveBatchActionId(batchId);
    setFeedback(null);
    setDuplicateWarning(null);
    try {
      const res = await fetch(`/api/admin/batches/${encodeURIComponent(batchId)}/publish-sheet`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ overwrite }),
      });
      const raw = await res.text();
      let data: {
        ok?: boolean;
        added?: number;
        updated?: number;
        unchanged?: number;
        duplicateCount?: number;
        duplicates?: string[];
        error?: string;
      } = {};
      try {
        data = JSON.parse(raw);
      } catch {
        throw new Error(`Google Sheet sync returned an unexpected response (HTTP ${res.status}).`);
      }
      if (res.ok && data.ok) {
        showNotice(
          `Synced to Google Sheet (${data.added ?? 0} added, ${data.updated ?? 0} updated, ${data.unchanged ?? 0} unchanged).`,
          'success'
        );
        await onRefreshAll();
      } else if (data.duplicateCount && data.duplicateCount > 0) {
        setDuplicateWarning({
          batchId,
          count: data.duplicateCount,
          sample: Array.isArray(data.duplicates) ? data.duplicates : [],
        });
        showNotice(
          `Stopped before overwriting ${data.duplicateCount} existing Certificate ID(s) with changed data. Click "Confirm Overwrite in Sheet" to update them.`,
          'warning'
        );
      } else {
        showNotice(data.error || `Google Sheet sync failed (HTTP ${res.status}).`, 'error');
      }
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'Google Sheet sync failed.', 'error');
    } finally {
      setBusy(false);
      setActiveBatchActionId(null);
    }
  };

  const handleDeleteBatch = async (batch: BatchSummary, deleteFromSheet = false) => {
    setBusy(true);
    setActiveBatchActionId(batch.id);
    setFeedback(null);
    try {
      const qs = deleteFromSheet ? '?deleteFromSheet=true' : '';
      const res = await fetch(`/api/batches/${encodeURIComponent(batch.id)}${qs}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const raw = await res.text();
      let data: { ok?: boolean; sheetDeleted?: number; error?: string } = {};
      try {
        data = JSON.parse(raw);
      } catch {
        // non-JSON response
      }
      if (!res.ok) throw new Error(data.error || `Could not remove batch (HTTP ${res.status}).`);
      setConfirmDeleteBatchId(null);
      if (duplicateWarning?.batchId === batch.id) setDuplicateWarning(null);
      await loadAdminData();
      await onRefreshAll();
      showNotice(
        deleteFromSheet
          ? `Removed "${batch.title}" and deleted ${data.sheetDeleted ?? 0} row(s) from Google Sheet (auto-snapshot saved first).`
          : batch.syncedToSheet
            ? `Removed "${batch.title}" from the Studio queue. Existing records in Google Sheet are unchanged.`
            : `Cancelled and removed pending batch "${batch.title}".`,
        'success'
      );
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'Could not remove batch.', 'error');
    } finally {
      setBusy(false);
      setActiveBatchActionId(null);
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
        retiredPublicKeys: bundle.retiredPublicKeys,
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

  const handleConfirmRotateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (rotateConfirmText.trim() !== 'ROTATE') {
      setRotateError('Type ROTATE exactly to unlock key rotation.');
      return;
    }
    setModalBusy(true);
    setRotateError(null);
    try {
      const res = await fetch('/api/admin/keys/rotate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ confirm: 'ROTATE' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not rotate hybrid keys.');
      setRotateModalOpen(false);
      setRotateConfirmText('');
      await loadAdminData();
      setFeedback(
        `Rotated to new hybrid keypair (${data.keyId}). Previous public keys were archived permanently and a pre-rotation snapshot was saved. Re-deploy Netlify to publish the updated keyring.`
      );
    } catch (err) {
      setRotateError(err instanceof Error ? err.message : 'Rotation failed.');
    } finally {
      setModalBusy(false);
    }
  };

  const handleSaveManualSnapshot = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/snapshots', {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save snapshot.');
      if (Array.isArray(data.snapshots)) setSnapshots(data.snapshots);
      setFeedback(`Saved recovery snapshot (${data.snapshot?.recordCount ?? 0} certificates).`);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Snapshot failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleExportEncryptedBackup = async (e: React.FormEvent) => {
    e.preventDefault();
    setBackupError(null);
    if (backupPass.length < 10) {
      setBackupError('Use at least 10 characters for your backup passphrase.');
      return;
    }
    if (backupPass !== backupPassConfirm) {
      setBackupError('Passphrases do not match.');
      return;
    }
    setModalBusy(true);
    try {
      const res = await fetch('/api/admin/vault/backup', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ passphrase: backupPass }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Could not create encrypted backup.');
      }
      const blob = await res.blob();
      const dateStr = new Date().toISOString().slice(0, 10);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `megathil-vault-backup-${dateStr}.mgtvault`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setBackupModalOpen(false);
      setBackupPass('');
      setBackupPassConfirm('');
      setFeedback(`Downloaded encrypted backup (megathil-vault-backup-${dateStr}.mgtvault). Keep your passphrase safe.`);
    } catch (err) {
      setBackupError(err instanceof Error ? err.message : 'Backup export failed.');
    } finally {
      setModalBusy(false);
    }
  };

  const openFileRestoreModal = () => {
    setRestoreSource('file');
    setRestoreSnapshotId(null);
    setRestoreEnvelope(null);
    setRestoreFileName('');
    setRestorePass('');
    setRestorePreview(null);
    setRestoreMode('merge');
    setRestoreError(null);
    setRestoreModalOpen(true);
  };

  const handleRestoreFileSelected = async (file: File | null) => {
    setRestoreError(null);
    setRestorePreview(null);
    if (!file) {
      setRestoreEnvelope(null);
      setRestoreFileName('');
      return;
    }
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (parsed?.format !== 'megathil-vault-backup') {
        throw new Error('Select a valid .mgtvault encrypted backup file.');
      }
      setRestoreEnvelope(parsed);
      setRestoreFileName(file.name);
    } catch (err) {
      setRestoreEnvelope(null);
      setRestoreFileName('');
      setRestoreError(err instanceof Error ? err.message : 'Could not read backup file.');
    }
  };

  const handlePreviewBackupRestore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!restoreEnvelope) {
      setRestoreError('Choose a .mgtvault backup file first.');
      return;
    }
    if (!restorePass) {
      setRestoreError('Enter the passphrase used when creating this backup.');
      return;
    }
    setModalBusy(true);
    setRestoreError(null);
    try {
      const res = await fetch('/api/admin/vault/restore/preview', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ envelope: restoreEnvelope, passphrase: restorePass }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not decrypt backup.');
      setRestorePreview(data as RestoreDiffPreview);
      setRestoreMode('merge');
    } catch (err) {
      setRestoreError(err instanceof Error ? err.message : 'Could not decrypt backup.');
    } finally {
      setModalBusy(false);
    }
  };

  const handleOpenSnapshotPreview = async (snap: VaultSnapshotMeta) => {
    setRestoreSource('snapshot');
    setRestoreSnapshotId(snap.id);
    setRestoreEnvelope(null);
    setRestoreFileName('');
    setRestorePass('');
    setRestorePreview(null);
    setRestoreMode('merge');
    setRestoreError(null);
    setRestoreModalOpen(true);
    setModalBusy(true);
    try {
      const res = await fetch(`/api/admin/snapshots/${encodeURIComponent(snap.id)}/preview`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not inspect snapshot.');
      setRestorePreview(data as RestoreDiffPreview);
    } catch (err) {
      setRestoreError(err instanceof Error ? err.message : 'Could not inspect snapshot.');
    } finally {
      setModalBusy(false);
    }
  };

  const handleApplyRestore = async () => {
    setModalBusy(true);
    setRestoreError(null);
    try {
      let res: Response;
      if (restoreSource === 'snapshot' && restoreSnapshotId) {
        res = await fetch(`/api/admin/snapshots/${encodeURIComponent(restoreSnapshotId)}/restore`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({ mode: restoreMode }),
        });
      } else {
        res = await fetch('/api/admin/vault/restore', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({
            envelope: restoreEnvelope,
            passphrase: restorePass,
            mode: restoreMode,
          }),
        });
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Restore failed.');
      setRestoreModalOpen(false);
      setRestorePreview(null);
      setRestorePass('');
      setRestoreEnvelope(null);
      await loadAdminData();
      await onRefreshAll();
      setFeedback(
        `${restoreMode === 'replace' ? 'Replaced' : 'Merged'} vault successfully (${data.recordCount} unique certificate(s), active key ${data.activeKeyId}). A safety snapshot was saved first—re-deploy Netlify to update the live portal.`
      );
    } catch (err) {
      setRestoreError(err instanceof Error ? err.message : 'Restore failed.');
    } finally {
      setModalBusy(false);
    }
  };

  const formatSnapshotReason = (reason: VaultSnapshotMeta['reason']) => {
    switch (reason) {
      case 'pre-rotate':
        return 'Before Key Rotation';
      case 'pre-pq-upgrade':
        return 'Before PQ Upgrade';
      case 'pre-restore':
        return 'Before Backup Restore';
      case 'pre-rollback':
        return 'Before Snapshot Rollback';
      case 'pre-publish':
        return 'Before Sheet Overwrite';
      case 'manual':
      default:
        return 'Manual Save';
    }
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
          <div
            className={`w-full flex items-start justify-between gap-3 text-xs font-medium px-3.5 py-2.5 rounded-lg border ${
              feedbackTone === 'error'
                ? 'bg-red-50 text-red-800 border-red-200'
                : feedbackTone === 'warning'
                  ? 'bg-amber-50 text-amber-900 border-amber-200'
                  : feedbackTone === 'success'
                    ? 'bg-teal-50 text-teal-900 border-teal-200'
                    : 'bg-indigo-50 text-indigo-800 border-indigo-200'
            }`}
          >
            <span className="leading-relaxed">{feedback}</span>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="shrink-0 opacity-70 hover:opacity-100 cursor-pointer"
              aria-label="Dismiss notice"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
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
                              By {b.createdByName} · <span className="tabular-nums">{b.count}</span> certs ·{' '}
                              <span
                                className={
                                  b.syncedToSheet
                                    ? 'text-[#0d9488] font-medium'
                                    : 'text-amber-700 font-medium'
                                }
                              >
                                {b.syncedToSheet ? 'Synced to Sheet' : 'Pending Admin approval'}
                              </span>
                            </div>
                          </div>
                          {confirming ? (
                            <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleDeleteBatch(b, false)}
                                disabled={busy}
                                className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-800 font-semibold hover:bg-slate-50 whitespace-nowrap disabled:opacity-50 cursor-pointer"
                              >
                                {activeBatchActionId === b.id
                                  ? 'Working...'
                                  : b.syncedToSheet
                                    ? 'Queue Only'
                                    : 'Cancel Batch'}
                              </button>
                              {b.syncedToSheet && config?.sheetUrlConfigured && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteBatch(b, true)}
                                  disabled={busy}
                                  className="px-2.5 py-1.5 rounded-lg bg-red-600 text-white font-semibold hover:bg-red-700 whitespace-nowrap disabled:opacity-50 cursor-pointer"
                                >
                                  {activeBatchActionId === b.id ? 'Deleting...' : 'Delete in Sheet'}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteBatchId(null)}
                                disabled={busy}
                                className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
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
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-semibold hover:bg-indigo-700 whitespace-nowrap disabled:opacity-50 cursor-pointer"
                              >
                                <CloudUpload className="w-3.5 h-3.5" />
                                {activeBatchActionId === b.id
                                  ? 'Syncing...'
                                  : b.syncedToSheet
                                    ? 'Re-sync'
                                    : 'Approve & Push'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteBatchId(b.id)}
                                disabled={busy}
                                title={b.syncedToSheet ? 'Remove from queue or delete from Google Sheet' : 'Cancel pending batch'}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:text-red-600 hover:border-red-200 hover:bg-red-50 whitespace-nowrap disabled:opacity-50 cursor-pointer"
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
        <div className="space-y-6 max-w-4xl">
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-start gap-2.5">
                <KeyRound className="w-5 h-5 text-[#6d28f5] mt-0.5 shrink-0" />
                <div>
                  <h2 className="text-base font-semibold text-[#071b52]">
                    Hybrid Post-Quantum Key Vault
                  </h2>
                  <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                    Every new certificate is dual-signed with classical Ed25519 and NIST FIPS 204 ML-DSA-65. Private keys remain strictly on the server.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setRotateConfirmText('');
                  setRotateError(null);
                  setRotateModalOpen(true);
                }}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5 text-slate-600" />
                Rotate Hybrid Keypairs
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-6 gap-y-3 py-4 border-y border-slate-200 text-xs">
              <div>
                <div className="text-slate-500">Algorithm Suite</div>
                <div className="font-mono font-semibold text-[#0d9488] mt-1">
                  Ed25519 + {config.pqAlg || 'ML-DSA-65'}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Active Key ID</div>
                <div className="font-mono font-semibold text-slate-900 mt-1 tabular-nums">
                  {config.keyId}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Created</div>
                <div className="font-mono text-slate-800 mt-1 tabular-nums">
                  {config.keyCreatedAt}
                </div>
              </div>
            </div>

            <div className="space-y-4 text-xs">
              <div>
                <div className="text-slate-500 mb-1">Ed25519 Public Verification Key (32 bytes)</div>
                <div className="font-mono text-[11px] break-all text-slate-900 select-all">
                  {config.publicKeyB64}
                </div>
              </div>
              {config.pqPublicKeyB64 && (
                <div>
                  <div className="text-slate-500 mb-1">
                    ML-DSA-65 Post-Quantum Public Key (1,952 bytes)
                  </div>
                  <div className="font-mono text-[10px] break-all text-slate-700 select-all max-h-24 overflow-y-auto bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                    {config.pqPublicKeyB64}
                  </div>
                </div>
              )}
            </div>

            {((typeof config.legacyRecordCount === 'number' && config.legacyRecordCount > 0) ||
              config.sheetUrlConfigured) && (
              <div className="pt-4 border-t border-slate-200 space-y-3 text-xs">
                <p className="text-slate-700 leading-relaxed">
                  {config.legacyRecordCount ? (
                    <>
                      <strong className="tabular-nums text-slate-900">{config.legacyRecordCount}</strong> certificate(s) inside the Studio vault predate ML-DSA-65.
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
                      className="px-4 py-2 rounded-lg bg-white border border-slate-300 text-slate-800 font-semibold hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Upgrade Vault Only ({config.legacyRecordCount})
                    </button>
                  )}
                  {config.sheetUrlConfigured && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleUpgradeLegacyPq(true)}
                      className="px-4 py-2 rounded-lg bg-[#6d28f5] text-white font-semibold hover:bg-[#5b21b6] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {busy ? 'Upgrading...' : 'Import & Upgrade Google Sheet to PQ'}
                    </button>
                  )}
                </div>
              </div>
            )}

            <div className="pt-4 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setShowRetiredKeys((v) => !v)}
                className="w-full flex items-center justify-between text-left text-xs font-semibold text-slate-800 hover:text-[#0b2d8a] cursor-pointer"
              >
                <span className="inline-flex items-center gap-2">
                  <Archive className="w-4 h-4 text-slate-500" />
                  Retired Public Keys
                  <span className="font-normal text-slate-500 tabular-nums">
                    · {(config.retiredPublicKeys || []).length} archived
                  </span>
                </span>
                {showRetiredKeys ? (
                  <ChevronUp className="w-4 h-4 text-slate-500" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-500" />
                )}
              </button>

              {showRetiredKeys && (
                <div className="mt-3">
                  {!(config.retiredPublicKeys || []).length ? (
                    <p className="text-xs text-slate-500 py-2">
                      No keys have been rotated yet. Whenever you rotate your hybrid keypair, the previous public keys are permanently archived here so older printed QR codes keep verifying forever.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead>
                          <tr className="border-b border-slate-200 text-slate-500">
                            <th className="py-2 pr-4 font-medium">Key ID</th>
                            <th className="py-2 pr-4 font-medium">Algorithm</th>
                            <th className="py-2 pr-4 font-medium">Created</th>
                            <th className="py-2 pr-4 font-medium">Retired</th>
                            <th className="py-2 font-medium">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {(config.retiredPublicKeys || []).map((rk) => (
                            <tr key={rk.keyId} className="hover:bg-slate-50">
                              <td className="py-2.5 pr-4 font-mono font-semibold text-slate-900 tabular-nums">
                                {rk.keyId}
                              </td>
                              <td className="py-2.5 pr-4 font-mono text-slate-700">
                                {rk.pqPublicKeyB64 ? 'Ed25519 + ML-DSA-65' : 'Ed25519'}
                              </td>
                              <td className="py-2.5 pr-4 font-mono text-slate-600 tabular-nums">
                                {rk.createdAt || '—'}
                              </td>
                              <td className="py-2.5 pr-4 font-mono text-slate-600 tabular-nums">
                                {rk.retiredAt}
                              </td>
                              <td className="py-2.5 text-[#0d9488] font-medium">
                                Verification only
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </div>
          </section>

          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-start gap-2.5">
                <History className="w-5 h-5 text-[#0b2d8a] mt-0.5 shrink-0" />
                <div>
                  <h2 className="text-base font-semibold text-[#071b52]">
                    Backups &amp; Recovery
                  </h2>
                  <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                    Export passphrase-encrypted offline backups (.mgtvault), preview conflicts before restoring, or roll back to any of the last 10 automatic snapshots.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setBackupPass('');
                    setBackupPassConfirm('');
                    setBackupError(null);
                    setBackupModalOpen(true);
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0b2d8a] text-white text-xs font-semibold hover:bg-[#071b52] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download Encrypted Backup
                </button>
                <button
                  type="button"
                  onClick={openFileRestoreModal}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Restore from Backup
                </button>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-200 space-y-3">
              <div className="flex items-center justify-between gap-4">
                <div className="text-xs font-semibold text-slate-800">
                  Automatic Snapshots
                  <span className="font-normal text-slate-500 tabular-nums">
                    {' '}· {snapshots.length} of 10 saved
                  </span>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleSaveManualSnapshot}
                  className="text-xs font-semibold text-[#0b2d8a] hover:underline disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Save Snapshot Now
                </button>
              </div>

              {snapshotsLoading ? (
                <div className="space-y-2 py-2">
                  {[0, 1, 2].map((i) => (
                    <div key={i} className="h-9 bg-slate-100 rounded-md animate-pulse" />
                  ))}
                </div>
              ) : !snapshots.length ? (
                <div className="py-6 text-center text-xs text-slate-500 border-t border-slate-100">
                  <p>
                    Restore points are saved automatically before key rotation, PQ upgrades, sheet overwrites, and restores.
                  </p>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleSaveManualSnapshot}
                    className="mt-3 px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                  >
                    Save Snapshot Now
                  </button>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500">
                        <th className="py-2 pr-4 font-medium">Saved At</th>
                        <th className="py-2 pr-4 font-medium">Trigger</th>
                        <th className="py-2 pr-4 font-medium text-right">Certificates</th>
                        <th className="py-2 pr-4 font-medium">Key ID</th>
                        <th className="py-2 text-right font-medium">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {snapshots.map((snap) => (
                        <tr key={snap.id} className="hover:bg-slate-50">
                          <td className="py-2.5 pr-4 font-mono text-slate-700 tabular-nums whitespace-nowrap">
                            {new Date(snap.createdAt).toLocaleString()}
                          </td>
                          <td className="py-2.5 pr-4 text-slate-800 whitespace-nowrap">
                            {formatSnapshotReason(snap.reason)}
                          </td>
                          <td className="py-2.5 pr-4 text-right font-mono text-slate-700 tabular-nums">
                            {snap.recordCount}
                          </td>
                          <td className="py-2.5 pr-4 font-mono text-slate-700 tabular-nums">
                            {snap.activeKeyId}
                          </td>
                          <td className="py-2.5 text-right">
                            <button
                              type="button"
                              onClick={() => handleOpenSnapshotPreview(snap)}
                              className="font-semibold text-[#0b2d8a] hover:underline whitespace-nowrap cursor-pointer"
                            >
                              Restore
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>

          {rotateModalOpen && (
            <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
              <form
                onSubmit={handleConfirmRotateKey}
                className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 space-y-4 shadow-xl"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <ShieldAlert className="w-5 h-5 text-[#dc2626] shrink-0" />
                    <h3 className="text-base font-semibold text-slate-900">
                      Rotate Hybrid Keypairs
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setRotateModalOpen(false)}
                    className="p-1 rounded-md text-slate-500 hover:bg-slate-100 cursor-pointer"
                    aria-label="Close"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="text-xs text-slate-700 space-y-2 leading-relaxed">
                  <p>
                    You are about to replace active signing key{' '}
                    <strong className="font-mono text-slate-900">{config.keyId}</strong> with a brand-new Ed25519 + ML-DSA-65 keypair.
                  </p>
                  <p className="text-slate-600">
                    <strong>Built-in safety net:</strong> an automatic snapshot is saved first, and the current public keys are permanently archived so all existing printed QR codes continue verifying after you re-deploy Netlify.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="rotate-confirm" className="block text-xs font-medium text-slate-700">
                    Type <span className="font-mono font-semibold text-slate-900">ROTATE</span> to confirm
                  </label>
                  <input
                    id="rotate-confirm"
                    type="text"
                    value={rotateConfirmText}
                    onChange={(e) => {
                      setRotateConfirmText(e.target.value);
                      setRotateError(null);
                    }}
                    placeholder="ROTATE"
                    autoComplete="off"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#dc2626]/30 focus:border-[#dc2626]"
                  />
                </div>

                {rotateError && (
                  <p className="text-xs text-[#dc2626] font-medium">{rotateError}</p>
                )}

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setRotateModalOpen(false)}
                    className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={modalBusy || rotateConfirmText.trim() !== 'ROTATE'}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#dc2626] text-white text-xs font-semibold hover:bg-red-700 disabled:opacity-45 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    {modalBusy ? 'Rotating...' : 'Rotate Keys Now'}
                  </button>
                </div>
              </form>
            </div>
          )}

          {backupModalOpen && (
            <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
              <form
                onSubmit={handleExportEncryptedBackup}
                className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 space-y-4 shadow-xl"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Download className="w-5 h-5 text-[#0b2d8a] shrink-0" />
                    <h3 className="text-base font-semibold text-slate-900">
                      Download Encrypted Backup
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setBackupModalOpen(false)}
                    className="p-1 rounded-md text-slate-500 hover:bg-slate-100 cursor-pointer"
                    aria-label="Close"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <p className="text-xs text-slate-600 leading-relaxed">
                  Includes your active &amp; archived keys, issued certificates, templates, and settings encrypted with AES-256-GCM. Store this passphrase safely—a forgotten passphrase cannot be recovered.
                </p>

                <div className="space-y-3">
                  <div className="space-y-1">
                    <label htmlFor="backup-pass" className="block text-xs font-medium text-slate-700">
                      Backup Passphrase (min. 10 characters)
                    </label>
                    <input
                      id="backup-pass"
                      type="password"
                      value={backupPass}
                      onChange={(e) => {
                        setBackupPass(e.target.value);
                        setBackupError(null);
                      }}
                      autoComplete="new-password"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0b2d8a]/25 focus:border-[#0b2d8a]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="backup-pass-confirm" className="block text-xs font-medium text-slate-700">
                      Confirm Passphrase
                    </label>
                    <input
                      id="backup-pass-confirm"
                      type="password"
                      value={backupPassConfirm}
                      onChange={(e) => {
                        setBackupPassConfirm(e.target.value);
                        setBackupError(null);
                      }}
                      autoComplete="new-password"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0b2d8a]/25 focus:border-[#0b2d8a]"
                    />
                  </div>
                </div>

                {backupError && (
                  <p className="text-xs text-[#dc2626] font-medium">{backupError}</p>
                )}

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setBackupModalOpen(false)}
                    className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={modalBusy}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0b2d8a] text-white text-xs font-semibold hover:bg-[#071b52] disabled:opacity-50 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {modalBusy ? 'Encrypting...' : 'Encrypt & Download'}
                  </button>
                </div>
              </form>
            </div>
          )}

          {restoreModalOpen && (
            <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
              <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl p-6 space-y-4 shadow-xl">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Upload className="w-5 h-5 text-[#0b2d8a] shrink-0" />
                    <h3 className="text-base font-semibold text-slate-900">
                      {restorePreview
                        ? 'Preview & Confirm Restore'
                        : restoreSource === 'snapshot'
                          ? 'Inspecting Snapshot...'
                          : 'Restore from Encrypted Backup'}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setRestoreModalOpen(false)}
                    className="p-1 rounded-md text-slate-500 hover:bg-slate-100 cursor-pointer"
                    aria-label="Close"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {!restorePreview && restoreSource === 'file' && (
                  <form onSubmit={handlePreviewBackupRestore} className="space-y-4">
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Upload a <span className="font-mono">.mgtvault</span> file and enter its passphrase. Nothing in your live vault changes until you review the comparison and confirm.
                    </p>
                    <div className="space-y-1.5">
                      <label htmlFor="restore-file" className="block text-xs font-medium text-slate-700">
                        Encrypted Backup File
                      </label>
                      <input
                        id="restore-file"
                        type="file"
                        accept=".mgtvault,.json,application/json"
                        onChange={(e) => handleRestoreFileSelected(e.target.files?.[0] || null)}
                        className="w-full text-xs text-slate-700 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border file:border-slate-300 file:bg-white file:text-xs file:font-semibold file:text-slate-800 hover:file:bg-slate-50"
                      />
                      {restoreFileName && (
                        <p className="text-[11px] font-mono text-[#0d9488]">Loaded: {restoreFileName}</p>
                      )}
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="restore-pass" className="block text-xs font-medium text-slate-700">
                        Backup Passphrase
                      </label>
                      <input
                        id="restore-pass"
                        type="password"
                        value={restorePass}
                        onChange={(e) => {
                          setRestorePass(e.target.value);
                          setRestoreError(null);
                        }}
                        autoComplete="current-password"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0b2d8a]/25 focus:border-[#0b2d8a]"
                      />
                    </div>
                    {restoreError && (
                      <p className="text-xs text-[#dc2626] font-medium">{restoreError}</p>
                    )}
                    <div className="flex items-center justify-end gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => setRestoreModalOpen(false)}
                        className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={modalBusy}
                        className="px-4 py-2 rounded-lg bg-[#0b2d8a] text-white text-xs font-semibold hover:bg-[#071b52] disabled:opacity-50 cursor-pointer"
                      >
                        {modalBusy ? 'Decrypting...' : 'Decrypt & Preview'}
                      </button>
                    </div>
                  </form>
                )}

                {!restorePreview && restoreSource === 'snapshot' && (
                  <div className="py-4 space-y-3">
                    {modalBusy && (
                      <p className="text-xs text-slate-600">Comparing snapshot against your active vault...</p>
                    )}
                    {restoreError && (
                      <p className="text-xs text-[#dc2626] font-medium">{restoreError}</p>
                    )}
                  </div>
                )}

                {restorePreview && (
                  <div className="space-y-4">
                    <div className="text-xs text-slate-600">
                      <span className="font-semibold text-slate-900">{restorePreview.sourceLabel}</span>
                      {restorePreview.backupCreatedAt && (
                        <>
                          {' '}· <span className="font-mono tabular-nums">{new Date(restorePreview.backupCreatedAt).toLocaleString()}</span>
                        </>
                      )}
                    </div>

                    <div className="overflow-x-auto border-y border-slate-200">
                      <table className="w-full text-xs border-collapse">
                        <thead>
                          <tr className="border-b border-slate-200 text-slate-500">
                            <th className="py-2 text-left font-medium">Item</th>
                            <th className="py-2 text-right font-medium">Current</th>
                            <th className="py-2 text-right font-medium">Incoming</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 tabular-nums font-mono">
                          <tr>
                            <td className="py-2 font-sans text-slate-700">Unique Certificates</td>
                            <td className="py-2 text-right text-slate-900">{restorePreview.current.recordCount}</td>
                            <td className="py-2 text-right text-slate-900">{restorePreview.incoming.recordCount}</td>
                          </tr>
                          <tr>
                            <td className="py-2 font-sans text-slate-700">Templates</td>
                            <td className="py-2 text-right text-slate-900">{restorePreview.current.templateCount}</td>
                            <td className="py-2 text-right text-slate-900">{restorePreview.incoming.templateCount}</td>
                          </tr>
                          <tr>
                            <td className="py-2 font-sans text-slate-700">Active Key ID</td>
                            <td className="py-2 text-right text-slate-900">{restorePreview.current.activeKeyId}</td>
                            <td className="py-2 text-right text-slate-900">{restorePreview.incoming.activeKeyId}</td>
                          </tr>
                          <tr>
                            <td className="py-2 font-sans text-slate-700">Archived Public Keys</td>
                            <td className="py-2 text-right text-slate-900">{restorePreview.current.archivedKeyCount}</td>
                            <td className="py-2 text-right text-slate-900">{restorePreview.incoming.archivedKeyCount}</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>

                    <p className="text-xs text-slate-600 tabular-nums leading-relaxed">
                      <strong className="text-[#0d9488]">+{restorePreview.diff.newRecords} new</strong> certificate(s) ·{' '}
                      {restorePreview.diff.matchingRecords} matching ·{' '}
                      <span className={restorePreview.diff.statusConflicts > 0 ? 'text-[#d97706] font-semibold' : ''}>
                        {restorePreview.diff.statusConflicts} status conflict(s)
                      </span>{' '}
                      · +{restorePreview.diff.templatesToAdd} template(s) · +{restorePreview.diff.archivedKeysToAdd} archived key(s)
                    </p>

                    <div className="space-y-2 text-xs">
                      <label className="flex items-start gap-2.5 p-3 rounded-lg border border-slate-200 cursor-pointer hover:bg-slate-50">
                        <input
                          type="radio"
                          name="restore-mode"
                          checked={restoreMode === 'merge'}
                          onChange={() => setRestoreMode('merge')}
                          className="mt-0.5"
                        />
                        <span>
                          <span className="font-semibold text-slate-900 block">
                            Merge missing records &amp; archive keys (Recommended)
                          </span>
                          <span className="text-slate-600">
                            Keeps your current active signing key and existing records intact while adding missing certificates, templates, and older public keys.
                          </span>
                        </span>
                      </label>
                      <label className="flex items-start gap-2.5 p-3 rounded-lg border border-slate-200 cursor-pointer hover:bg-slate-50">
                        <input
                          type="radio"
                          name="restore-mode"
                          checked={restoreMode === 'replace'}
                          onChange={() => setRestoreMode('replace')}
                          className="mt-0.5"
                        />
                        <span>
                          <span className="font-semibold text-slate-900 block">
                            Full replace (auto-snapshot saved first)
                          </span>
                          <span className="text-slate-600">
                            Overwrites the entire vault with this backup’s keys, batches, templates, and settings.
                          </span>
                        </span>
                      </label>
                    </div>

                    {restoreError && (
                      <p className="text-xs text-[#dc2626] font-medium">{restoreError}</p>
                    )}

                    <div className="flex items-center justify-end gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => setRestoreModalOpen(false)}
                        className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={modalBusy}
                        onClick={handleApplyRestore}
                        className={`px-4 py-2 rounded-lg text-white text-xs font-semibold disabled:opacity-50 cursor-pointer ${
                          restoreMode === 'replace'
                            ? 'bg-[#dc2626] hover:bg-red-700'
                            : 'bg-[#0b2d8a] hover:bg-[#071b52]'
                        }`}
                      >
                        {modalBusy
                          ? 'Restoring...'
                          : restoreMode === 'replace'
                            ? 'Save Snapshot & Replace Vault'
                            : 'Merge into Vault'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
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
