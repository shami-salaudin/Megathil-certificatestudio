export type ElementType = 'text' | 'image' | 'shape' | 'line' | 'qr';

export interface CertBorder {
  style: 'none' | 'single' | 'double';
  color: string;
  w: number;
  inset: number;
  gap: number;
}

export interface CertShadow {
  blur: number;
  color?: string;
  ox?: number;
  oy?: number;
}

export interface CertElement {
  id: string;
  type: ElementType;
  label?: string;
  x: number; // Center X coordinate in template space (W=2000)
  y: number; // Center Y when va==='middle' or non-text; top Y when va==='top'
  w: number;
  h?: number;
  opacity?: number;
  rot?: number;
  hidden?: boolean;
  locked?: boolean;
  // Text
  text?: string;
  size?: number;
  font?: string;
  weight?: string;
  italic?: boolean;
  underline?: boolean;
  upper?: boolean;
  color?: string;
  align?: 'left' | 'center' | 'right' | 'justify';
  lh?: number;
  ls?: number;
  wrap?: boolean;
  va?: 'top' | 'middle';
  shadow?: CertShadow;
  // Image
  src?: string;
  fit?: 'contain' | 'cover' | 'stretch';
  flip?: boolean;
  tint?: string;
  radius?: number;
  bw?: number;
  bc?: string;
  // Shape
  kind?: 'rect' | 'ellipse';
  fill?: string;
  fill2?: string;
  grad?: boolean;
  gradAngle?: number;
  fillOn?: boolean;
  sw?: number;
  stroke?: string;
  // Line
  th?: number;
  dash?: 'solid' | 'dashed' | 'dotted';
  // QR
  qbg?: string;
  qstyle?: 'square' | 'round';
}

export interface CertTemplate {
  id: string;
  v: number;
  name: string;
  desc?: string;
  W: number;
  H: number;
  mmW: number;
  mmH: number;
  bgColor: string;
  bg: string | null;
  bg2?: string;
  bgAngle?: number;
  bgOp?: number;
  border: CertBorder;
  els: CertElement[];
  assets: Record<string, string>;
  fonts?: { name: string; data: string }[];
  n: number;
}

export type StudentRow = Record<string, string>;

export interface SignedPayload {
  v: 1;
  id: string;
  t: string;
  iss: string;
  k: string;
  d: Record<string, string>;
}

export interface SignedCertificate {
  id: string;
  slug: string;
  row: StudentRow;
  publicFields: Record<string, string>;
  templateId: string;
  issuedAt: string;
  token: string;
  pqSig?: string;
  sigAlg?: 'Ed25519+ML-DSA-65' | 'Ed25519';
  verifyUrl: string;
  status: 'valid' | 'revoked';
}

export type UserRole = 'admin' | 'manager';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  status: 'active' | 'pending' | 'disabled';
  createdAt: string;
}

export interface BatchSummary {
  id: string;
  title: string;
  templateId: string;
  templateName: string;
  createdByName: string;
  createdByEmail: string;
  createdAt: string;
  count: number;
  syncedToSheet: boolean;
  syncedAt?: string;
  records: SignedCertificate[];
}

export interface LmsApiKeyInfo {
  id: string;
  label: string;
  prefix: string;
  createdAt: string;
  lastUsedAt?: string;
}

export interface RetiredPublicKeyInfo {
  keyId: string;
  publicKeyB64: string;
  pqAlg?: string;
  pqPublicKeyB64?: string;
  createdAt: string;
  retiredAt: string;
}

export interface VaultSnapshotMeta {
  id: string;
  createdAt: string;
  reason: 'pre-rotate' | 'pre-pq-upgrade' | 'pre-restore' | 'pre-rollback' | 'pre-publish' | 'manual';
  recordCount: number;
  batchCount: number;
  activeKeyId: string;
  archivedKeyCount: number;
}

export interface RestoreDiffPreview {
  sourceLabel: string;
  backupCreatedAt: string;
  current: {
    recordCount: number;
    batchCount: number;
    templateCount: number;
    activeKeyId: string;
    archivedKeyCount: number;
  };
  incoming: {
    recordCount: number;
    batchCount: number;
    templateCount: number;
    activeKeyId: string;
    archivedKeyCount: number;
  };
  diff: {
    newRecords: number;
    matchingRecords: number;
    statusConflicts: number;
    templatesToAdd: number;
    archivedKeysToAdd: number;
    activeKeyChanged: boolean;
  };
}

export interface AdminConfigView {
  orgName: string;
  baseUrl: string;
  headline: string;
  footer: string;
  allowedPublicFields: string[];
  allowDownloads: boolean;
  sheetUrlConfigured: boolean;
  sheetApiUrlMask: string;
  netlifyConfigured: boolean;
  netlifySiteIdMask: string;
  keyId: string;
  publicKeyB64: string;
  pqAlg?: string;
  pqPublicKeyB64?: string;
  retiredPublicKeys?: RetiredPublicKeyInfo[];
  legacyRecordCount?: number;
  keyCreatedAt: string;
  webhookUrl: string;
}

export type QrMode = 'short' | 'embedded';

export interface SheetTabInfo {
  name: string;
  rows: number;
}

export interface SheetColumnMapping {
  studentName: string;
  department: string;
  year: string;
  program: string;
  certificateId: string;
  issuedDate: string;
  status: string;
}

export interface SheetRowItem {
  _rowNumber?: number;
  _dirty?: boolean;
  [col: string]: string | number | boolean | undefined;
}

export interface SheetDataPayload {
  tab: string;
  tabs: SheetTabInfo[];
  headers: string[];
  rows: SheetRowItem[];
}

export interface VerificationResult {
  valid: boolean;
  status: 'valid' | 'revoked' | 'tampered' | 'invalid_format' | 'wrong_key' | 'not_found';
  headline: string;
  detail: string;
  payload?: SignedPayload;
  signatureAlg?: 'Ed25519+ML-DSA-65' | 'Ed25519';
  pqVerified?: boolean;
  checkedAt: string;
}

export type WorkspaceTab = 'studio' | 'batch' | 'verify' | 'admin';

