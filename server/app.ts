import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { getStore } from '@netlify/blobs';
import express from 'express';
import nacl from 'tweetnacl';
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const VAULT_FILE = path.join(DATA_DIR, 'vault.json');

export interface StoredUser {
  id: string;
  name: string;
  email: string;
  role: 'admin' | 'manager';
  status: 'active' | 'pending' | 'disabled';
  pinSalt: string;
  pinHash: string;
  createdAt: string;
}

export interface StoredBatch {
  id: string;
  title: string;
  templateId: string;
  templateName: string;
  createdById: string;
  createdByName: string;
  createdByEmail: string;
  createdAt: string;
  count: number;
  syncedToSheet: boolean;
  syncedAt?: string;
  records: StoredRecord[];
}

export interface StoredRecord {
  id: string;
  slug: string;
  row: Record<string, string>;
  publicFields: Record<string, string>;
  templateId: string;
  issuedAt: string;
  token: string;
  pqSig?: string;
  sigAlg?: 'Ed25519+ML-DSA-65' | 'Ed25519';
  verifyUrl: string;
  status: 'valid' | 'revoked';
}

export interface StoredLmsKey {
  id: string;
  label: string;
  prefix: string;
  keyHash: string;
  createdAt: string;
  lastUsedAt?: string;
}

export interface RetiredPublicKey {
  keyId: string;
  publicKeyB64: string;
  pqAlg?: 'ML-DSA-65';
  pqPublicKeyB64?: string;
  createdAt: string;
  retiredAt: string;
}

export type SnapshotReason =
  | 'pre-rotate'
  | 'pre-pq-upgrade'
  | 'pre-restore'
  | 'pre-rollback'
  | 'pre-publish'
  | 'manual';

export interface VaultSnapshotMeta {
  id: string;
  createdAt: string;
  reason: SnapshotReason;
  recordCount: number;
  batchCount: number;
  activeKeyId: string;
  archivedKeyCount: number;
}

export interface EncryptedBackupEnvelope {
  format: 'megathil-vault-backup';
  version: 1;
  createdAt: string;
  kdf: 'scrypt';
  salt: string;
  cipher: 'aes-256-gcm';
  iv: string;
  authTag: string;
  ciphertext: string;
}

export interface VaultData {
  sessionSecret?: string;
  users: StoredUser[];
  signingKey: {
    keyId: string;
    publicKeyB64: string;
    secretKeyB64: string;
    pqAlg?: 'ML-DSA-65';
    pqPublicKeyB64?: string;
    pqSecretKeyB64?: string;
    createdAt: string;
  };
  retiredPublicKeys?: RetiredPublicKey[];
  templates: Record<string, unknown>[];
  batches: StoredBatch[];
  lmsApiKeys: StoredLmsKey[];
  config: {
    orgName: string;
    baseUrl: string;
    headline: string;
    footer: string;
    allowedPublicFields: string[];
    allowDownloads: boolean;
    googleScriptUrl: string;
    googleAdminKey: string;
    netlifyAuthToken: string;
    netlifySiteId: string;
    webhookUrl: string;
  };
}

function toBase64Url(bytes: Uint8Array): string {
  return Buffer.from(bytes)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function fromBase64Url(str: string): Uint8Array {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  return new Uint8Array(Buffer.from(padded, 'base64'));
}

function slugifyId(id: string): string {
  return String(id ?? '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9._-]+/g, '_');
}

function computeKeyId(pub: Uint8Array): string {
  return crypto.createHash('sha256').update(pub).digest('hex').slice(0, 8).toUpperCase();
}

function createMlDsa65KeyPair() {
  const pq = ml_dsa65.keygen();
  return {
    pqAlg: 'ML-DSA-65' as const,
    pqPublicKeyB64: toBase64Url(pq.publicKey),
    pqSecretKeyB64: toBase64Url(pq.secretKey),
  };
}

function createHybridSigningKey() {
  const kp = nacl.sign.keyPair();
  const pq = createMlDsa65KeyPair();
  return {
    keyId: computeKeyId(kp.publicKey),
    publicKeyB64: toBase64Url(kp.publicKey),
    secretKeyB64: toBase64Url(kp.secretKey),
    ...pq,
    createdAt: new Date().toISOString().slice(0, 10),
  };
}

function hashPin(pin: string, salt?: string): { salt: string; hash: string } {
  const s = salt || crypto.randomBytes(16).toString('hex');
  const h = crypto.scryptSync(pin, s, 32).toString('hex');
  return { salt: s, hash: h };
}

function verifyPin(pin: string, salt: string, expectedHash: string): boolean {
  const actual = Buffer.from(crypto.scryptSync(pin, salt, 32).toString('hex'), 'hex');
  const target = Buffer.from(expectedHash, 'hex');
  if (actual.length !== target.length) return false;
  return crypto.timingSafeEqual(actual, target);
}

function isNetlifyBlobsAvailable(): boolean {
  return Boolean(
    (globalThis as { netlifyBlobsContext?: unknown }).netlifyBlobsContext ||
      (process.env.NETLIFY_BLOBS_CONTEXT || '').trim()
  );
}

function isServerlessRuntime(): boolean {
  return Boolean(
    process.env.AWS_LAMBDA_FUNCTION_NAME ||
      process.env.LAMBDA_TASK_ROOT ||
      process.env.NETLIFY
  );
}

function createInitialVault(): VaultData {
  return {
    sessionSecret: crypto.randomBytes(32).toString('hex'),
    users: [],
    signingKey: createHybridSigningKey(),
    retiredPublicKeys: [],
    templates: [],
    batches: [],
    lmsApiKeys: [],
    config: {
      orgName: 'Megathil Endeavours',
      baseUrl: (process.env.PORTAL_BASE_URL || 'https://verify-megathil.netlify.app/').trim(),
      headline: 'Verify a Megathil Certificate',
      footer: 'Megathil Endeavours (OPC) Private Limited',
      allowedPublicFields: ['Student Name', 'Department', 'Year', 'Program'],
      allowDownloads: true,
      googleScriptUrl: (process.env.GOOGLE_SCRIPT_URL || '').trim(),
      googleAdminKey: (process.env.GOOGLE_ADMIN_KEY || '').trim(),
      netlifyAuthToken: (process.env.NETLIFY_AUTH_TOKEN || '').trim(),
      netlifySiteId: (process.env.NETLIFY_SITE_ID || '').trim(),
      webhookUrl: '',
    },
  };
}

function sanitizeRetiredKey(entry: Partial<RetiredPublicKey> | null | undefined): RetiredPublicKey | null {
  if (!entry || typeof entry !== 'object') return null;
  if (typeof entry.keyId !== 'string' || typeof entry.publicKeyB64 !== 'string') return null;
  if (!entry.keyId.trim() || !entry.publicKeyB64.trim()) return null;
  return {
    keyId: entry.keyId.trim(),
    publicKeyB64: entry.publicKeyB64.trim(),
    ...(entry.pqPublicKeyB64
      ? { pqAlg: 'ML-DSA-65' as const, pqPublicKeyB64: String(entry.pqPublicKeyB64).trim() }
      : {}),
    createdAt: String(entry.createdAt || ''),
    retiredAt: String(entry.retiredAt || new Date().toISOString().slice(0, 10)),
  };
}

function normalizeVault(raw: Partial<VaultData>): { vault: VaultData; migrated: boolean } {
  const fallback = createInitialVault();
  let migrated = !raw.sessionSecret;
  let signingKey = raw.signingKey || fallback.signingKey;
  if (!signingKey.pqPublicKeyB64 || !signingKey.pqSecretKeyB64 || signingKey.pqAlg !== 'ML-DSA-65') {
    const pq = createMlDsa65KeyPair();
    signingKey = {
      ...signingKey,
      ...pq,
    };
    migrated = true;
  }
  const retiredRaw = Array.isArray(raw.retiredPublicKeys) ? raw.retiredPublicKeys : [];
  const retiredSeen = new Set<string>();
  const retiredPublicKeys: RetiredPublicKey[] = [];
  for (const r of retiredRaw) {
    const clean = sanitizeRetiredKey(r);
    if (clean && !retiredSeen.has(clean.keyId)) {
      retiredSeen.add(clean.keyId);
      retiredPublicKeys.push(clean);
    }
  }
  const vault: VaultData = {
    sessionSecret: raw.sessionSecret || fallback.sessionSecret,
    users: Array.isArray(raw.users) ? raw.users : [],
    signingKey,
    retiredPublicKeys,
    templates: Array.isArray(raw.templates) ? raw.templates : [],
    batches: Array.isArray(raw.batches) ? raw.batches : [],
    lmsApiKeys: Array.isArray(raw.lmsApiKeys) ? raw.lmsApiKeys : [],
    config: {
      ...fallback.config,
      ...(raw.config || {}),
    },
  };
  return { vault, migrated };
}

function getBlobsStore() {
  const raw =
    (globalThis as { netlifyBlobsContext?: unknown }).netlifyBlobsContext ||
    (process.env.NETLIFY_BLOBS_CONTEXT || '').trim();
  if (typeof raw === 'string' && raw) {
    try {
      const parsed = JSON.parse(Buffer.from(raw, 'base64').toString('utf8')) as {
        uncachedEdgeURL?: string;
      };
      if (parsed && parsed.uncachedEdgeURL) {
        return getStore({ name: 'megathil-vault', consistency: 'strong' });
      }
    } catch {
      // fall through to standard store
    }
  }
  return getStore('megathil-vault');
}

async function loadVault(): Promise<VaultData> {
  if (isNetlifyBlobsAvailable()) {
    const store = getBlobsStore();
    const stored = (await store.get('vault.json', { type: 'json' })) as Partial<VaultData> | null;
    if (stored && typeof stored === 'object') {
      const { vault: normalized, migrated } = normalizeVault(stored);
      if (migrated) {
        await store.setJSON('vault.json', normalized);
      }
      return normalized;
    }
    const fresh = createInitialVault();
    await store.setJSON('vault.json', fresh);
    return fresh;
  }

  if (isServerlessRuntime()) {
    throw new Error(
      'Cloud storage (Netlify Blobs) is not initialized for this request. Redeploy the site from Netlify with Functions enabled.'
    );
  }

  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (fs.existsSync(VAULT_FILE)) {
    try {
      const raw = JSON.parse(fs.readFileSync(VAULT_FILE, 'utf8')) as Partial<VaultData>;
      const { vault: normalized, migrated } = normalizeVault(raw);
      if (migrated) {
        fs.writeFileSync(VAULT_FILE, JSON.stringify(normalized, null, 2), 'utf8');
      }
      return normalized;
    } catch {
      // fall through to fresh vault
    }
  }
  const initial = createInitialVault();
  await saveVault(initial);
  return initial;
}

async function saveVault(vault: VaultData): Promise<void> {
  if (isNetlifyBlobsAvailable()) {
    const store = getBlobsStore();
    await store.setJSON('vault.json', vault);
    return;
  }
  if (isServerlessRuntime()) {
    throw new Error(
      'Cloud storage (Netlify Blobs) is not initialized for this request. Redeploy the site from Netlify with Functions enabled.'
    );
  }
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(VAULT_FILE, JSON.stringify(vault, null, 2), 'utf8');
}

const SNAPSHOTS_DIR = path.resolve(DATA_DIR, 'snapshots');
const SNAPSHOTS_INDEX_FILE = path.join(SNAPSHOTS_DIR, 'index.json');
const MAX_AUTO_SNAPSHOTS = 10;
const SAFE_SNAPSHOT_ID = /^[a-zA-Z0-9_-]{4,80}$/;

function resolveSnapshotFilePath(id: string): string {
  if (!SAFE_SNAPSHOT_ID.test(id)) {
    throw new Error('Invalid snapshot ID.');
  }
  const resolved = path.resolve(SNAPSHOTS_DIR, `${id}.json`);
  if (!resolved.startsWith(SNAPSHOTS_DIR + path.sep)) {
    throw new Error('Invalid snapshot path.');
  }
  return resolved;
}

function countUniqueRecords(vault: VaultData): number {
  const seen = new Set<string>();
  for (const b of vault.batches) {
    for (const r of b.records) {
      seen.add(r.slug);
    }
  }
  return seen.size;
}

async function listSnapshots(): Promise<VaultSnapshotMeta[]> {
  if (isNetlifyBlobsAvailable()) {
    const store = getBlobsStore();
    const list = (await store.get('snapshots/index.json', { type: 'json' })) as VaultSnapshotMeta[] | null;
    return Array.isArray(list) ? list : [];
  }
  if (isServerlessRuntime()) return [];
  if (!fs.existsSync(SNAPSHOTS_INDEX_FILE)) return [];
  try {
    const raw = JSON.parse(fs.readFileSync(SNAPSHOTS_INDEX_FILE, 'utf8'));
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

async function saveSnapshotsIndex(list: VaultSnapshotMeta[]): Promise<void> {
  if (isNetlifyBlobsAvailable()) {
    const store = getBlobsStore();
    await store.setJSON('snapshots/index.json', list);
    return;
  }
  if (isServerlessRuntime()) return;
  fs.mkdirSync(SNAPSHOTS_DIR, { recursive: true });
  fs.writeFileSync(SNAPSHOTS_INDEX_FILE, JSON.stringify(list, null, 2), 'utf8');
}

async function saveSnapshot(vault: VaultData, reason: SnapshotReason): Promise<VaultSnapshotMeta> {
  const now = new Date();
  const stamp = now.toISOString().replace(/[:.]/g, '-');
  const id = `snap_${stamp}_${crypto.randomBytes(3).toString('hex')}`;
  const meta: VaultSnapshotMeta = {
    id,
    createdAt: now.toISOString(),
    reason,
    recordCount: countUniqueRecords(vault),
    batchCount: vault.batches.length,
    activeKeyId: vault.signingKey.keyId,
    archivedKeyCount: (vault.retiredPublicKeys || []).length,
  };

  if (isNetlifyBlobsAvailable()) {
    const store = getBlobsStore();
    await store.setJSON(`snapshots/${id}.json`, vault);
    const existing = await listSnapshots();
    const updated = [meta, ...existing];
    const pruned = updated.slice(MAX_AUTO_SNAPSHOTS);
    const kept = updated.slice(0, MAX_AUTO_SNAPSHOTS);
    await saveSnapshotsIndex(kept);
    for (const old of pruned) {
      if (SAFE_SNAPSHOT_ID.test(old.id)) {
        try {
          await store.delete(`snapshots/${old.id}.json`);
        } catch {
          // non-fatal prune cleanup
        }
      }
    }
    return meta;
  }

  if (!isServerlessRuntime()) {
    fs.mkdirSync(SNAPSHOTS_DIR, { recursive: true });
    const filePath = resolveSnapshotFilePath(id);
    fs.writeFileSync(filePath, JSON.stringify(vault), 'utf8');
    const existing = await listSnapshots();
    const updated = [meta, ...existing];
    const pruned = updated.slice(MAX_AUTO_SNAPSHOTS);
    const kept = updated.slice(0, MAX_AUTO_SNAPSHOTS);
    await saveSnapshotsIndex(kept);
    for (const old of pruned) {
      try {
        const oldPath = resolveSnapshotFilePath(old.id);
        if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
      } catch {
        // non-fatal prune cleanup
      }
    }
  }
  return meta;
}

async function loadSnapshot(id: string): Promise<VaultData | null> {
  if (!SAFE_SNAPSHOT_ID.test(id)) return null;
  if (isNetlifyBlobsAvailable()) {
    const store = getBlobsStore();
    const raw = (await store.get(`snapshots/${id}.json`, { type: 'json' })) as Partial<VaultData> | null;
    if (!raw || typeof raw !== 'object') return null;
    return normalizeVault(raw).vault;
  }
  if (isServerlessRuntime()) return null;
  const filePath = resolveSnapshotFilePath(id);
  if (!fs.existsSync(filePath)) return null;
  try {
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Partial<VaultData>;
    return normalizeVault(raw).vault;
  } catch {
    return null;
  }
}

function encryptVaultBackup(vault: VaultData, passphrase: string): EncryptedBackupEnvelope {
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = crypto.scryptSync(passphrase, salt, 32, { N: 16384, r: 8, p: 1 });
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(vault), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return {
    format: 'megathil-vault-backup',
    version: 1,
    createdAt: new Date().toISOString(),
    kdf: 'scrypt',
    salt: salt.toString('base64'),
    cipher: 'aes-256-gcm',
    iv: iv.toString('base64'),
    authTag: authTag.toString('base64'),
    ciphertext: encrypted.toString('base64'),
  };
}

function decryptVaultBackup(
  envelopeRaw: unknown,
  passphrase: string
): { vault: VaultData; createdAt: string } {
  if (!envelopeRaw || typeof envelopeRaw !== 'object') {
    throw new Error('Invalid backup file format.');
  }
  const env = envelopeRaw as Partial<EncryptedBackupEnvelope>;
  if (env.format !== 'megathil-vault-backup' || env.version !== 1 || env.cipher !== 'aes-256-gcm') {
    throw new Error('Unsupported backup file format or version.');
  }
  if (
    typeof env.salt !== 'string' ||
    typeof env.iv !== 'string' ||
    typeof env.authTag !== 'string' ||
    typeof env.ciphertext !== 'string'
  ) {
    throw new Error('Backup file is missing required encryption fields.');
  }
  try {
    const salt = Buffer.from(env.salt, 'base64');
    const iv = Buffer.from(env.iv, 'base64');
    const authTag = Buffer.from(env.authTag, 'base64');
    const ciphertext = Buffer.from(env.ciphertext, 'base64');
    if (salt.length < 8 || iv.length !== 12 || authTag.length !== 16 || ciphertext.length === 0) {
      throw new Error('Malformed encrypted payload.');
    }
    const key = crypto.scryptSync(passphrase, salt, 32, { N: 16384, r: 8, p: 1 });
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    const parsed = JSON.parse(decrypted.toString('utf8')) as Partial<VaultData>;
    if (!parsed || typeof parsed !== 'object' || !parsed.signingKey) {
      throw new Error('Decrypted backup payload is invalid.');
    }
    return {
      vault: normalizeVault(parsed).vault,
      createdAt: String(env.createdAt || ''),
    };
  } catch {
    throw new Error('Wrong passphrase or corrupted backup file.');
  }
}

function collectPublicKeyCandidates(vault: VaultData): {
  keyId: string;
  publicKeyB64: string;
  pqPublicKeyB64?: string;
  isRetired: boolean;
}[] {
  const list = [
    {
      keyId: vault.signingKey.keyId,
      publicKeyB64: vault.signingKey.publicKeyB64,
      pqPublicKeyB64: vault.signingKey.pqPublicKeyB64,
      isRetired: false,
    },
  ];
  for (const r of vault.retiredPublicKeys || []) {
    if (r.publicKeyB64) {
      list.push({
        keyId: r.keyId,
        publicKeyB64: r.publicKeyB64,
        pqPublicKeyB64: r.pqPublicKeyB64,
        isRetired: true,
      });
    }
  }
  return list;
}

function verifyTokenWithKeyring(
  vault: VaultData,
  pBytes: Uint8Array,
  edSigBytes: Uint8Array,
  pqSigStr?: string
): {
  valid: boolean;
  edOk: boolean;
  pqOk: boolean;
  keyId: string;
  isRetired: boolean;
  sigAlg: 'Ed25519+ML-DSA-65' | 'Ed25519';
} {
  const candidates = collectPublicKeyCandidates(vault);
  const sigAlg: 'Ed25519+ML-DSA-65' | 'Ed25519' = pqSigStr ? 'Ed25519+ML-DSA-65' : 'Ed25519';
  let pqSigBytes: Uint8Array | null = null;
  if (pqSigStr) {
    try {
      pqSigBytes = fromBase64Url(pqSigStr);
    } catch {
      return { valid: false, edOk: false, pqOk: false, keyId: '', isRetired: false, sigAlg };
    }
  }
  for (const cand of candidates) {
    try {
      const edPub = fromBase64Url(cand.publicKeyB64);
      const edOk =
        edSigBytes.length === 64 &&
        edPub.length === 32 &&
        nacl.sign.detached.verify(pBytes, edSigBytes, edPub);
      if (!edOk) continue;
      if (pqSigBytes) {
        if (!cand.pqPublicKeyB64) continue;
        const pqPubBytes = fromBase64Url(cand.pqPublicKeyB64);
        const pqOk =
          pqSigBytes.length === 3309 &&
          pqPubBytes.length === 1952 &&
          ml_dsa65.verify(pqSigBytes, pBytes, pqPubBytes);
        if (!pqOk) continue;
        return { valid: true, edOk: true, pqOk: true, keyId: cand.keyId, isRetired: cand.isRetired, sigAlg };
      }
      return { valid: true, edOk: true, pqOk: false, keyId: cand.keyId, isRetired: cand.isRetired, sigAlg };
    } catch {
      continue;
    }
  }
  return { valid: false, edOk: false, pqOk: false, keyId: '', isRetired: false, sigAlg };
}

function computeVaultDiff(
  current: VaultData,
  incoming: VaultData,
  sourceLabel: string,
  backupCreatedAt: string
) {
  const curBySlug = new Map<string, StoredRecord>();
  for (const b of current.batches) {
    for (const r of b.records) curBySlug.set(r.slug, r);
  }
  const incBySlug = new Map<string, StoredRecord>();
  for (const b of incoming.batches) {
    for (const r of b.records) incBySlug.set(r.slug, r);
  }
  let newRecords = 0;
  let matchingRecords = 0;
  let statusConflicts = 0;
  for (const [slug, incRec] of incBySlug) {
    const curRec = curBySlug.get(slug);
    if (!curRec) newRecords += 1;
    else {
      matchingRecords += 1;
      if (curRec.status !== incRec.status) statusConflicts += 1;
    }
  }
  const curTplIds = new Set(current.templates.map((t) => String(t.id || '')));
  const templatesToAdd = incoming.templates.filter((t) => !curTplIds.has(String(t.id || ''))).length;

  const curKeyIds = new Set<string>([
    current.signingKey.keyId,
    ...(current.retiredPublicKeys || []).map((k) => k.keyId),
  ]);
  let archivedKeysToAdd = 0;
  const incKeySet = new Set<string>();
  for (const k of incoming.retiredPublicKeys || []) {
    if (!curKeyIds.has(k.keyId) && !incKeySet.has(k.keyId)) {
      incKeySet.add(k.keyId);
      archivedKeysToAdd += 1;
    }
  }
  if (!curKeyIds.has(incoming.signingKey.keyId) && !incKeySet.has(incoming.signingKey.keyId)) {
    archivedKeysToAdd += 1;
  }

  return {
    sourceLabel,
    backupCreatedAt,
    current: {
      recordCount: curBySlug.size,
      batchCount: current.batches.length,
      templateCount: current.templates.length,
      activeKeyId: current.signingKey.keyId,
      archivedKeyCount: (current.retiredPublicKeys || []).length,
    },
    incoming: {
      recordCount: incBySlug.size,
      batchCount: incoming.batches.length,
      templateCount: incoming.templates.length,
      activeKeyId: incoming.signingKey.keyId,
      archivedKeyCount: (incoming.retiredPublicKeys || []).length,
    },
    diff: {
      newRecords,
      matchingRecords,
      statusConflicts,
      templatesToAdd,
      archivedKeysToAdd,
      activeKeyChanged: current.signingKey.keyId !== incoming.signingKey.keyId,
    },
  };
}

function mergeVaults(current: VaultData, incoming: VaultData): VaultData {
  // Archive any retired keys from both sides plus incoming's active public key if different
  const mergedRetired: RetiredPublicKey[] = [...(current.retiredPublicKeys || [])];
  const seenKeys = new Set<string>([
    current.signingKey.keyId,
    ...mergedRetired.map((k) => k.keyId),
  ]);
  for (const k of incoming.retiredPublicKeys || []) {
    const clean = sanitizeRetiredKey(k);
    if (clean && !seenKeys.has(clean.keyId)) {
      seenKeys.add(clean.keyId);
      mergedRetired.push(clean);
    }
  }
  if (!seenKeys.has(incoming.signingKey.keyId)) {
    mergedRetired.push({
      keyId: incoming.signingKey.keyId,
      publicKeyB64: incoming.signingKey.publicKeyB64,
      ...(incoming.signingKey.pqPublicKeyB64
        ? { pqAlg: 'ML-DSA-65', pqPublicKeyB64: incoming.signingKey.pqPublicKeyB64 }
        : {}),
      createdAt: incoming.signingKey.createdAt,
      retiredAt: new Date().toISOString().slice(0, 10),
    });
    seenKeys.add(incoming.signingKey.keyId);
  }

  // Merge templates by ID (keeping existing local templates untouched)
  const mergedTemplates = [...current.templates];
  const seenTplIds = new Set(mergedTemplates.map((t) => String(t.id || '')));
  for (const tpl of incoming.templates) {
    const tid = String(tpl.id || '');
    if (tid && !seenTplIds.has(tid)) {
      seenTplIds.add(tid);
      mergedTemplates.push(tpl);
    }
  }

  // Merge missing certificate records grouped under their original batch IDs
  const existingSlugs = new Set<string>();
  const batchById = new Map<string, StoredBatch>();
  const mergedBatches: StoredBatch[] = current.batches.map((b) => {
    const copy: StoredBatch = { ...b, records: [...b.records] };
    copy.records.forEach((r) => existingSlugs.add(r.slug));
    batchById.set(copy.id, copy);
    return copy;
  });

  for (const incBatch of incoming.batches) {
    const missing = incBatch.records.filter((r) => !existingSlugs.has(r.slug));
    if (!missing.length) continue;
    missing.forEach((r) => existingSlugs.add(r.slug));
    const target = batchById.get(incBatch.id);
    if (target) {
      target.records.push(...missing);
      target.count = target.records.length;
    } else {
      const added: StoredBatch = {
        ...incBatch,
        records: missing,
        count: missing.length,
      };
      mergedBatches.push(added);
      batchById.set(added.id, added);
    }
  }

  return {
    ...current,
    retiredPublicKeys: mergedRetired,
    templates: mergedTemplates,
    batches: mergedBatches,
  };
}

function getSessionSecret(vault: VaultData): string {
  return (process.env.SESSION_SECRET || '').trim() || vault.sessionSecret || 'megathil-fallback-secret';
}

function signSession(user: StoredUser, secret: string): string {
  const exp = Date.now() + 1000 * 60 * 60 * 12;
  const body = toBase64Url(
    Buffer.from(JSON.stringify({ uid: user.id, role: user.role, exp }), 'utf8')
  );
  const sig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifySession(
  token: string,
  secret: string
): { uid: string; role: 'admin' | 'manager' } | null {
  const parts = String(token || '').split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expected = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(fromBase64Url(body)).toString('utf8'));
    if (!parsed.uid || !parsed.exp || Date.now() > Number(parsed.exp)) return null;
    return { uid: String(parsed.uid), role: parsed.role };
  } catch {
    return null;
  }
}

function sanitizeUser(u: StoredUser) {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    status: u.status,
    createdAt: u.createdAt,
  };
}

function generateCertId(prefix: string, index: number, suffixLen = 6): string {
  const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const seq = String(index + 1).padStart(4, '0');
  const clean = (prefix || 'MGT-2026').trim().replace(/-+$/g, '');
  if (suffixLen <= 0) return `${clean}-${seq}`;
  const bytes = crypto.randomBytes(suffixLen);
  let rnd = '';
  for (let i = 0; i < suffixLen; i++) rnd += ALPHABET[bytes[i] % ALPHABET.length];
  return `${clean}-${seq}-${rnd}`;
}

function signRecordServer(
  vault: VaultData,
  params: {
    row: Record<string, string>;
    templateId: string;
    issuedAt: string;
    id: string;
    qrMode?: 'short' | 'embedded';
    status?: 'valid' | 'revoked';
    preserveAllFields?: boolean;
  }
): StoredRecord {
  const publicFields: Record<string, string> = {};
  const allowed =
    params.preserveAllFields || !vault.config.allowedPublicFields.length
      ? Object.keys(params.row)
      : vault.config.allowedPublicFields;

  for (const field of allowed) {
    if (
      field === 'Certificate ID' ||
      field === 'Slug' ||
      field === 'Status' ||
      field === 'Template' ||
      field === 'Data' ||
      field === 'Public JSON' ||
      field === 'Signature Token' ||
      field === 'Verify URL' ||
      field === 'Updated At'
    ) {
      continue;
    }
    const val = params.row[field];
    if (val != null && String(val).trim() !== '') {
      publicFields[field] = String(val).trim();
    }
  }

  const sortedData: Record<string, string> = {};
  Object.keys(publicFields)
    .sort()
    .forEach((k) => {
      sortedData[k] = publicFields[k];
    });

  const payload = {
    v: 1,
    id: params.id,
    t: params.templateId,
    iss: params.issuedAt,
    k: vault.signingKey.keyId,
    d: sortedData,
  };
  const payloadBytes = new Uint8Array(Buffer.from(JSON.stringify(payload), 'utf8'));
  const secretBytes = fromBase64Url(vault.signingKey.secretKeyB64);
  const sigBytes = nacl.sign.detached(payloadBytes, secretBytes);
  const token = `${toBase64Url(payloadBytes)}.${toBase64Url(sigBytes)}`;

  let pqSig: string | undefined;
  let sigAlg: 'Ed25519+ML-DSA-65' | 'Ed25519' = 'Ed25519';
  if (vault.signingKey.pqSecretKeyB64 && vault.signingKey.pqAlg === 'ML-DSA-65') {
    const pqSecretBytes = fromBase64Url(vault.signingKey.pqSecretKeyB64);
    const pqSigBytes = ml_dsa65.sign(payloadBytes, pqSecretBytes);
    pqSig = toBase64Url(pqSigBytes);
    sigAlg = 'Ed25519+ML-DSA-65';
  }

  const base = (vault.config.baseUrl || 'https://verify-megathil.netlify.app/')
    .trim()
    .replace(/[?#].*$/, '')
    .replace(/\/+$/, '');

  const mode = params.qrMode === 'embedded' ? 'embedded' : 'short';
  const verifyUrl =
    mode === 'embedded' ? `${base}/#p=${token}` : `${base}/?id=${encodeURIComponent(params.id)}`;

  return {
    id: params.id,
    slug: slugifyId(params.id),
    row: { ...params.row, 'Certificate ID': params.id, 'Issued Date': params.issuedAt },
    publicFields,
    templateId: params.templateId,
    issuedAt: params.issuedAt,
    token,
    ...(pqSig ? { pqSig } : {}),
    sigAlg,
    verifyUrl,
    status: params.status === 'revoked' ? 'revoked' : 'valid',
  };
}

function inlineLocalAssetsServer(
  tpl: Record<string, unknown> | undefined
): Record<string, unknown> | undefined {
  if (!tpl || typeof tpl !== 'object') return tpl;
  const clone = JSON.parse(JSON.stringify(tpl)) as Record<string, unknown>;
  const assets = clone.assets as Record<string, unknown> | undefined;
  if (!assets || typeof assets !== 'object') return clone;

  const candidateRoots = [
    path.resolve(process.cwd(), 'public'),
    path.resolve(process.cwd(), 'dist'),
  ];
  const mimeByExt: Record<string, string> = {
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.webp': 'image/webp',
    '.svg': 'image/svg+xml',
  };

  for (const [k, v] of Object.entries(assets)) {
    if (typeof v !== 'string' || !v.startsWith('/assets/')) continue;
    for (const root of candidateRoots) {
      const candidate = path.resolve(root, v.slice(1));
      if (!candidate.startsWith(root + path.sep) || !fs.existsSync(candidate)) continue;
      try {
        const ext = path.extname(candidate).toLowerCase();
        const mime = mimeByExt[ext] || 'application/octet-stream';
        const b64 = fs.readFileSync(candidate).toString('base64');
        assets[k] = `data:${mime};base64,${b64}`;
        break;
      } catch {
        // try next root
      }
    }
  }
  return clone;
}

async function pushTemplateToGoogleSheet(
  vault: VaultData,
  template: Record<string, unknown>
): Promise<{ ok: boolean; error?: string }> {
  const url = (vault.config.googleScriptUrl || process.env.GOOGLE_SCRIPT_URL || '').trim();
  const key = (vault.config.googleAdminKey || process.env.GOOGLE_ADMIN_KEY || '').trim();
  if (!url || !key) return { ok: false, error: 'Google Sheet not configured yet.' };
  const inlined = inlineLocalAssetsServer(template) || template;
  const tplMap: Record<string, unknown> = {};
  if (typeof inlined.id === 'string') tplMap[inlined.id] = inlined;
  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({
      action: 'save_templates',
      key,
      template: inlined,
      templates: tplMap,
    }),
  });
  return resp.json();
}

async function parseAppsScriptJson<T extends { ok?: boolean; error?: string }>(
  resp: Response,
  fallbackError: string
): Promise<T> {
  const raw = await resp.text();
  try {
    return JSON.parse(raw) as T;
  } catch {
    const looksHtml = /^\s*</.test(raw);
    const error = looksHtml
      ? `Google Apps Script returned an HTML error page (HTTP ${resp.status}). Verify the Web App URL ends in /exec, access is set to "Anyone", and the Admin Key matches.`
      : `${fallbackError} (HTTP ${resp.status})`;
    return { ok: false, error } as T;
  }
}

async function pushToGoogleSheet(
  vault: VaultData,
  records: StoredRecord[],
  template: Record<string, unknown> | undefined,
  overwrite = false
): Promise<{
  ok: boolean;
  added?: number;
  updated?: number;
  unchanged?: number;
  skipped?: number;
  total?: number;
  duplicates?: string[];
  duplicateCount?: number;
  error?: string;
}> {
  const url = (vault.config.googleScriptUrl || process.env.GOOGLE_SCRIPT_URL || '').trim();
  const key = (vault.config.googleAdminKey || process.env.GOOGLE_ADMIN_KEY || '').trim();
  if (!url || !key) {
    return { ok: false, error: 'Google Script URL or Admin Key is not configured yet.' };
  }
  const inlinedTpl = inlineLocalAssetsServer(template);
  const tplMap: Record<string, unknown> = {};
  if (inlinedTpl && typeof inlinedTpl.id === 'string') {
    tplMap[inlinedTpl.id] = inlinedTpl;
  }
  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({
      action: 'publish',
      key,
      overwrite,
      site: {
        orgName: vault.config.orgName,
        baseUrl: vault.config.baseUrl,
        allowedPublicFields: vault.config.allowedPublicFields,
        allowDownloads: vault.config.allowDownloads,
        headline: vault.config.headline,
        footer: vault.config.footer,
      },
      template: inlinedTpl || null,
      templates: tplMap,
      records: records.map((r) => ({
        id: r.id,
        status: r.status,
        templateId: r.templateId,
        t: r.templateId,
        issuedAt: r.issuedAt,
        issued: r.issuedAt,
        keyId: vault.signingKey.keyId,
        verifyUrl: r.verifyUrl,
        token: r.token,
        publicFields: r.publicFields,
        row: r.publicFields,
      })),
    }),
  });
  return parseAppsScriptJson(resp, 'Google Sheet publish failed');
}

async function syncStatusToGoogleSheet(
  vault: VaultData,
  updates: { id: string; status: 'valid' | 'revoked' }[]
): Promise<{ ok: boolean; error?: string }> {
  const url = (vault.config.googleScriptUrl || process.env.GOOGLE_SCRIPT_URL || '').trim();
  const key = (vault.config.googleAdminKey || process.env.GOOGLE_ADMIN_KEY || '').trim();
  if (!url || !key) return { ok: false, error: 'Google Sheet not configured.' };
  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ action: 'status', key, updates }),
  });
  return parseAppsScriptJson(resp, 'Google Sheet status sync failed');
}

async function deleteIdsFromGoogleSheet(
  vault: VaultData,
  ids: string[]
): Promise<{ ok: boolean; deleted?: number; error?: string }> {
  const url = (vault.config.googleScriptUrl || process.env.GOOGLE_SCRIPT_URL || '').trim();
  const key = (vault.config.googleAdminKey || process.env.GOOGLE_ADMIN_KEY || '').trim();
  if (!url || !key) return { ok: false, error: 'Google Sheet not configured.' };
  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ action: 'delete_ids', key, ids }),
  });
  return parseAppsScriptJson(resp, 'Google Sheet delete failed');
}

function buildAppsScriptForVault(vault: VaultData): string {
  return `/**
 * Megathil CertSign v5.2 — Auto-Template Sync, Zero-Loss Google Sheet Sync & Verifier
 * 100% backward-compatible with BOTH your legacy 6-column Certificates sheet
 * (Slug, Certificate ID, Status, Template, Issued, Data) AND the Studio portal.
 * Paste into Extensions -> Apps Script in your EXISTING Google Sheet and Deploy as Web App (New version).
 */
var ADMIN_KEY = 'REPLACE-WITH-LONG-RANDOM-ADMIN-SECRET';
var TRUSTED_PUBLIC_KEY = '${vault.signingKey.publicKeyB64}';

var CERT_HEAD = [
  'Slug', 'Certificate ID', 'Student Name', 'Department', 'Year',
  'Program', 'Status', 'Template', 'Issued At', 'Verify URL', 'Public JSON', 'Signature Token', 'Updated At'
];
var PROTECTED_TABS = { Config: 1, Templates: 1, AuditLog: 1 };
var SAFE_PUBLIC_COLS = {
  'Student Name': 1, 'Department': 1, 'Year': 1, 'Program': 1,
  'Issued Date': 1, 'Course': 1, 'College': 1
};

function ss_() { return SpreadsheetApp.getActiveSpreadsheet(); }
function cache_() { return CacheService.getScriptCache(); }
function sheet_(name, head) {
  var s = ss_().getSheetByName(name);
  if (!s) {
    s = ss_().insertSheet(name);
    s.getRange(1, 1, 1, head.length).setValues([head]);
    s.getRange(1, 1, 1, head.length).setFontWeight('bold');
    s.getRange(1, 1, 5000, head.length).setNumberFormat('@');
    if (s.setFrozenRows) s.setFrozenRows(1);
  }
  return s;
}
function out_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
function slug_(id) {
  return String(id == null ? '' : id).trim().toUpperCase().replace(/[^A-Z0-9._-]+/g, '_');
}
function clearCaches_() { cache_().removeAll(['cfg_v5', 'rev_v5']); }
function onEdit() { clearCaches_(); }

function findHeaderCol_(head, candidates) {
  for (var i = 0; i < candidates.length; i++) {
    var cand = candidates[i].toLowerCase();
    for (var c = 0; c < head.length; c++) {
      if (String(head[c] || '').trim().toLowerCase() === cand) return c;
    }
  }
  return -1;
}

function findCertInSheet_(s, slug) {
  var last = s.getLastRow(), cols = s.getLastColumn();
  if (last < 2 || cols < 1) return null;
  var vals = s.getRange(1, 1, last, cols).getDisplayValues();
  var head = vals[0].map(function (h) { return String(h || '').trim(); });
  var slugIdx = findHeaderCol_(head, ['Slug']);
  var idIdx = findHeaderCol_(head, ['Certificate ID', 'Cert ID', 'Certificate No', 'ID']);
  for (var r = 1; r < vals.length; r++) {
    var row = vals[r];
    var candSlug = slugIdx >= 0 ? slug_(row[slugIdx]) : '';
    var candId = idIdx >= 0 ? slug_(row[idIdx]) : '';
    if ((candSlug && candSlug === slug) || (candId && candId === slug)) {
      var obj = {};
      head.forEach(function (h, ci) { if (h) obj[h] = String(row[ci] == null ? '' : row[ci]); });
      return { head: head, row: obj, rowNumber: r + 1 };
    }
  }
  return null;
}

function doGet(e) {
  try {
    var p = (e && e.parameter) || {};
    var a = p.action || 'verify';
    if (a === 'revocations') {
      var cr = cache_().get('rev_v5');
      if (cr) return ContentService.createTextOutput(cr).setMimeType(ContentService.MimeType.JSON);
      var revoked = [];
      var s = ss_().getSheetByName('Certificates');
      if (s && s.getLastRow() >= 2 && s.getLastColumn() >= 1) {
        var vals = s.getRange(1, 1, s.getLastRow(), s.getLastColumn()).getDisplayValues();
        var head = vals[0];
        var sIdx = findHeaderCol_(head, ['Slug', 'Certificate ID']);
        var stIdx = findHeaderCol_(head, ['Status']);
        if (sIdx < 0) sIdx = 0;
        if (stIdx >= 0) {
          for (var r = 1; r < vals.length; r++) {
            if (String(vals[r][stIdx] || '').trim().toLowerCase() === 'revoked') {
              revoked.push(slug_(vals[r][sIdx]));
            }
          }
        }
      }
      var revJson = JSON.stringify({ revoked: revoked, updatedAt: new Date().toISOString() });
      cache_().put('rev_v5', revJson, 180);
      return ContentService.createTextOutput(revJson).setMimeType(ContentService.MimeType.JSON);
    }
    if (a === 'verify') {
      var slug = slug_(p.id);
      if (!slug) return out_({ found: false });
      var certSheet = ss_().getSheetByName('Certificates');
      if (!certSheet) return out_({ found: false });
      var hit = findCertInSheet_(certSheet, slug);
      if (!hit) return out_({ found: false });
      var o = hit.row, pub = {};
      var jsonStr = o['Public JSON'] || o['Data'] || '';
      if (jsonStr) {
        try { pub = JSON.parse(jsonStr); } catch (err) {}
      }
      Object.keys(SAFE_PUBLIC_COLS).forEach(function (k) {
        if (o[k] && !pub[k]) pub[k] = o[k];
      });
      var rawStatus = String(o['Status'] || '').trim().toLowerCase();
      return out_({
        found: true,
        id: o['Certificate ID'] || p.id,
        status: rawStatus || 'invalid',
        t: o['Template'] || 'megathil',
        issued: o['Issued At'] || o['Issued Date'] || o['Issued'] || '',
        verifyUrl: o['Verify URL'] || '',
        token: o['Signature Token'] || '',
        row: pub
      });
    }
    if (a === 'template') {
      var ts = ss_().getSheetByName('Templates');
      if (!ts || ts.getLastRow() < 2) return out_({ found: false });
      var parts = [];
      ts.getRange(2, 1, ts.getLastRow() - 1, Math.min(3, ts.getLastColumn())).getValues().forEach(function (r) {
        if (String(r[0]) === String(p.t)) parts.push([Number(r[1]), String(r[2])]);
      });
      if (!parts.length) return out_({ found: false });
      parts.sort(function (x, y) { return x[0] - y[0]; });
      return out_({ found: true, tpl: JSON.parse(parts.map(function (x) { return x[1]; }).join('')) });
    }
    if (a === 'config') {
      var cc = cache_().get('cfg_v5');
      if (cc) return ContentService.createTextOutput(cc).setMimeType(ContentService.MimeType.JSON);
      var cs = sheet_('Config', ['Key', 'Value']), cLast = cs.getLastRow(), site = {};
      if (cLast >= 2) cs.getRange(2, 1, cLast - 1, 2).getValues().forEach(function (r) { if (String(r[0]) === 'site') { try { site = JSON.parse(r[1]); } catch (err) {} } });
      var cfgPayload = JSON.stringify({ site: site, publicKey: TRUSTED_PUBLIC_KEY });
      cache_().put('cfg_v5', cfgPayload, 21600);
      return ContentService.createTextOutput(cfgPayload).setMimeType(ContentService.MimeType.JSON);
    }
    return out_({ error: 'unknown action' });
  } catch (err) {
    return out_({ error: String(err) });
  }
}

function doPost(e) {
  var lock = LockService.getScriptLock(), locked = false;
  try {
    var b = JSON.parse(e.postData.contents);
    if (!ADMIN_KEY || ADMIN_KEY === 'REPLACE-WITH-LONG-RANDOM-ADMIN-SECRET') return out_({ ok: false, error: 'Set ADMIN_KEY in Code.gs first.' });
    if (b.key !== ADMIN_KEY) return out_({ ok: false, error: 'Invalid admin key' });
    lock.waitLock(30000); locked = true;
    if (b.action === 'ping') {
      var sheets = ss_().getSheets();
      var certS = ss_().getSheetByName('Certificates') || sheets[0];
      return out_({ ok: true, count: Math.max(0, certS.getLastRow() - 1), tabs: sheets.map(function (s) { return s.getName(); }) });
    }
    if (b.action === 'list_tabs') return out_(listTabs_());
    if (b.action === 'read_sheet') return out_(readSheet_(b.tab));
    if (b.action === 'sync_edit') return out_(syncEdit_(b));
    if (b.action === 'save_templates') { saveTemplates_(b); clearCaches_(); return out_({ ok: true }); }
    if (b.action === 'publish') return out_(publish_(b));
    if (b.action === 'status') return out_(status_(b));
    if (b.action === 'delete_ids') return out_(deleteIds_(b));
    return out_({ ok: false, error: 'unknown action' });
  } catch (err) {
    return out_({ ok: false, error: String(err) });
  } finally {
    if (locked) { try { lock.releaseLock(); } catch (x) {} }
  }
}

function listTabs_() {
  var tabs = ss_().getSheets()
    .filter(function (s) { return !PROTECTED_TABS[s.getName()]; })
    .map(function (s) { return { name: s.getName(), rows: Math.max(0, s.getLastRow() - 1) }; });
  return { ok: true, tabs: tabs };
}

function readSheet_(tabName) {
  var name = String(tabName || 'Certificates');
  if (PROTECTED_TABS[name]) return { ok: false, error: 'Protected system tab cannot be read in editor: ' + name };
  var s = tabName ? ss_().getSheetByName(tabName) : (ss_().getSheetByName('Certificates') || ss_().getSheets()[0]);
  if (!s) return { ok: false, error: 'Sheet tab not found: ' + tabName };
  if (PROTECTED_TABS[s.getName()]) return { ok: false, error: 'Protected system tab: ' + s.getName() };
  var last = s.getLastRow(), cols = s.getLastColumn();
  if (last < 1 || cols < 1) return { ok: true, tab: s.getName(), headers: [], rows: [], tabs: listTabs_().tabs };
  var vals = s.getRange(1, 1, last, cols).getDisplayValues();
  var headers = vals[0].map(function (h, i) { return String(h || '').trim() || ('Column ' + (i + 1)); });
  var rows = [];
  for (var r = 1; r < vals.length; r++) {
    var empty = vals[r].every(function (c) { return String(c || '').trim() === ''; });
    if (empty) continue;
    var obj = { _rowNumber: r + 1 };
    headers.forEach(function (h, ci) { obj[h] = String(vals[r][ci] == null ? '' : vals[r][ci]); });
    rows.push(obj);
  }
  return { ok: true, tab: s.getName(), headers: headers, rows: rows, tabs: listTabs_().tabs };
}

function syncEdit_(b) {
  var s = b.tab ? ss_().getSheetByName(b.tab) : (ss_().getSheetByName('Certificates') || ss_().getSheets()[0]);
  if (!s) return { ok: false, error: 'Tab not found: ' + b.tab };
  if (PROTECTED_TABS[s.getName()]) return { ok: false, error: 'Protected system tab cannot be edited: ' + s.getName() };
  var lastRow = s.getLastRow(), lastCol = Math.max(s.getLastColumn(), 1);
  var currVals = lastRow >= 1 ? s.getRange(1, 1, lastRow, lastCol).getDisplayValues() : [[]];
  var head = currVals.length ? currVals[0].map(function (h) { return String(h || '').trim(); }) : [];
  var desiredHeaders = (b.headers || []).filter(function (h) { return String(h || '').trim() !== ''; });
  desiredHeaders.forEach(function (h) {
    if (head.indexOf(h) === -1) {
      head.push(h);
      s.getRange(1, head.length).setValue(h).setFontWeight('bold');
    }
  });
  var updated = 0, added = 0, deleted = 0;
  var appends = [];
  (b.upserts || []).forEach(function (item) {
    var line = head.map(function (h) { return item[h] == null ? '' : String(item[h]); });
    var rn = Number(item._rowNumber || 0);
    if (rn >= 2 && rn <= lastRow) {
      var prevRow = currVals[rn - 1] || [];
      var rowChanged = false;
      for (var ci = 0; ci < head.length; ci++) {
        var prevVal = prevRow[ci] == null ? '' : String(prevRow[ci]);
        if (line[ci] !== prevVal) {
          s.getRange(rn, ci + 1).setValue(line[ci]);
          rowChanged = true;
        }
      }
      if (rowChanged) updated++;
    } else {
      appends.push(line);
    }
  });
  if (appends.length) {
    s.getRange(s.getLastRow() + 1, 1, appends.length, head.length).setValues(appends);
    added = appends.length;
  }
  var delNums = (b.deletes || []).slice().sort(function (a, b2) { return Number(b2) - Number(a); });
  delNums.forEach(function (rn) {
    var n = Number(rn);
    if (n >= 2 && n <= s.getLastRow()) { s.deleteRow(n); deleted++; }
  });
  clearCaches_();
  var log = sheet_('AuditLog', ['Timestamp', 'Action', 'Summary']);
  log.appendRow([new Date().toISOString(), 'SHEET_EDIT', 'Tab ' + s.getName() + ': +' + added + ' / ~' + updated + ' / -' + deleted]);
  return { ok: true, tab: s.getName(), added: added, updated: updated, deleted: deleted };
}

function saveTemplates_(b) {
  var tpls = {};
  if (b.templates && typeof b.templates === 'object') {
    Object.keys(b.templates).forEach(function (k) { tpls[k] = b.templates[k]; });
  }
  if (b.template && b.template.id) {
    tpls[String(b.template.id)] = b.template;
  }
  var keys = Object.keys(tpls);
  if (!keys.length) return;
  var ts = sheet_('Templates', ['Key', 'Part', 'Data']);
  var tLast = ts.getLastRow();
  var partsByKey = {}, rowsByKey = {};
  if (tLast >= 2) {
    var existingRows = ts.getRange(2, 1, tLast - 1, Math.min(3, ts.getLastColumn())).getValues();
    existingRows.forEach(function (r, idx) {
      var rk = String(r[0] || '');
      if (!rk) return;
      if (!partsByKey[rk]) { partsByKey[rk] = []; rowsByKey[rk] = []; }
      partsByKey[rk].push([Number(r[1] || 0), String(r[2] || '')]);
      rowsByKey[rk].push(idx + 2);
    });
  }
  var existingJoined = {};
  Object.keys(partsByKey).forEach(function (rk) {
    partsByKey[rk].sort(function (x, y) { return x[0] - y[0]; });
    existingJoined[rk] = partsByKey[rk].map(function (x) { return x[1]; }).join('');
  });

  var rowsToDelete = [];
  var trows = [];
  keys.forEach(function (key) {
    var str = JSON.stringify(tpls[key]);
    if (existingJoined[key] === str) return;
    if (rowsByKey[key] && rowsByKey[key].length) {
      rowsByKey[key].forEach(function (rn) { rowsToDelete.push(rn); });
    }
    for (var i = 0, n = 0; i < str.length; i += 45000, n++) trows.push([key, n, str.substr(i, 45000)]);
  });
  rowsToDelete.sort(function (x, y) { return y - x; }).forEach(function (rn) {
    ts.deleteRow(rn);
  });
  if (trows.length) ts.getRange(ts.getLastRow() + 1, 1, trows.length, 3).setValues(trows);
}

function canonicalJson_(obj) {
  if (!obj || typeof obj !== 'object') return JSON.stringify(obj || {});
  var keys = Object.keys(obj).sort();
  var sorted = {};
  keys.forEach(function (k) {
    if (obj[k] != null && String(obj[k]).trim() !== '') sorted[k] = String(obj[k]).trim();
  });
  return JSON.stringify(sorted);
}

function publish_(b) {
  var s = sheet_('Certificates', CERT_HEAD);
  var last = s.getLastRow(), cols = Math.max(s.getLastColumn(), 1);
  var head = s.getRange(1, 1, 1, cols).getDisplayValues()[0].map(function (h) { return String(h || '').trim(); });
  ['Verify URL', 'Signature Token', 'Updated At'].forEach(function (col) {
    if (head.indexOf(col) === -1) {
      head.push(col);
      s.getRange(1, head.length).setValue(col).setFontWeight('bold');
    }
  });
  var slugIdx = findHeaderCol_(head, ['Slug']);
  var idIdx = findHeaderCol_(head, ['Certificate ID', 'Cert ID']);
  var jsonIdx = findHeaderCol_(head, ['Public JSON', 'Data']);
  var stIdx = findHeaderCol_(head, ['Status']);
  var tplIdx = findHeaderCol_(head, ['Template']);
  var issIdx = findHeaderCol_(head, ['Issued', 'Issued At', 'Issued Date']);
  var urlIdx = findHeaderCol_(head, ['Verify URL']);
  var tokIdx = findHeaderCol_(head, ['Signature Token']);
  var existing = {};
  if (last >= 2) {
    var vals = s.getRange(2, 1, last - 1, head.length).getDisplayValues();
    vals.forEach(function (r, i) {
      var k = slugIdx >= 0 ? slug_(r[slugIdx]) : (idIdx >= 0 ? slug_(r[idIdx]) : '');
      if (!k && idIdx >= 0) k = slug_(r[idIdx]);
      if (k) {
        var rawJson = jsonIdx >= 0 ? String(r[jsonIdx] || '') : '';
        var canonData = rawJson;
        if (rawJson) {
          try { canonData = canonicalJson_(JSON.parse(rawJson)); } catch (eJson) { canonData = rawJson; }
        }
        existing[k] = {
          row: i + 2,
          cells: r,
          data: rawJson,
          canonData: canonData,
          status: stIdx >= 0 ? String(r[stIdx] || '').trim().toLowerCase() : '',
          tpl: tplIdx >= 0 ? String(r[tplIdx] || '').trim() : '',
          iss: issIdx >= 0 ? String(r[issIdx] || '').trim() : '',
          url: urlIdx >= 0 ? String(r[urlIdx] || '').trim() : '',
          tok: tokIdx >= 0 ? String(r[tokIdx] || '').trim() : ''
        };
      }
    });
  }
  var recs = b.records || [], dups = [], seen = {};
  recs.forEach(function (r) {
    var k = slug_(r.id), ex = existing[k];
    var pf = r.publicFields || r.row || {};
    var canonPf = canonicalJson_(pf);
    if (ex && ex.canonData && ex.canonData !== canonPf) dups.push(r.id);
  });
  if (dups.length && !b.overwrite) {
    return { ok: false, duplicates: dups.slice(0, 50), duplicateCount: dups.length };
  }

  var now = new Date().toISOString(), add = [], added = 0, updated = 0, same = 0, skipped = 0;
  recs.forEach(function (r) {
    var k = slug_(r.id);
    if (!k || seen[k]) { skipped++; return; }
    seen[k] = 1;
    var pf = r.publicFields || r.row || {};
    var canonPf = canonicalJson_(pf);
    var pubStr = JSON.stringify(pf);
    var tplId = String(r.templateId || r.t || '').trim();
    var issAt = String(r.issuedAt || r.issued || '').trim();
    var verifyUrl = String(r.verifyUrl || '').trim();
    var tokVal = String(r.token || '').trim();
    var ex = existing[k];
    var finalStatus = (ex && ex.status === 'revoked') ? 'revoked' : (String(r.status || '').toLowerCase() === 'revoked' ? 'revoked' : 'valid');
    if (
      ex &&
      !b.overwrite &&
      ex.canonData === canonPf &&
      (!tplId || ex.tpl === tplId) &&
      (!issAt || ex.iss === issAt) &&
      (!verifyUrl || ex.url === verifyUrl) &&
      (!tokVal || ex.tok === tokVal) &&
      ex.status === finalStatus
    ) {
      same++;
      return;
    }
    var line = head.map(function (h, ci) {
      var prev = ex ? ex.cells[ci] : '';
      if (h === 'Slug') return k;
      if (h === 'Certificate ID') return String(r.id);
      if (h === 'Status') return finalStatus;
      if (h === 'Template') return tplId || prev || '';
      if (h === 'Issued' || h === 'Issued At' || h === 'Issued Date') return issAt || prev || '';
      if (h === 'Data' || h === 'Public JSON') return pubStr;
      if (h === 'Verify URL') return verifyUrl || prev || '';
      if (h === 'Signature Token') return tokVal || prev || '';
      if (h === 'Updated At') return now;
      if (pf[h] != null) return String(pf[h]);
      return prev != null ? String(prev) : '';
    });
    if (ex) { s.getRange(ex.row, 1, 1, head.length).setValues([line]); updated++; }
    else { add.push(line); added++; }
  });
  if (add.length) s.getRange(s.getLastRow() + 1, 1, add.length, head.length).setValues(add);
  saveTemplates_(b);
  if (b.site) {
    var cs = sheet_('Config', ['Key', 'Value']), cLast = cs.getLastRow(), foundRow = -1;
    if (cLast >= 2) cs.getRange(2, 1, cLast - 1, 1).getValues().forEach(function (r, i) { if (String(r[0]) === 'site') foundRow = i + 2; });
    if (foundRow > 0) cs.getRange(foundRow, 2).setValue(JSON.stringify(b.site)); else cs.appendRow(['site', JSON.stringify(b.site)]);
  }
  clearCaches_();
  var log = sheet_('AuditLog', ['Timestamp', 'Action', 'Summary']);
  log.appendRow([now, 'PUBLISH', 'Added ' + added + ', Updated ' + updated + ', Unchanged ' + same]);
  return { ok: true, added: added, updated: updated, unchanged: same, skipped: skipped, total: Math.max(0, s.getLastRow() - 1) };
}

function deleteIds_(b) {
  var s = ss_().getSheetByName('Certificates');
  if (!s) return { ok: true, deleted: 0 };
  var last = s.getLastRow(), cols = s.getLastColumn();
  if (last < 2 || cols < 1) return { ok: true, deleted: 0 };
  var targetMap = {};
  (b.ids || []).forEach(function (id) {
    var k = slug_(id);
    if (k) targetMap[k] = 1;
  });
  var head = s.getRange(1, 1, 1, cols).getDisplayValues()[0].map(function (h) { return String(h || '').trim(); });
  var slugIdx = findHeaderCol_(head, ['Slug']);
  var idIdx = findHeaderCol_(head, ['Certificate ID', 'Cert ID']);
  var vals = s.getRange(2, 1, last - 1, cols).getDisplayValues();
  var rowsToDelete = [];
  for (var i = 0; i < vals.length; i++) {
    var sk = slugIdx >= 0 ? slug_(vals[i][slugIdx]) : '';
    var ik = idIdx >= 0 ? slug_(vals[i][idIdx]) : '';
    if ((sk && targetMap[sk]) || (ik && targetMap[ik])) {
      rowsToDelete.push(i + 2);
    }
  }
  rowsToDelete.sort(function (a, b2) { return b2 - a; }).forEach(function (rn) {
    s.deleteRow(rn);
  });
  clearCaches_();
  var log = sheet_('AuditLog', ['Timestamp', 'Action', 'Summary']);
  log.appendRow([new Date().toISOString(), 'DELETE_BATCH', 'Deleted ' + rowsToDelete.length + ' row(s)']);
  return { ok: true, deleted: rowsToDelete.length };
}

function status_(b) {
  var s = ss_().getSheetByName('Certificates');
  if (!s) return { ok: true, changed: 0, missing: (b.updates || []).map(function (u) { return u.id; }) };
  var last = s.getLastRow(), cols = s.getLastColumn(), changed = 0, missing = [];
  if (last >= 2 && cols >= 1) {
    var head = s.getRange(1, 1, 1, cols).getDisplayValues()[0].map(function (h) { return String(h || '').trim(); });
    var slugIdx = findHeaderCol_(head, ['Slug', 'Certificate ID']);
    var stIdx = findHeaderCol_(head, ['Status']);
    var updIdx = findHeaderCol_(head, ['Updated At']);
    if (slugIdx < 0) slugIdx = 0;
    if (stIdx >= 0) {
      var vals = s.getRange(2, 1, last - 1, cols).getDisplayValues();
      (b.updates || []).forEach(function (u) {
        var target = slug_(u.id), found = false;
        for (var i = 0; i < vals.length; i++) {
          if (slug_(vals[i][slugIdx]) === target) {
            s.getRange(i + 2, stIdx + 1).setValue(u.status === 'revoked' ? 'revoked' : 'valid');
            if (updIdx >= 0) s.getRange(i + 2, updIdx + 1).setValue(new Date().toISOString());
            changed++;
            found = true;
            break;
          }
        }
        if (!found) missing.push(u.id);
      });
    }
  }
  clearCaches_();
  return { ok: true, changed: changed, missing: missing };
}
`;
}

const wrap =
  (
    fn: (
      req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => Promise<void> | void
  ): express.RequestHandler =>
  (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch((err) => {
      if (!res.headersSent) {
        res
          .status(500)
          .json({ error: err instanceof Error ? err.message : 'Internal server error.' });
      } else {
        next(err);
      }
    });
  };

export function createStudioApp() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  const apiRouter = express.Router();

  const getAuthUser = async (req: express.Request): Promise<{ user: StoredUser; vault: VaultData } | null> => {
    const auth = req.headers.authorization || '';
    const m = auth.match(/^Bearer\s+(.+)$/i);
    if (!m) return null;
    const vault = await loadVault();
    const sess = verifySession(m[1], getSessionSecret(vault));
    if (!sess) return null;
    const u = vault.users.find((x) => x.id === sess.uid);
    if (!u || u.status !== 'active') return null;
    return { user: u, vault };
  };

  const requireAuth = wrap(async (req, res, next) => {
    const resolved = await getAuthUser(req);
    if (!resolved) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    (req as express.Request & { authUser: StoredUser; authVault: VaultData }).authUser = resolved.user;
    (req as express.Request & { authUser: StoredUser; authVault: VaultData }).authVault = resolved.vault;
    next();
  });

  const requireAdmin = wrap(async (req, res, next) => {
    const resolved = await getAuthUser(req);
    if (!resolved) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (resolved.user.role !== 'admin') {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    (req as express.Request & { authUser: StoredUser; authVault: VaultData }).authUser = resolved.user;
    (req as express.Request & { authUser: StoredUser; authVault: VaultData }).authVault = resolved.vault;
    next();
  });

  apiRouter.get('/health', (_req, res) => {
    res.json({ ok: true, storage: isNetlifyBlobsAvailable() ? 'netlify-blobs' : 'local-disk' });
  });

  apiRouter.get(
    '/auth/status',
    wrap(async (_req, res) => {
      const envAdminConfigured = !!(process.env.ADMIN_PASSCODE || '').trim();
      let hasAdmin = false;
      let storageError: string | undefined;
      try {
        const vault = await loadVault();
        hasAdmin = vault.users.some((u) => u.role === 'admin' && u.status === 'active');
      } catch (err) {
        storageError = err instanceof Error ? err.message : 'Storage unavailable.';
        if (!envAdminConfigured) {
          res.status(503).json({
            hasAdmin: false,
            envAdminConfigured: false,
            error: storageError,
          });
          return;
        }
      }
      res.json({
        hasAdmin,
        envAdminConfigured,
        storage: isNetlifyBlobsAvailable() ? 'netlify-blobs' : 'local-disk',
      });
    })
  );

  apiRouter.post(
    '/auth/claim-admin',
    wrap(async (req, res) => {
      const vault = await loadVault();
      const hasAdmin = vault.users.some((u) => u.role === 'admin' && u.status === 'active');
      const envPass = (process.env.ADMIN_PASSCODE || '').trim();
      if (hasAdmin || envPass) {
        res.status(403).json({ error: 'Admin account is already configured.' });
        return;
      }
      const name = String(req.body?.name || '').trim() || 'Administrator';
      const rawEmail = String(req.body?.email || req.body?.identifier || '').trim().toLowerCase();
      const email = rawEmail || 'admin@studio';
      const pin = String(req.body?.pin || '').trim();
      if (pin.length < 4) {
        res.status(400).json({ error: 'Passcode must be at least 4 characters.' });
        return;
      }
      const { salt, hash } = hashPin(pin);
      const admin: StoredUser = {
        id: `usr-${crypto.randomUUID()}`,
        name,
        email,
        role: 'admin',
        status: 'active',
        pinSalt: salt,
        pinHash: hash,
        createdAt: new Date().toISOString(),
      };
      vault.users.push(admin);
      await saveVault(vault);
      const token = signSession(admin, getSessionSecret(vault));
      res.json({ token, user: sanitizeUser(admin) });
    })
  );

  apiRouter.post(
    '/auth/manager-signup',
    wrap(async (req, res) => {
      const name = String(req.body?.name || '').trim();
      const email = String(req.body?.identifier || req.body?.email || '').trim().toLowerCase();
      const pin = String(req.body?.pin || '').trim();
      if (!name || !email) {
        res.status(400).json({ error: 'Display name and username or email are required.' });
        return;
      }
      if (!/^[0-9A-Za-z]{4,16}$/.test(pin)) {
        res.status(400).json({ error: 'PIN must be 4-16 letters or numbers.' });
        return;
      }
      const vault = await loadVault();
      if (vault.users.some((u) => u.email === email)) {
        res.status(409).json({ error: 'A manager with this username or email already exists.' });
        return;
      }
      const { salt, hash } = hashPin(pin);
      const mgr: StoredUser = {
        id: `usr-${crypto.randomUUID()}`,
        name,
        email,
        role: 'manager',
        status: 'pending',
        pinSalt: salt,
        pinHash: hash,
        createdAt: new Date().toISOString(),
      };
      vault.users.push(mgr);
      await saveVault(vault);
      res.json({
        ok: true,
        message: 'Request submitted. Ask your Admin to approve it in Admin -> Team Access.',
      });
    })
  );

  apiRouter.post(
    '/auth/login',
    wrap(async (req, res) => {
      const identifier = String(req.body?.identifier || req.body?.email || '').trim().toLowerCase();
      const roleHint = req.body?.role === 'admin' || req.body?.role === 'manager' ? req.body.role : undefined;
      const pin = String(req.body?.pin || '').trim();
      if (!pin) {
        res.status(400).json({ error: 'Passcode / PIN is required.' });
        return;
      }

      const vault = await loadVault();
      const envPass = (process.env.ADMIN_PASSCODE || '').trim();
      const secret = getSessionSecret(vault);

      // Passcode-only Admin sign-in (or env ADMIN_PASSCODE login)
      if (!identifier || roleHint === 'admin') {
        if (envPass && pin === envPass) {
          let adminUser = vault.users.find((u) => u.role === 'admin' && u.status === 'active');
          if (!adminUser) {
            const { salt, hash } = hashPin(pin);
            adminUser = {
              id: 'usr-env-admin',
              name: 'Administrator',
              email: identifier || 'admin@studio',
              role: 'admin',
              status: 'active',
              pinSalt: salt,
              pinHash: hash,
              createdAt: new Date().toISOString(),
            };
            vault.users.push(adminUser);
            await saveVault(vault);
          }
          res.json({ token: signSession(adminUser, secret), user: sanitizeUser(adminUser) });
          return;
        }

        const matchedAdmin = vault.users.find(
          (u) =>
            u.role === 'admin' &&
            u.status === 'active' &&
            (!identifier || u.email === identifier) &&
            verifyPin(pin, u.pinSalt, u.pinHash)
        );
        if (matchedAdmin) {
          res.json({ token: signSession(matchedAdmin, secret), user: sanitizeUser(matchedAdmin) });
          return;
        }
        res.status(401).json({ error: 'Incorrect passcode.' });
        return;
      }

      // Username or email + PIN sign-in (supports both managers and admins)
      const user = vault.users.find(
        (u) => u.email === identifier || u.name.trim().toLowerCase() === identifier
      );

      if (!user || !verifyPin(pin, user.pinSalt, user.pinHash)) {
        res.status(401).json({ error: 'Incorrect username/email or PIN.' });
        return;
      }
      if (user.status === 'pending') {
        res.status(403).json({ error: 'Your account is awaiting Admin approval.' });
        return;
      }
      if (user.status === 'disabled') {
        res.status(403).json({ error: 'This account has been disabled by the Admin.' });
        return;
      }
      res.json({ token: signSession(user, secret), user: sanitizeUser(user) });
    })
  );

  apiRouter.get('/auth/me', requireAuth, (req, res) => {
    const u = (req as express.Request & { authUser: StoredUser }).authUser;
    res.json({ user: sanitizeUser(u) });
  });

  apiRouter.get('/site/public-settings', requireAuth, (req, res) => {
    const vault = (req as express.Request & { authVault: VaultData }).authVault;
    res.json({
      orgName: vault.config.orgName,
      baseUrl: vault.config.baseUrl,
      headline: vault.config.headline,
      footer: vault.config.footer,
      allowedPublicFields: vault.config.allowedPublicFields,
      allowDownloads: vault.config.allowDownloads,
    });
  });

  apiRouter.get('/templates', requireAuth, (req, res) => {
    const vault = (req as express.Request & { authVault: VaultData }).authVault;
    res.json({ templates: vault.templates });
  });

  apiRouter.post(
    '/templates',
    requireAuth,
    wrap(async (req, res) => {
      const tpl = req.body?.template as Record<string, unknown>;
      if (!tpl || typeof tpl.id !== 'string' || !Array.isArray(tpl.els)) {
        res.status(400).json({ error: 'Invalid template object.' });
        return;
      }
      const vault = await loadVault();
      const idx = vault.templates.findIndex((t) => t.id === tpl.id);
      if (idx >= 0) vault.templates[idx] = tpl;
      else vault.templates.push(tpl);
      await saveVault(vault);

      let sheetSynced = false;
      try {
        const sres = await pushTemplateToGoogleSheet(vault, tpl);
        sheetSynced = !!sres.ok;
      } catch {
        // Optional live template push
      }
      res.json({ ok: true, sheetSynced });
    })
  );

  apiRouter.delete(
    '/templates/:id',
    requireAuth,
    wrap(async (req, res) => {
      const id = String(req.params.id || '').trim();
      if (!id) {
        res.status(400).json({ error: 'Template ID required.' });
        return;
      }
      const vault = await loadVault();
      const before = vault.templates.length;
      vault.templates = vault.templates.filter((t) => t.id !== id);
      if (vault.templates.length !== before) {
        await saveVault(vault);
      }
      res.json({ ok: true });
    })
  );

  apiRouter.get('/batches', requireAuth, (req, res) => {
    const u = (req as express.Request & { authUser: StoredUser }).authUser;
    const vault = (req as express.Request & { authVault: VaultData }).authVault;
    const list =
      u.role === 'admin'
        ? vault.batches
        : vault.batches.filter((b) => b.createdById === u.id);
    res.json({ batches: list });
  });

  apiRouter.delete(
    '/batches/:id',
    requireAuth,
    wrap(async (req, res) => {
      const u = (req as express.Request & { authUser: StoredUser }).authUser;
      const id = String(req.params.id || '').trim();
      if (!id) {
        res.status(400).json({ error: 'Batch ID required.' });
        return;
      }
      const vault = await loadVault();
      const target = vault.batches.find((b) => b.id === id);
      if (!target) {
        res.status(404).json({ error: 'Batch not found.' });
        return;
      }
      if (u.role !== 'admin' && target.createdById !== u.id) {
        res.status(403).json({ error: 'You can only remove your own batches.' });
        return;
      }
      const deleteFromSheet = req.query?.deleteFromSheet === 'true';
      let sheetDeleted = 0;
      if (deleteFromSheet) {
        if (u.role !== 'admin') {
          res.status(403).json({ error: 'Only Admins can delete records from Google Sheet.' });
          return;
        }
        await saveSnapshot(vault, 'pre-publish');
        const ids = target.records.map((r) => r.id).filter(Boolean);
        if (ids.length) {
          const delRes = await deleteIdsFromGoogleSheet(vault, ids);
          if (!delRes.ok) {
            const msg = String(delRes.error || 'Failed to delete rows from Google Sheet.');
            res.status(502).json({
              error: msg.includes('unknown action')
                ? 'Your deployed Google Apps Script does not support batch deletion yet. Copy & re-deploy the latest Apps Script from Admin → Google Sheet & Netlify, or use "Queue Only".'
                : msg,
            });
            return;
          }
          sheetDeleted = delRes.deleted ?? 0;
        }
      }
      vault.batches = vault.batches.filter((b) => b.id !== id);
      await saveVault(vault);
      res.json({ ok: true, sheetDeleted });
    })
  );

  apiRouter.post(
    '/batches/sign',
    requireAuth,
    wrap(async (req, res) => {
      const u = (req as express.Request & { authUser: StoredUser }).authUser;
      const rows = Array.isArray(req.body?.rows) ? (req.body.rows as Record<string, string>[]) : [];
      const reqTemplate = req.body?.template as Record<string, unknown> | undefined;
      const templateId = String(reqTemplate?.id || req.body?.templateId || 'megathil');
      const templateName = String(reqTemplate?.name || req.body?.templateName || 'Megathil Certificate');
      const title = String(req.body?.title || `Batch ${new Date().toISOString().slice(0, 10)}`);
      const idPrefix = String(req.body?.idPrefix || 'MGT-2026');
      const suffixLen = Number(req.body?.suffixLen ?? 6);
      const issuedAt = String(req.body?.issuedAt || new Date().toISOString().slice(0, 10));
      const qrMode = req.body?.qrMode === 'embedded' ? 'embedded' : 'short';
      // Enforce RBAC: Certificate Managers can NEVER auto-push directly to the live Google Sheet.
      // Their batches always wait in the Admin review queue until Admin approves and pushes.
      const autoSync = u.role === 'admin' && req.body?.autoSync !== false;

      if (!rows.length || rows.length > 2000) {
        res.status(400).json({ error: 'Provide between 1 and 2000 student rows.' });
        return;
      }

      const vault = await loadVault();

      if (reqTemplate && typeof reqTemplate.id === 'string' && Array.isArray(reqTemplate.els)) {
        const tIdx = vault.templates.findIndex((t) => t.id === reqTemplate.id);
        if (tIdx >= 0) vault.templates[tIdx] = reqTemplate;
        else vault.templates.push(reqTemplate);
      }

      const usedIds = new Set<string>();
      const records: StoredRecord[] = rows.map((r, idx) => {
        let cid = String(r['Certificate ID'] || '').trim();
        if (!cid || usedIds.has(cid)) {
          cid = generateCertId(idPrefix, idx, suffixLen);
        }
        usedIds.add(cid);
        return signRecordServer(vault, {
          row: r,
          templateId,
          issuedAt: String(r['Issued Date'] || issuedAt),
          id: cid,
          qrMode,
        });
      });

      const batch: StoredBatch = {
        id: `batch-${Date.now()}`,
        title,
        templateId,
        templateName,
        createdById: u.id,
        createdByName: u.name,
        createdByEmail: u.email,
        createdAt: new Date().toISOString(),
        count: records.length,
        syncedToSheet: false,
        records,
      };

      let sheetMessage: string | undefined;
      if (u.role !== 'admin') {
        sheetMessage = `Generated ${records.length} signed certificate(s). Sent to the Admin approval queue — your Admin will review and push to Google Sheet.`;
      } else if (autoSync) {
        const gsConfigured = !!(
          (vault.config.googleScriptUrl || process.env.GOOGLE_SCRIPT_URL || '').trim() &&
          (vault.config.googleAdminKey || process.env.GOOGLE_ADMIN_KEY || '').trim()
        );
        if (!gsConfigured) {
          sheetMessage = `Generated ${records.length} certificate(s). Connect Google Sheet in Admin to enable auto-upload.`;
        } else {
          try {
            const tpl =
              vault.templates.find((t) => t.id === templateId) ||
              (reqTemplate && typeof reqTemplate.id === 'string' ? reqTemplate : undefined);
            const sres = await pushToGoogleSheet(vault, records, tpl, false);
            if (sres.ok) {
              batch.syncedToSheet = true;
              batch.syncedAt = new Date().toISOString();
              sheetMessage = `Generated ${records.length} certificate(s) and synced with template to Google Sheet (live on verify portal).`;
            } else if (sres.duplicateCount && sres.duplicateCount > 0) {
              sheetMessage = `Generated ${records.length} certificate(s), but auto-upload stopped to protect ${sres.duplicateCount} existing Certificate ID(s) in Google Sheet. Admin confirmation is required to overwrite.`;
            } else {
              sheetMessage = `Generated ${records.length} certificate(s). Google Sheet sync paused: ${sres.error || 'please retry from Admin.'}`;
            }
          } catch {
            sheetMessage = `Generated ${records.length} certificate(s). Could not reach Google Sheet right now; retry sync from Admin.`;
          }
        }
      } else {
        sheetMessage = `Generated ${records.length} certificate(s) and saved to Admin queue (not yet pushed to Google Sheet).`;
      }

      vault.batches.unshift(batch);
      await saveVault(vault);
      res.json({ batch, sheetMessage });
    })
  );

  // -------- ADMIN-ONLY ENDPOINTS --------
  apiRouter.get('/admin/config', requireAdmin, (req, res) => {
    const vault = (req as express.Request & { authVault: VaultData }).authVault;
    const gsUrl = vault.config.googleScriptUrl || process.env.GOOGLE_SCRIPT_URL || '';
    const gsKey = vault.config.googleAdminKey || process.env.GOOGLE_ADMIN_KEY || '';
    const nfSite = vault.config.netlifySiteId || process.env.NETLIFY_SITE_ID || '';
    const nfTok = vault.config.netlifyAuthToken || process.env.NETLIFY_AUTH_TOKEN || '';

    res.json({
      orgName: vault.config.orgName,
      baseUrl: vault.config.baseUrl,
      headline: vault.config.headline,
      footer: vault.config.footer,
      allowedPublicFields: vault.config.allowedPublicFields,
      allowDownloads: vault.config.allowDownloads,
      sheetUrlConfigured: !!(gsUrl && gsKey),
      sheetApiUrlMask: gsUrl ? `${gsUrl.slice(0, 42)}...` : '',
      netlifyConfigured: !!(nfSite && nfTok),
      netlifySiteIdMask: nfSite ? `${nfSite.slice(0, 8)}...` : '',
      keyId: vault.signingKey.keyId,
      publicKeyB64: vault.signingKey.publicKeyB64,
      pqAlg: vault.signingKey.pqAlg || 'ML-DSA-65',
      pqPublicKeyB64: vault.signingKey.pqPublicKeyB64 || '',
      retiredPublicKeys: (vault.retiredPublicKeys || []).map((k) => ({
        keyId: k.keyId,
        publicKeyB64: k.publicKeyB64,
        pqAlg: k.pqAlg || (k.pqPublicKeyB64 ? 'ML-DSA-65' : undefined),
        pqPublicKeyB64: k.pqPublicKeyB64 || '',
        createdAt: k.createdAt,
        retiredAt: k.retiredAt,
      })),
      legacyRecordCount: vault.batches.reduce(
        (acc, b) => acc + b.records.filter((r) => !r.pqSig).length,
        0
      ),
      keyCreatedAt: vault.signingKey.createdAt,
      webhookUrl: vault.config.webhookUrl,
    });
  });

  apiRouter.put(
    '/admin/config',
    requireAdmin,
    wrap(async (req, res) => {
      const vault = await loadVault();
      const b = req.body || {};
      if (typeof b.orgName === 'string') vault.config.orgName = b.orgName.trim() || vault.config.orgName;
      if (typeof b.baseUrl === 'string') vault.config.baseUrl = b.baseUrl.trim() || vault.config.baseUrl;
      if (typeof b.headline === 'string') vault.config.headline = b.headline.trim();
      if (typeof b.footer === 'string') vault.config.footer = b.footer.trim();
      if (Array.isArray(b.allowedPublicFields)) {
        vault.config.allowedPublicFields = b.allowedPublicFields.map((x: unknown) => String(x));
      }
      if (typeof b.allowDownloads === 'boolean') vault.config.allowDownloads = b.allowDownloads;
      if (typeof b.googleScriptUrl === 'string' && b.googleScriptUrl.trim()) {
        vault.config.googleScriptUrl = b.googleScriptUrl.trim();
      }
      if (typeof b.googleAdminKey === 'string' && b.googleAdminKey.trim()) {
        vault.config.googleAdminKey = b.googleAdminKey.trim();
      }
      if (typeof b.netlifySiteId === 'string' && b.netlifySiteId.trim()) {
        vault.config.netlifySiteId = b.netlifySiteId
          .trim()
          .replace(/^https?:\/\//i, '')
          .replace(/\/.*$/, '')
          .trim();
      }
      if (typeof b.netlifyAuthToken === 'string' && b.netlifyAuthToken.trim()) {
        vault.config.netlifyAuthToken = b.netlifyAuthToken.trim();
      }
      if (typeof b.webhookUrl === 'string') vault.config.webhookUrl = b.webhookUrl.trim();
      await saveVault(vault);
      res.json({ ok: true });
    })
  );

  apiRouter.post(
    '/admin/keys/rotate',
    requireAdmin,
    wrap(async (req, res) => {
      const confirmation = String(req.body?.confirm || '').trim();
      if (confirmation !== 'ROTATE') {
        res.status(400).json({ error: 'Type ROTATE exactly to confirm hybrid key rotation.' });
        return;
      }
      const vault = await loadVault();
      await saveSnapshot(vault, 'pre-rotate');

      const prev = vault.signingKey;
      const archived: RetiredPublicKey[] = [...(vault.retiredPublicKeys || [])];
      if (!archived.some((k) => k.keyId === prev.keyId)) {
        archived.unshift({
          keyId: prev.keyId,
          publicKeyB64: prev.publicKeyB64,
          ...(prev.pqPublicKeyB64
            ? { pqAlg: 'ML-DSA-65' as const, pqPublicKeyB64: prev.pqPublicKeyB64 }
            : {}),
          createdAt: prev.createdAt,
          retiredAt: new Date().toISOString().slice(0, 10),
        });
      }
      vault.retiredPublicKeys = archived;
      vault.signingKey = createHybridSigningKey();
      await saveVault(vault);
      res.json({
        keyId: vault.signingKey.keyId,
        publicKeyB64: vault.signingKey.publicKeyB64,
        pqAlg: vault.signingKey.pqAlg,
        pqPublicKeyB64: vault.signingKey.pqPublicKeyB64,
        retiredPublicKeys: vault.retiredPublicKeys,
        keyCreatedAt: vault.signingKey.createdAt,
      });
    })
  );

  // -------- BACKUPS, RESTORE & ROLLING AUTOMATIC SNAPSHOTS --------
  apiRouter.get(
    '/admin/snapshots',
    requireAdmin,
    wrap(async (_req, res) => {
      const snapshots = await listSnapshots();
      res.json({ snapshots });
    })
  );

  apiRouter.post(
    '/admin/snapshots',
    requireAdmin,
    wrap(async (_req, res) => {
      const vault = await loadVault();
      const meta = await saveSnapshot(vault, 'manual');
      const snapshots = await listSnapshots();
      res.json({ ok: true, snapshot: meta, snapshots });
    })
  );

  apiRouter.post(
    '/admin/snapshots/:id/preview',
    requireAdmin,
    wrap(async (req, res) => {
      const id = String(req.params.id || '');
      if (!SAFE_SNAPSHOT_ID.test(id)) {
        res.status(400).json({ error: 'Invalid snapshot ID.' });
        return;
      }
      const target = await loadSnapshot(id);
      if (!target) {
        res.status(404).json({ error: 'Snapshot not found.' });
        return;
      }
      const list = await listSnapshots();
      const meta = list.find((s) => s.id === id);
      const current = await loadVault();
      res.json(
        computeVaultDiff(
          current,
          target,
          `Snapshot ${meta ? meta.createdAt.slice(0, 19).replace('T', ' ') : id}`,
          meta?.createdAt || ''
        )
      );
    })
  );

  apiRouter.post(
    '/admin/snapshots/:id/restore',
    requireAdmin,
    wrap(async (req, res) => {
      const id = String(req.params.id || '');
      const mode = req.body?.mode === 'replace' ? 'replace' : 'merge';
      if (!SAFE_SNAPSHOT_ID.test(id)) {
        res.status(400).json({ error: 'Invalid snapshot ID.' });
        return;
      }
      const target = await loadSnapshot(id);
      if (!target) {
        res.status(404).json({ error: 'Snapshot not found.' });
        return;
      }
      const current = await loadVault();
      await saveSnapshot(current, 'pre-rollback');
      const nextVault = mode === 'replace' ? target : mergeVaults(current, target);
      await saveVault(nextVault);
      const snapshots = await listSnapshots();
      res.json({
        ok: true,
        mode,
        recordCount: countUniqueRecords(nextVault),
        activeKeyId: nextVault.signingKey.keyId,
        archivedKeyCount: (nextVault.retiredPublicKeys || []).length,
        snapshots,
      });
    })
  );

  apiRouter.post(
    '/admin/vault/backup',
    requireAdmin,
    wrap(async (req, res) => {
      const passphrase = String(req.body?.passphrase || '');
      if (passphrase.length < 10) {
        res.status(400).json({ error: 'Use a backup passphrase of at least 10 characters.' });
        return;
      }
      const vault = await loadVault();
      const envelope = encryptVaultBackup(vault, passphrase);
      const dateStr = new Date().toISOString().slice(0, 10);
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="megathil-vault-backup-${dateStr}.mgtvault"`
      );
      res.send(JSON.stringify(envelope, null, 2));
    })
  );

  apiRouter.post(
    '/admin/vault/restore/preview',
    requireAdmin,
    wrap(async (req, res) => {
      const passphrase = String(req.body?.passphrase || '');
      const envelope = req.body?.envelope;
      if (!passphrase) {
        res.status(400).json({ error: 'Enter the backup passphrase.' });
        return;
      }
      try {
        const { vault: incoming, createdAt } = decryptVaultBackup(envelope, passphrase);
        const current = await loadVault();
        res.json(computeVaultDiff(current, incoming, 'Uploaded Backup (.mgtvault)', createdAt));
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Could not decrypt backup.' });
      }
    })
  );

  apiRouter.post(
    '/admin/vault/restore',
    requireAdmin,
    wrap(async (req, res) => {
      const passphrase = String(req.body?.passphrase || '');
      const envelope = req.body?.envelope;
      const mode = req.body?.mode === 'replace' ? 'replace' : 'merge';
      if (!passphrase) {
        res.status(400).json({ error: 'Enter the backup passphrase.' });
        return;
      }
      try {
        const { vault: incoming } = decryptVaultBackup(envelope, passphrase);
        const current = await loadVault();
        await saveSnapshot(current, 'pre-restore');
        const nextVault = mode === 'replace' ? incoming : mergeVaults(current, incoming);
        await saveVault(nextVault);
        const snapshots = await listSnapshots();
        res.json({
          ok: true,
          mode,
          recordCount: countUniqueRecords(nextVault),
          activeKeyId: nextVault.signingKey.keyId,
          archivedKeyCount: (nextVault.retiredPublicKeys || []).length,
          snapshots,
        });
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Restore failed.' });
      }
    })
  );

  apiRouter.post(
    '/admin/keys/upgrade-pq',
    requireAdmin,
    wrap(async (req, res) => {
      const u = (req as express.Request & { authUser: StoredUser }).authUser;
      const importFromSheet = req.body?.importFromSheet === true;
      const vault = await loadVault();
      await saveSnapshot(vault, 'pre-pq-upgrade');
      if (!vault.signingKey.pqSecretKeyB64 || !vault.signingKey.pqPublicKeyB64) {
        const pq = createMlDsa65KeyPair();
        vault.signingKey = { ...vault.signingKey, ...pq };
      }
      const edPub = fromBase64Url(vault.signingKey.publicKeyB64);
      const pqSecret = fromBase64Url(vault.signingKey.pqSecretKeyB64!);
      let upgraded = 0;
      let skipped = 0;
      const existingBySlug = new Map<string, StoredRecord>();

      for (const batch of vault.batches) {
        for (const rec of batch.records) {
          existingBySlug.set(rec.slug, rec);
          if (rec.pqSig) continue;
          const parts = String(rec.token || '').split('.');
          if (parts.length !== 2) {
            skipped += 1;
            continue;
          }
          try {
            const pBytes = fromBase64Url(parts[0]);
            const sBytes = fromBase64Url(parts[1]);
            const edValid =
              sBytes.length === 64 &&
              edPub.length === 32 &&
              nacl.sign.detached.verify(pBytes, sBytes, edPub);
            if (!edValid) {
              skipped += 1;
              continue;
            }
            const pqSigBytes = ml_dsa65.sign(pBytes, pqSecret);
            rec.pqSig = toBase64Url(pqSigBytes);
            rec.sigAlg = 'Ed25519+ML-DSA-65';
            upgraded += 1;
          } catch {
            skipped += 1;
          }
        }
      }

      let importedFromSheet = 0;
      let totalSheetRows = 0;
      if (importFromSheet) {
        const url = (vault.config.googleScriptUrl || process.env.GOOGLE_SCRIPT_URL || '').trim();
        const key = (vault.config.googleAdminKey || process.env.GOOGLE_ADMIN_KEY || '').trim();
        if (!url || !key) {
          res.status(400).json({ error: 'Configure Google Script URL and Admin Key first.' });
          return;
        }
        const resp = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({ action: 'read_sheet', key, tab: 'Certificates' }),
        });
        const pulled = (await resp.json()) as {
          ok?: boolean;
          rows?: Record<string, unknown>[];
          error?: string;
        };
        if (!pulled.ok) {
          res.status(502).json({
            error: pulled.error || 'Could not read Certificates tab from Google Sheet.',
          });
          return;
        }
        const sheetRows = Array.isArray(pulled.rows) ? pulled.rows : [];
        totalSheetRows = sheetRows.length;
        const newlySigned: StoredRecord[] = [];
        const base = (vault.config.baseUrl || 'https://verify-megathil.netlify.app/')
          .trim()
          .replace(/[?#].*$/, '')
          .replace(/\/+$/, '');

        for (const rawRow of sheetRows) {
          const cid = String(rawRow['Certificate ID'] || '').trim();
          if (!cid) continue;
          const slug = slugifyId(cid);
          const rawStatus = String(rawRow['Status'] || 'valid').trim().toLowerCase();
          const status: 'valid' | 'revoked' = rawStatus === 'revoked' ? 'revoked' : 'valid';
          const existing = existingBySlug.get(slug);
          if (existing) {
            existing.status = status;
            if (!existing.pqSig && existing.token) {
              const ep = existing.token.split('.');
              if (ep.length === 2) {
                try {
                  const pBytes = fromBase64Url(ep[0]);
                  const sBytes = fromBase64Url(ep[1]);
                  if (
                    sBytes.length === 64 &&
                    edPub.length === 32 &&
                    nacl.sign.detached.verify(pBytes, sBytes, edPub)
                  ) {
                    existing.pqSig = toBase64Url(ml_dsa65.sign(pBytes, pqSecret));
                    existing.sigAlg = 'Ed25519+ML-DSA-65';
                    upgraded += 1;
                  }
                } catch {
                  // ignore
                }
              }
            }
            continue;
          }

          // Build clean public fields from Public JSON / Data + standard safe columns
          const pub: Record<string, string> = {};
          const jsonText = String(rawRow['Public JSON'] || rawRow['Data'] || '').trim();
          if (jsonText.startsWith('{')) {
            try {
              const parsed = JSON.parse(jsonText) as Record<string, unknown>;
              Object.keys(parsed).forEach((k) => {
                if (parsed[k] != null && String(parsed[k]).trim() !== '') {
                  pub[k] = String(parsed[k]).trim();
                }
              });
            } catch {
              // ignore bad JSON
            }
          }
          ['Student Name', 'Department', 'Year', 'Program', 'Course', 'Event'].forEach((k) => {
            if (rawRow[k] != null && String(rawRow[k]).trim() !== '' && !pub[k]) {
              pub[k] = String(rawRow[k]).trim();
            }
          });

          const templateId = String(rawRow['Template'] || 'megathil').trim() || 'megathil';
          const issuedAt = String(
            rawRow['Issued At'] || rawRow['Issued Date'] || rawRow['Issued'] || ''
          ).trim();
          const sheetToken = String(rawRow['Signature Token'] || '').trim();
          const verifyUrl =
            String(rawRow['Verify URL'] || '').trim() ||
            `${base}/?id=${encodeURIComponent(cid)}`;

          let rec: StoredRecord | null = null;
          if (sheetToken.includes('.')) {
            const tp = sheetToken.split('.');
            if (tp.length === 2) {
              try {
                const pBytes = fromBase64Url(tp[0]);
                const sBytes = fromBase64Url(tp[1]);
                if (
                  sBytes.length === 64 &&
                  edPub.length === 32 &&
                  nacl.sign.detached.verify(pBytes, sBytes, edPub)
                ) {
                  rec = {
                    id: cid,
                    slug,
                    row: { ...pub, 'Certificate ID': cid, 'Issued Date': issuedAt },
                    publicFields: pub,
                    templateId,
                    issuedAt,
                    token: sheetToken,
                    pqSig: toBase64Url(ml_dsa65.sign(pBytes, pqSecret)),
                    sigAlg: 'Ed25519+ML-DSA-65',
                    verifyUrl,
                    status,
                  };
                }
              } catch {
                // fall through to fresh hybrid signing
              }
            }
          }

          if (!rec) {
            rec = signRecordServer(vault, {
              id: cid,
              row: pub,
              templateId,
              issuedAt,
              qrMode: 'short',
              status,
              preserveAllFields: true,
            });
            rec.verifyUrl = verifyUrl;
          }

          existingBySlug.set(slug, rec);
          newlySigned.push(rec);
          importedFromSheet += 1;
        }

        if (newlySigned.length > 0) {
          let sheetBatch = vault.batches.find((b) => b.id === 'sheet-pq-upgrade');
          if (!sheetBatch) {
            sheetBatch = {
              id: 'sheet-pq-upgrade',
              title: 'Google Sheet Post-Quantum Upgrade',
              templateId: newlySigned[0].templateId || 'megathil',
              templateName: 'Synced Google Sheet Certificates',
              createdById: u.id,
              createdByName: u.name,
              createdByEmail: u.email,
              createdAt: new Date().toISOString(),
              count: 0,
              syncedToSheet: true,
              syncedAt: new Date().toISOString(),
              records: [],
            };
            vault.batches.push(sheetBatch);
          }
          sheetBatch.records.push(...newlySigned);
          sheetBatch.count = sheetBatch.records.length;
          sheetBatch.syncedAt = new Date().toISOString();
        }
      }

      await saveVault(vault);
      res.json({ ok: true, upgraded, importedFromSheet, totalSheetRows, skipped });
    })
  );

  apiRouter.get('/admin/apps-script', requireAdmin, (req, res) => {
    const vault = (req as express.Request & { authVault: VaultData }).authVault;
    res.json({ code: buildAppsScriptForVault(vault) });
  });

  apiRouter.get('/admin/managers', requireAdmin, (req, res) => {
    const vault = (req as express.Request & { authVault: VaultData }).authVault;
    res.json({
      users: vault.users.filter((u) => u.role === 'manager').map(sanitizeUser),
    });
  });

  apiRouter.post(
    '/admin/managers',
    requireAdmin,
    wrap(async (req, res) => {
      const name = String(req.body?.name || '').trim();
      const email = String(req.body?.identifier || req.body?.email || '').trim().toLowerCase();
      const pin = String(req.body?.pin || '').trim();
      if (!name || !email || pin.length < 4) {
        res.status(400).json({ error: 'Name, username/email, and 4+ char PIN are required.' });
        return;
      }
      const vault = await loadVault();
      if (vault.users.some((u) => u.email === email)) {
        res.status(409).json({ error: 'A manager with this username or email already exists.' });
        return;
      }
      const { salt, hash } = hashPin(pin);
      const mgr: StoredUser = {
        id: `usr-${crypto.randomUUID()}`,
        name,
        email,
        role: 'manager',
        status: 'active',
        pinSalt: salt,
        pinHash: hash,
        createdAt: new Date().toISOString(),
      };
      vault.users.push(mgr);
      await saveVault(vault);
      res.json({ user: sanitizeUser(mgr) });
    })
  );

  apiRouter.patch(
    '/admin/managers/:id',
    requireAdmin,
    wrap(async (req, res) => {
      const vault = await loadVault();
      const mgr = vault.users.find((u) => u.id === req.params.id && u.role === 'manager');
      if (!mgr) {
        res.status(404).json({ error: 'Manager not found.' });
        return;
      }
      if (req.body?.status === 'active' || req.body?.status === 'disabled') {
        mgr.status = req.body.status;
      }
      if (typeof req.body?.pin === 'string' && req.body.pin.trim().length >= 4) {
        const { salt, hash } = hashPin(req.body.pin.trim());
        mgr.pinSalt = salt;
        mgr.pinHash = hash;
      }
      await saveVault(vault);
      res.json({ user: sanitizeUser(mgr) });
    })
  );

  apiRouter.delete(
    '/admin/managers/:id',
    requireAdmin,
    wrap(async (req, res) => {
      const vault = await loadVault();
      vault.users = vault.users.filter((u) => !(u.id === req.params.id && u.role === 'manager'));
      await saveVault(vault);
      res.json({ ok: true });
    })
  );

  apiRouter.post(
    '/admin/sheet/ping',
    requireAdmin,
    wrap(async (req, res) => {
      const vault = (req as express.Request & { authVault: VaultData }).authVault;
      const url = (vault.config.googleScriptUrl || process.env.GOOGLE_SCRIPT_URL || '').trim();
      const key = (vault.config.googleAdminKey || process.env.GOOGLE_ADMIN_KEY || '').trim();
      if (!url || !key) {
        res.status(400).json({ error: 'Configure Google Script URL and Admin Key first.' });
        return;
      }
      try {
        const resp = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({ action: 'ping', key }),
        });
        res.json(await resp.json());
      } catch (err) {
        res.status(502).json({ error: err instanceof Error ? err.message : 'Apps Script unreachable.' });
      }
    })
  );

  apiRouter.post(
    '/admin/sheet/tabs',
    requireAdmin,
    wrap(async (req, res) => {
      const vault = (req as express.Request & { authVault: VaultData }).authVault;
      const url = (vault.config.googleScriptUrl || process.env.GOOGLE_SCRIPT_URL || '').trim();
      const key = (vault.config.googleAdminKey || process.env.GOOGLE_ADMIN_KEY || '').trim();
      if (!url || !key) {
        res.status(400).json({ error: 'Configure Google Script URL and Admin Key first.' });
        return;
      }
      try {
        const resp = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({ action: 'list_tabs', key }),
        });
        res.json(await resp.json());
      } catch (err) {
        res.status(502).json({ error: err instanceof Error ? err.message : 'Could not fetch sheet tabs.' });
      }
    })
  );

  apiRouter.post(
    '/admin/sheet/pull',
    requireAdmin,
    wrap(async (req, res) => {
      const vault = (req as express.Request & { authVault: VaultData }).authVault;
      const url = (vault.config.googleScriptUrl || process.env.GOOGLE_SCRIPT_URL || '').trim();
      const key = (vault.config.googleAdminKey || process.env.GOOGLE_ADMIN_KEY || '').trim();
      if (!url || !key) {
        res.status(400).json({ error: 'Configure Google Script URL and Admin Key first.' });
        return;
      }
      try {
        const resp = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({ action: 'read_sheet', key, tab: String(req.body?.tab || '') }),
        });
        res.json(await resp.json());
      } catch (err) {
        res.status(502).json({ error: err instanceof Error ? err.message : 'Could not read sheet data.' });
      }
    })
  );

  apiRouter.post(
    '/admin/sheet/import-to-vault',
    requireAdmin,
    wrap(async (req, res) => {
      const u = (req as express.Request & { authUser: StoredUser }).authUser;
      const vault = await loadVault();
      const url = (vault.config.googleScriptUrl || process.env.GOOGLE_SCRIPT_URL || '').trim();
      const key = (vault.config.googleAdminKey || process.env.GOOGLE_ADMIN_KEY || '').trim();
      if (!url || !key) {
        res.status(400).json({ error: 'Configure Google Script URL and Admin Key first.' });
        return;
      }

      const requestedTab = String(req.body?.tab || 'Certificates');
      const fallbackTemplateId = String(req.body?.templateId || 'megathil');
      const defaultIssuedAt = String(req.body?.defaultIssuedAt || new Date().toISOString().slice(0, 10));
      const writeTokensBack = req.body?.writeTokensBack === true;

      try {
        const resp = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({ action: 'read_sheet', key, tab: requestedTab }),
        });
        const pulled = (await resp.json()) as {
          ok?: boolean;
          tab?: string;
          headers?: string[];
          rows?: Record<string, unknown>[];
          error?: string;
        };
        if (!pulled.ok) {
          res.status(502).json({
            error:
              pulled.error ||
              'Could not read sheet rows. Ensure Code.gs v5 is saved & re-deployed in your Google Sheet Apps Script.',
          });
          return;
        }

        const tab = pulled.tab || requestedTab;
        const sheetRows = Array.isArray(pulled.rows) ? pulled.rows : [];
        const importedRecords: StoredRecord[] = [];
        const seenIds = new Set<string>();

        sheetRows.forEach((rawRow, idx) => {
          let parsedJson: Record<string, unknown> = {};
          const jsonText = String(rawRow['Public JSON'] || rawRow['Data'] || '').trim();
          if (jsonText.startsWith('{')) {
            try {
              parsedJson = JSON.parse(jsonText) as Record<string, unknown>;
            } catch {
              // ignore
            }
          }

          const mergedFields: Record<string, string> = {};
          Object.entries(parsedJson).forEach(([k, v]) => {
            if (v != null && String(v).trim() !== '') mergedFields[k] = String(v).trim();
          });
          Object.entries(rawRow).forEach(([k, v]) => {
            if (
              k.startsWith('_') ||
              [
                'Slug',
                'Certificate ID',
                'Cert ID',
                'Status',
                'Template',
                'Issued',
                'Issued At',
                'Issued Date',
                'Data',
                'Public JSON',
                'Verify URL',
                'Signature Token',
                'Updated At',
              ].includes(k)
            ) {
              return;
            }
            if (v != null && String(v).trim() !== '') mergedFields[k] = String(v).trim();
          });

          let certId = String(
            rawRow['Certificate ID'] || rawRow['Cert ID'] || rawRow['Slug'] || ''
          ).trim();
          if (!certId) {
            if (!Object.keys(mergedFields).length) return;
            certId = generateCertId('MGT-2026', idx, 6);
          }
          if (seenIds.has(slugifyId(certId))) return;
          seenIds.add(slugifyId(certId));

          const tplId = String(rawRow['Template'] || fallbackTemplateId).trim() || fallbackTemplateId;
          const issuedAt =
            String(
              rawRow['Issued'] ||
                rawRow['Issued At'] ||
                rawRow['Issued Date'] ||
                mergedFields['Issued Date'] ||
                defaultIssuedAt
            ).trim() || defaultIssuedAt;
          const rawStatus = String(rawRow['Status'] || 'valid').trim().toLowerCase();
          const status: 'valid' | 'revoked' = rawStatus === 'revoked' ? 'revoked' : 'valid';

          const rec = signRecordServer(vault, {
            id: certId,
            templateId: tplId,
            issuedAt,
            qrMode: 'short',
            status,
            preserveAllFields: true,
            row: {
              ...mergedFields,
              'Issued Date': issuedAt,
            },
          });
          importedRecords.push(rec);
        });

        const batchId = `sheet-import-${tab.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
        const existingIdx = vault.batches.findIndex((b) => b.id === batchId);
        const batchObj: StoredBatch = {
          id: batchId,
          title: `Google Sheet Import: ${tab}`,
          templateId: importedRecords[0]?.templateId || fallbackTemplateId,
          templateName: importedRecords[0]?.templateId || fallbackTemplateId,
          createdById: u.id,
          createdByName: u.name,
          createdByEmail: u.email,
          createdAt: new Date().toISOString(),
          count: importedRecords.length,
          syncedToSheet: true,
          syncedAt: new Date().toISOString(),
          records: importedRecords,
        };
        if (existingIdx >= 0) vault.batches[existingIdx] = batchObj;
        else vault.batches.unshift(batchObj);
        await saveVault(vault);

        let writtenBack = 0;
        if (writeTokensBack && importedRecords.length) {
          const upserts = sheetRows.map((rawRow, idx) => {
            const cid = String(rawRow['Certificate ID'] || rawRow['Cert ID'] || rawRow['Slug'] || '').trim();
            const rec =
              importedRecords.find((x) => x.slug === slugifyId(cid)) || importedRecords[idx];
            if (!rec) return rawRow;
            return {
              ...rawRow,
              'Verify URL': rec.verifyUrl,
              'Signature Token': rec.token,
              'Updated At': new Date().toISOString(),
            };
          });
          const hdrs = [...(pulled.headers || [])];
          ['Verify URL', 'Signature Token', 'Updated At'].forEach((h) => {
            if (!hdrs.includes(h)) hdrs.push(h);
          });
          const writeRes = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify({
              action: 'sync_edit',
              key,
              tab,
              headers: hdrs,
              upserts,
              deletes: [],
            }),
          });
          const writeJson = (await writeRes.json()) as { ok?: boolean; updated?: number };
          if (writeJson.ok) writtenBack = writeJson.updated || importedRecords.length;
        }

        res.json({
          ok: true,
          tab,
          importedCount: importedRecords.length,
          writtenBack,
          batchId,
        });
      } catch (err) {
        res.status(502).json({
          error: err instanceof Error ? err.message : 'Failed to import existing Google Sheet.',
        });
      }
    })
  );

  apiRouter.post(
    '/admin/sheet/save-edits',
    requireAdmin,
    wrap(async (req, res) => {
      const u = (req as express.Request & { authUser: StoredUser }).authUser;
      const vault = await loadVault();
      const url = (vault.config.googleScriptUrl || process.env.GOOGLE_SCRIPT_URL || '').trim();
      const key = (vault.config.googleAdminKey || process.env.GOOGLE_ADMIN_KEY || '').trim();
      if (!url || !key) {
        res.status(400).json({ error: 'Configure Google Script URL and Admin Key first.' });
        return;
      }

      const tab = String(req.body?.tab || 'Certificates');
      const headers: string[] = Array.isArray(req.body?.headers) ? [...req.body.headers] : [];
      const rows: Record<string, unknown>[] = Array.isArray(req.body?.rows) ? req.body.rows : [];
      const deletes: number[] = Array.isArray(req.body?.deletes) ? req.body.deletes : [];
      const mapping = (req.body?.mapping || {}) as Record<string, string>;
      const templateId = String(req.body?.templateId || 'megathil');
      const signMissing = req.body?.signMissing !== false;
      const defaultIssuedAt = String(req.body?.defaultIssuedAt || new Date().toISOString().slice(0, 10));

      const idCol = mapping.certificateId || 'Certificate ID';
      const nameCol = mapping.studentName || 'Student Name';
      const deptCol = mapping.department || 'Department';
      const yearCol = mapping.year || 'Year';
      const progCol = mapping.program || 'Program';
      const dateCol = mapping.issuedDate || 'Issued Date';
      const statusCol = mapping.status || 'Status';

      if (signMissing) {
        ['Certificate ID', 'Status', 'Verify URL', 'Signature Token'].forEach((col) => {
          if (col === 'Certificate ID' && idCol !== 'Certificate ID' && headers.includes(idCol)) return;
          if (col === 'Status' && statusCol !== 'Status' && headers.includes(statusCol)) return;
          if (!headers.includes(col)) headers.push(col);
        });
      }

      const syncedRecords: StoredRecord[] = [];
      const dirtyRows = rows.filter((r) => Boolean(r._dirty) || !r._rowNumber);
      const upserts = dirtyRows.map((r, idx) => {
        const copy: Record<string, unknown> = { ...r };
        let prevJson: Record<string, unknown> = {};
        const jsonColName = headers.includes('Public JSON')
          ? 'Public JSON'
          : headers.includes('Data')
            ? 'Data'
            : '';
        if (jsonColName && typeof copy[jsonColName] === 'string' && String(copy[jsonColName]).trim().startsWith('{')) {
          try {
            prevJson = JSON.parse(String(copy[jsonColName])) as Record<string, unknown>;
          } catch {
            // ignore
          }
        }

        const studentName = String(
          copy[nameCol] || copy['Student Name'] || prevJson['Student Name'] || ''
        ).trim();
        const deptVal = String(copy[deptCol] || copy['Department'] || prevJson['Department'] || '').trim();
        const yearVal = String(copy[yearCol] || copy['Year'] || prevJson['Year'] || '').trim();
        const progVal = String(
          copy[progCol] || copy['Program'] || prevJson['Program'] || 'Campus to Confidence'
        ).trim();

        let cid = String(copy[idCol] || copy['Certificate ID'] || copy['Slug'] || '').trim();
        const rawStatus = String(copy[statusCol] || copy['Status'] || 'valid').trim().toLowerCase();
        const status: 'valid' | 'revoked' = rawStatus === 'revoked' ? 'revoked' : 'valid';
        const rowTpl = String(copy['Template'] || templateId).trim() || templateId;
        const issuedAt =
          String(
            copy[dateCol] || copy['Issued Date'] || copy['Issued At'] || copy['Issued'] || prevJson['Issued Date'] || defaultIssuedAt
          ).trim() || defaultIssuedAt;

        const updatedJsonObj: Record<string, string> = {};
        Object.entries(prevJson).forEach(([k, v]) => {
          if (v != null && String(v).trim() !== '') updatedJsonObj[k] = String(v).trim();
        });
        if (studentName) updatedJsonObj['Student Name'] = studentName;
        if (deptVal) updatedJsonObj['Department'] = deptVal;
        if (yearVal) updatedJsonObj['Year'] = yearVal;
        if (progVal) updatedJsonObj['Program'] = progVal;
        if (issuedAt) updatedJsonObj['Issued Date'] = issuedAt;

        if (jsonColName) {
          copy[jsonColName] = JSON.stringify(updatedJsonObj);
        }

        if (signMissing && (studentName || cid)) {
          if (!cid) {
            cid = generateCertId('MGT-2026', idx, 6);
            copy[idCol] = cid;
          }
          if (headers.includes('Slug') && !copy['Slug']) {
            copy['Slug'] = slugifyId(cid);
          }
          const rec = signRecordServer(vault, {
            id: cid,
            templateId: rowTpl,
            issuedAt,
            qrMode: 'short',
            status,
            preserveAllFields: true,
            row: updatedJsonObj,
          });
          copy['Verify URL'] = rec.verifyUrl;
          copy['Signature Token'] = rec.token;
          if (!copy[statusCol]) copy[statusCol] = status;
          syncedRecords.push(rec);
        }
        return copy;
      });

      try {
        const resp = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({
            action: 'sync_edit',
            key,
            tab,
            headers,
            upserts,
            deletes,
          }),
        });
        const gsResult = await resp.json();
        if (!gsResult.ok) {
          res.status(502).json(gsResult);
          return;
        }

        if (syncedRecords.length) {
          const batchId = `sheet-import-${tab.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
          const existingIdx = vault.batches.findIndex((b) => b.id === batchId);
          const existingRecs = existingIdx >= 0 ? vault.batches[existingIdx].records : [];
          const bySlug = new Map<string, StoredRecord>();
          existingRecs.forEach((r) => bySlug.set(r.slug, r));
          syncedRecords.forEach((r) => bySlug.set(r.slug, r));
          const merged = Array.from(bySlug.values());
          const batchObj: StoredBatch = {
            id: batchId,
            title: `Google Sheet: ${tab}`,
            templateId,
            templateName: templateId,
            createdById: u.id,
            createdByName: u.name,
            createdByEmail: u.email,
            createdAt: existingIdx >= 0 ? vault.batches[existingIdx].createdAt : new Date().toISOString(),
            count: merged.length,
            syncedToSheet: true,
            syncedAt: new Date().toISOString(),
            records: merged,
          };
          if (existingIdx >= 0) vault.batches[existingIdx] = batchObj;
          else vault.batches.unshift(batchObj);
          await saveVault(vault);
        }

        res.json({
          ok: true,
          ...gsResult,
          syncedRecordsCount: syncedRecords.length,
        });
      } catch (err) {
        res.status(502).json({ error: err instanceof Error ? err.message : 'Failed to save edits to Google Sheet.' });
      }
    })
  );

  apiRouter.post(
    '/admin/batches/:id/publish-sheet',
    requireAdmin,
    wrap(async (req, res) => {
      const vault = await loadVault();
      const batch = vault.batches.find((b) => b.id === req.params.id);
      if (!batch) {
        res.status(404).json({ error: 'Batch not found.' });
        return;
      }
      try {
        const overwrite = req.body?.overwrite === true;
        if (overwrite) {
          await saveSnapshot(vault, 'pre-publish');
        }
        const tpl = vault.templates.find((t) => t.id === batch.templateId);
        const result = await pushToGoogleSheet(vault, batch.records, tpl, overwrite);
        if (result.ok) {
          batch.syncedToSheet = true;
          batch.syncedAt = new Date().toISOString();
          await saveVault(vault);
        }
        res.json(result);
      } catch (err) {
        res.status(502).json({ error: err instanceof Error ? err.message : 'Failed to push batch.' });
      }
    })
  );

  apiRouter.post(
    '/admin/certificates/:id/status',
    requireAdmin,
    wrap(async (req, res) => {
      const nextStatus = req.body?.status === 'revoked' ? 'revoked' : 'valid';
      const vault = await loadVault();
      const rawId = String(req.params.id || '');
      const targetSlug = slugifyId(rawId);
      let updatedCount = 0;
      vault.batches.forEach((b) => {
        b.records.forEach((r) => {
          if (r.slug === targetSlug) {
            r.status = nextStatus;
            updatedCount++;
          }
        });
      });
      await saveVault(vault);
      let sheetSynced = false;
      try {
        const sr = await syncStatusToGoogleSheet(vault, [{ id: rawId, status: nextStatus }]);
        sheetSynced = !!sr.ok;
      } catch {
        // ignore if sheet not configured yet
      }
      res.json({ ok: true, updatedCount, status: nextStatus, sheetSynced });
    })
  );

  apiRouter.post(
    '/admin/netlify/ping',
    requireAdmin,
    wrap(async (req, res) => {
      const vault = (req as express.Request & { authVault: VaultData }).authVault;
      const token = (vault.config.netlifyAuthToken || process.env.NETLIFY_AUTH_TOKEN || '').trim();
      const rawSiteId = (vault.config.netlifySiteId || process.env.NETLIFY_SITE_ID || '').trim();
      const siteId = rawSiteId.replace(/^https?:\/\//i, '').replace(/\/.*$/, '').trim();
      if (!token || !siteId) {
        res.status(400).json({
          ok: false,
          error: 'Enter both your Netlify Site ID (or full domain) and Personal Access Token, then click Save Server Config.',
        });
        return;
      }
      try {
        const r = await fetch(`https://api.netlify.com/api/v1/sites/${encodeURIComponent(siteId)}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const text = await r.text();
        let json: { name?: string; ssl_url?: string; url?: string; message?: string; error?: string } = {};
        try {
          json = JSON.parse(text);
        } catch {
          // non-JSON response
        }
        if (!r.ok) {
          const reason =
            r.status === 401
              ? 'Invalid or expired Netlify Personal Access Token.'
              : r.status === 404
                ? `Site "${siteId}" not found. Use your Netlify Site ID (UUID) or full domain (e.g. verify-megathil.netlify.app).`
                : json.message || json.error || `Netlify API error (${r.status}).`;
          res.status(r.status).json({ ok: false, error: reason });
          return;
        }
        res.json({
          ok: true,
          name: json.name || siteId,
          url: json.ssl_url || json.url || vault.config.baseUrl,
        });
      } catch (err) {
        res.status(502).json({
          ok: false,
          error: err instanceof Error ? err.message : 'Unable to reach Netlify API.',
        });
      }
    })
  );

  apiRouter.post(
    '/admin/netlify-deploy-zip',
    requireAdmin,
    wrap(async (req, res) => {
      const vault = (req as express.Request & { authVault: VaultData }).authVault;
      const token = (vault.config.netlifyAuthToken || process.env.NETLIFY_AUTH_TOKEN || '').trim();
      const rawSiteId = (vault.config.netlifySiteId || process.env.NETLIFY_SITE_ID || '').trim();
      const siteId = rawSiteId.replace(/^https?:\/\//i, '').replace(/\/.*$/, '').trim();
      const zipBase64 = String(req.body?.zipBase64 || '');
      if (!token || !siteId) {
        res.status(400).json({ error: 'Configure Netlify Site ID and Personal Access Token in Admin Settings first.' });
        return;
      }
      if (!zipBase64) {
        res.status(400).json({ error: 'Missing ZIP archive payload.' });
        return;
      }
      try {
        const zipBuf = Buffer.from(zipBase64, 'base64');
        const deployRes = await fetch(`https://api.netlify.com/api/v1/sites/${encodeURIComponent(siteId)}/deploys`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/zip',
          },
          body: zipBuf,
        });
        const rawText = await deployRes.text();
        let json: { id?: string; ssl_url?: string; url?: string; message?: string; error?: string } = {};
        try {
          json = JSON.parse(rawText);
        } catch {
          // non-JSON response
        }
        if (!deployRes.ok) {
          const reason =
            deployRes.status === 401
              ? 'Invalid or expired Netlify Personal Access Token. Generate a new token in Netlify User Settings → Applications.'
              : deployRes.status === 404
                ? `Netlify site "${siteId}" not found. Paste your Site ID (UUID) or full domain like verify-megathil.netlify.app.`
                : json.message || json.error || `Netlify API deploy failed (${deployRes.status}).`;
          res.status(deployRes.status).json({ error: reason });
          return;
        }
        res.json({
          ok: true,
          deployId: json.id,
          url: json.ssl_url || json.url || vault.config.baseUrl,
        });
      } catch (err) {
        res.status(502).json({ error: err instanceof Error ? err.message : 'Netlify upload error.' });
      }
    })
  );

  apiRouter.get('/admin/netlify-export-bundle', requireAdmin, (req, res) => {
    const vault = (req as express.Request & { authVault: VaultData }).authVault;
    const allRecords: StoredRecord[] = [];
    const seen = new Set<string>();
    vault.batches.forEach((b) => {
      b.records.forEach((r) => {
        if (!seen.has(r.slug)) {
          seen.add(r.slug);
          allRecords.push(r);
        }
      });
    });
    res.json({
      site: {
        orgName: vault.config.orgName,
        baseUrl: vault.config.baseUrl,
        headline: vault.config.headline,
        footer: vault.config.footer,
        allowDownloads: vault.config.allowDownloads,
        sheetApiUrl: vault.config.googleScriptUrl,
      },
      publicKeyB64: vault.signingKey.publicKeyB64,
      pqAlg: vault.signingKey.pqAlg || 'ML-DSA-65',
      pqPublicKeyB64: vault.signingKey.pqPublicKeyB64 || '',
      retiredPublicKeys: (vault.retiredPublicKeys || []).map((k) => ({
        keyId: k.keyId,
        publicKeyB64: k.publicKeyB64,
        pqAlg: k.pqAlg || (k.pqPublicKeyB64 ? 'ML-DSA-65' : undefined),
        pqPublicKeyB64: k.pqPublicKeyB64 || '',
        createdAt: k.createdAt,
        retiredAt: k.retiredAt,
      })),
      records: allRecords,
    });
  });

  apiRouter.get('/admin/lms-keys', requireAdmin, (req, res) => {
    const vault = (req as express.Request & { authVault: VaultData }).authVault;
    res.json({
      keys: vault.lmsApiKeys.map(({ keyHash: _omit, ...rest }) => {
        void _omit;
        return rest;
      }),
    });
  });

  apiRouter.post(
    '/admin/lms-keys',
    requireAdmin,
    wrap(async (req, res) => {
      const label = String(req.body?.label || '').trim() || 'Megathil LMS / Mobile App';
      const rawKey = `mgt_live_${toBase64Url(crypto.randomBytes(24))}`;
      const keyHash = crypto.createHash('sha256').update(rawKey).digest('hex');
      const rec: StoredLmsKey = {
        id: `key-${crypto.randomUUID()}`,
        label,
        prefix: rawKey.slice(0, 14) + '...',
        keyHash,
        createdAt: new Date().toISOString(),
      };
      const vault = await loadVault();
      vault.lmsApiKeys.push(rec);
      await saveVault(vault);
      res.json({ apiKey: rawKey, info: { id: rec.id, label: rec.label, prefix: rec.prefix, createdAt: rec.createdAt } });
    })
  );

  apiRouter.delete(
    '/admin/lms-keys/:id',
    requireAdmin,
    wrap(async (req, res) => {
      const vault = await loadVault();
      vault.lmsApiKeys = vault.lmsApiKeys.filter((k) => k.id !== req.params.id);
      await saveVault(vault);
      res.json({ ok: true });
    })
  );

  apiRouter.post(
    '/public/verify',
    wrap(async (req, res) => {
      const query = String(req.body?.query || '').trim();
      const vault = await loadVault();
      const checkedAt = new Date().toLocaleString();
      if (!query) {
        res.status(400).json({ error: 'Enter a Certificate ID or signed verification URL.' });
        return;
      }

      const tokenMatch =
        query.match(/#p=([A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+)/) ||
        query.match(/([A-Za-z0-9\-_]{16,}\.[A-Za-z0-9\-_]{40,})/);
      if (tokenMatch) {
        const [pB64, sB64] = tokenMatch[1].split('.');
        try {
          const pBytes = fromBase64Url(pB64);
          const sBytes = fromBase64Url(sB64);
          const ringCheck = verifyTokenWithKeyring(vault, pBytes, sBytes);
          const validSig = ringCheck.valid;
          const payload = JSON.parse(Buffer.from(pBytes).toString('utf8'));

          if (!validSig) {
            res.json({
              valid: false,
              status: 'tampered',
              headline: 'Certificate verification failed',
              detail: 'This credential payload was altered or does not match Megathil’s authentic signature.',
              payload,
              checkedAt,
            });
            return;
          }

          const slug = slugifyId(payload.id);
          let isRevoked = false;
          vault.batches.forEach((b) =>
            b.records.forEach((r) => {
              if (r.slug === slug && r.status === 'revoked') isRevoked = true;
            })
          );

          if (isRevoked) {
            res.json({
              valid: false,
              status: 'revoked',
              headline: 'This certificate has been revoked',
              detail: `Certificate ID ${payload.id} is no longer active.`,
              payload,
              checkedAt,
            });
            return;
          }

          res.json({
            valid: true,
            status: 'valid',
            headline: `Digitally verified by ${vault.config.orgName}`,
            detail: `Certificate ID ${payload.id} is genuine and active.`,
            payload,
            checkedAt,
          });
          return;
        } catch {
          res.json({
            valid: false,
            status: 'invalid_format',
            headline: 'Unreadable verification code',
            detail: 'The scanned link could not be decoded.',
            checkedAt,
          });
          return;
        }
      }

      let lookupId = query;
      const idParamMatch = query.match(/[?&]id=([^&#]+)/i);
      const hashIdMatch = !idParamMatch && query.match(/#([^/?&#][^&#]*)$/);
      if (idParamMatch) {
        try {
          lookupId = decodeURIComponent(idParamMatch[1]).trim();
        } catch {
          lookupId = idParamMatch[1].trim();
        }
      } else if (hashIdMatch) {
        try {
          lookupId = decodeURIComponent(hashIdMatch[1]).trim();
        } catch {
          lookupId = hashIdMatch[1].trim();
        }
      } else {
        lookupId = query.replace(/^#/, '').trim();
      }

      const slug = slugifyId(lookupId);
      let found: StoredRecord | null = null;
      for (const b of vault.batches) {
        const m = b.records.find((r) => r.slug === slug);
        if (m) {
          found = m;
          break;
        }
      }

      const gsUrl = (vault.config.googleScriptUrl || process.env.GOOGLE_SCRIPT_URL || '').trim();
      if (!found && gsUrl) {
        try {
          const gsRes = await fetch(`${gsUrl}?action=verify&id=${encodeURIComponent(lookupId)}`);
          if (gsRes.ok) {
            const gsData = (await gsRes.json()) as {
              found?: boolean;
              id?: string;
              status?: string;
              t?: string;
              issued?: string;
              verifyUrl?: string;
              token?: string;
              row?: Record<string, string>;
            };
            if (gsData.found) {
              found = {
                id: gsData.id || lookupId,
                slug: slugifyId(gsData.id || lookupId),
                row: gsData.row || {},
                publicFields: gsData.row || {},
                templateId: gsData.t || 'megathil',
                issuedAt: gsData.issued || '',
                token: gsData.token || '',
                verifyUrl: gsData.verifyUrl || '',
                status: String(gsData.status || 'valid').toLowerCase() === 'revoked' ? 'revoked' : 'valid',
              };
            }
          }
        } catch {
          // ignore network fallback error
        }
      }

      if (!found) {
        res.json({
          valid: false,
          status: 'not_found',
          headline: 'Certificate not found',
          detail: `No certificate matching "${lookupId}" was found in our records.`,
          checkedAt,
        });
        return;
      }
      if (found.status === 'revoked') {
        res.json({
          valid: false,
          status: 'revoked',
          headline: 'This certificate has been revoked',
          detail: `Certificate ID ${found.id} is no longer valid.`,
          payload: {
            v: 1,
            id: found.id,
            t: found.templateId,
            iss: found.issuedAt,
            k: '',
            d: found.publicFields,
          },
          checkedAt,
        });
        return;
      }
      let edVerified = false;
      let pqVerified = false;
      let sigAlg: 'Ed25519+ML-DSA-65' | 'Ed25519' = 'Ed25519';

      if (found.token) {
        const parts = found.token.split('.');
        if (parts.length === 2) {
          try {
            const pBytes = fromBase64Url(parts[0]);
            const sBytes = fromBase64Url(parts[1]);
            const ringCheck = verifyTokenWithKeyring(vault, pBytes, sBytes, found.pqSig);
            edVerified = ringCheck.edOk;
            pqVerified = ringCheck.pqOk;
            sigAlg = ringCheck.sigAlg;
            if (found.pqSig && !ringCheck.valid) {
              res.json({
                valid: false,
                status: 'tampered',
                headline: 'Certificate verification failed',
                detail: 'Hybrid Ed25519 + ML-DSA-65 signature check failed for this record.',
                signatureAlg: sigAlg,
                pqVerified,
                checkedAt,
              });
              return;
            }
          } catch {
            // fall through to standard response if Sheet record lacked full token
          }
        }
      }

      res.json({
        valid: true,
        status: 'valid',
        headline: `Digitally verified by ${vault.config.orgName}`,
        detail:
          sigAlg === 'Ed25519+ML-DSA-65' && pqVerified
            ? `Certificate ID ${found.id} passed hybrid Ed25519 + ML-DSA-65 (FIPS 204) post-quantum verification.`
            : `Certificate ID ${found.id} is genuine and active.`,
        payload: {
          v: 1,
          id: found.id,
          t: found.templateId,
          iss: found.issuedAt,
          k: found.pqSig ? vault.signingKey.keyId : '',
          d: found.publicFields,
        },
        signatureAlg: sigAlg,
        pqVerified,
        checkedAt,
      });
    })
  );

  // -------- MEGATHIL MOBILE APP & LMS PORTAL REST API (/api/v1/...) --------
  const requireLmsApiKey = wrap(async (req, res, next) => {
    const raw = String(req.headers['x-api-key'] || '').trim();
    if (!raw) {
      res.status(401).json({ error: 'Missing x-api-key header.' });
      return;
    }
    const hash = crypto.createHash('sha256').update(raw).digest('hex');
    const vault = await loadVault();
    const key = vault.lmsApiKeys.find((k) => k.keyHash === hash);
    if (!key) {
      res.status(403).json({ error: 'Invalid LMS / Mobile App API key.' });
      return;
    }
    key.lastUsedAt = new Date().toISOString();
    await saveVault(vault);
    (req as express.Request & { authVault: VaultData }).authVault = vault;
    next();
  });

  apiRouter.post(
    '/v1/certificates/issue',
    requireLmsApiKey,
    wrap(async (req, res) => {
      const b = req.body || {};
      const studentName = String(b.studentName || b['Student Name'] || '').trim();
      if (!studentName) {
        res.status(400).json({ error: 'studentName is required.' });
        return;
      }
      const vault = (req as express.Request & { authVault: VaultData }).authVault;
      const templateId = String(b.templateId || 'megathil');
      const issuedAt = String(b.issuedDate || new Date().toISOString().slice(0, 10));
      const certId = String(b.certificateId || '').trim() || generateCertId('MGT-LMS', vault.batches.length, 6);

      const rec = signRecordServer(vault, {
        id: certId,
        templateId,
        issuedAt,
        row: {
          'Student Name': studentName,
          Department: String(b.department || b.Department || ''),
          Year: String(b.year || b.Year || ''),
          Program: String(b.program || b.Program || 'Campus to Confidence'),
          'Issued Date': issuedAt,
        },
      });

      vault.batches.unshift({
        id: `lms-${Date.now()}`,
        title: `LMS Auto-Issue: ${studentName}`,
        templateId,
        templateName: templateId,
        createdById: 'lms-api',
        createdByName: 'Megathil LMS / Mobile API',
        createdByEmail: 'api@megathil.com',
        createdAt: new Date().toISOString(),
        count: 1,
        syncedToSheet: false,
        records: [rec],
      });

      try {
        const sres = await pushToGoogleSheet(vault, [rec], undefined);
        if (sres.ok) {
          vault.batches[0].syncedToSheet = true;
          vault.batches[0].syncedAt = new Date().toISOString();
        }
      } catch {
        // ignore sheet sync errors in API response
      }
      await saveVault(vault);

      res.status(201).json({
        ok: true,
        certificateId: rec.id,
        verifyUrl: rec.verifyUrl,
        issuedAt: rec.issuedAt,
        publicFields: rec.publicFields,
        syncedToSheet: vault.batches[0].syncedToSheet,
      });
    })
  );

  apiRouter.get('/v1/certificates/:id', requireLmsApiKey, (req, res) => {
    const slug = slugifyId(String(req.params.id || ''));
    const vault = (req as express.Request & { authVault: VaultData }).authVault;
    for (const b of vault.batches) {
      const m = b.records.find((r) => r.slug === slug);
      if (m) {
        res.json({
          found: true,
          certificateId: m.id,
          status: m.status,
          templateId: m.templateId,
          issuedAt: m.issuedAt,
          verifyUrl: m.verifyUrl,
          publicFields: m.publicFields,
        });
        return;
      }
    }
    res.status(404).json({ found: false, error: 'Certificate not found.' });
  });

  // Mount under BOTH /api and /.netlify/functions/api for seamless local + Netlify routing
  app.use('/api', apiRouter);
  app.use('/.netlify/functions/api', apiRouter);

  return app;
}
