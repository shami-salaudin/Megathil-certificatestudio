export type ElementType = 'text' | 'rect' | 'line' | 'ornament' | 'qr' | 'image';

export type OrnamentKind = 'corners' | 'seal' | 'divider';

export interface CertElement {
  id: string;
  type: ElementType;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  hidden?: boolean;
  locked?: boolean;
  opacity?: number;
  // Text properties
  text?: string;
  font?: string;
  size?: number;
  color?: string;
  align?: 'left' | 'center' | 'right';
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  lineHeight?: number;
  letterSpacing?: number;
  // Shape / border properties
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  radius?: number;
  // Ornament properties
  ornament?: OrnamentKind;
  // Image properties (data URL)
  src?: string;
  // QR properties
  qrDark?: string;
  qrLight?: string;
}

export interface CertTemplate {
  id: string;
  name: string;
  description: string;
  mmW: number;
  mmH: number;
  pxW: number;
  pxH: number;
  bg: string;
  elements: CertElement[];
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
  keyId: string;
  token: string;
  verifyUrl: string;
  signatureB64: string;
  status: 'valid' | 'revoked';
}

export interface EncryptedSecret {
  saltB64: string;
  ivB64: string;
  cipherB64: string;
}

export interface SigningKeyBundle {
  keyId: string;
  issuerName: string;
  publicKeyB64: string;
  secretKeyB64: string | null;
  encryptedSecret?: EncryptedSecret;
  createdAt: string;
}

export interface SiteConfig {
  orgName: string;
  baseUrl: string;
  sheetApiUrl: string;
  adminKey: string;
  allowedPublicFields: string[];
  allowDownloads: boolean;
  headline: string;
  footer: string;
}

export type VerifyStatus = 'valid' | 'revoked' | 'tampered' | 'invalid_format' | 'wrong_key';

export interface VerificationResult {
  valid: boolean;
  status: VerifyStatus;
  headline: string;
  detail: string;
  payload?: SignedPayload;
  keyMatched?: boolean;
  revocationCheckedVia?: 'sheet' | 'static' | 'local';
  checkedAt: string;
}

export type WorkspaceTab = 'studio' | 'batch' | 'verify' | 'deploy';
