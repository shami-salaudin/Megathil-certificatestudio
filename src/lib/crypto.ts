import nacl from 'tweetnacl';
import type {
  EncryptedSecret,
  SignedCertificate,
  SignedPayload,
  SigningKeyBundle,
  StudentRow,
  VerificationResult,
} from '../types/cert';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function fromBase64Url(str: string): Uint8Array {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

export function utf8Encode(str: string): Uint8Array {
  return new TextEncoder().encode(str);
}

export function utf8Decode(bytes: Uint8Array): string {
  return new TextDecoder().decode(bytes);
}

export function slugifyId(id: string): string {
  return String(id ?? '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9._-]+/g, '_');
}

export function computeKeyId(publicKeyBytes: Uint8Array): string {
  // Deterministic 8-char hex fingerprint using FNV-1a double pass (works offline without SubtleCrypto)
  let h1 = 0x811c9dc5;
  let h2 = 0x811c9dc5;
  for (let i = 0; i < publicKeyBytes.length; i++) {
    h1 ^= publicKeyBytes[i];
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= publicKeyBytes[publicKeyBytes.length - 1 - i] ^ i;
    h2 = Math.imul(h2, 0x01000193);
  }
  return (
    (h1 >>> 0).toString(16).padStart(8, '0').slice(0, 4) +
    (h2 >>> 0).toString(16).padStart(8, '0').slice(0, 4)
  ).toUpperCase();
}

export function generateEd25519Bundle(issuerName = 'Megathil Endeavours'): SigningKeyBundle {
  const kp = nacl.sign.keyPair();
  return {
    keyId: computeKeyId(kp.publicKey),
    issuerName,
    publicKeyB64: toBase64Url(kp.publicKey),
    secretKeyB64: toBase64Url(kp.secretKey),
    createdAt: new Date().toISOString().slice(0, 10),
  };
}

export function generateRandomCode(length = 6): string {
  const buf = new Uint8Array(length);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(buf);
  } else {
    for (let i = 0; i < length; i++) buf[i] = Math.floor(Math.random() * 256);
  }
  let out = '';
  for (let i = 0; i < length; i++) {
    out += ALPHABET[buf[i] % ALPHABET.length];
  }
  return out;
}

export function generateCertificateId(prefix: string, index: number, suffixLen = 6): string {
  const seq = String(index + 1).padStart(4, '0');
  const cleanPrefix = prefix.trim().replace(/-+$/g, '') || 'MGT-2026';
  if (suffixLen <= 0) return `${cleanPrefix}-${seq}`;
  return `${cleanPrefix}-${seq}-${generateRandomCode(suffixLen)}`;
}

export function canonicalStringify(payload: SignedPayload): string {
  const sortedData: Record<string, string> = {};
  Object.keys(payload.d)
    .sort()
    .forEach((k) => {
      if (payload.d[k] !== undefined && payload.d[k] !== '') {
        sortedData[k] = String(payload.d[k]);
      }
    });
  return JSON.stringify({
    v: payload.v,
    id: payload.id,
    t: payload.t,
    iss: payload.iss,
    k: payload.k,
    d: sortedData,
  });
}

export function buildVerifyUrl(baseUrl: string, token: string): string {
  const clean = (baseUrl || 'https://verify-megathil.netlify.app/')
    .trim()
    .replace(/[?#].*$/, '')
    .replace(/\/+$/, '');
  return `${clean}/#p=${token}`;
}

export function signCertificateRecord(params: {
  row: StudentRow;
  templateId: string;
  issuedAt: string;
  allowedPublicFields: string[];
  keyBundle: SigningKeyBundle;
  baseUrl: string;
}): SignedCertificate {
  const { row, templateId, issuedAt, allowedPublicFields, keyBundle, baseUrl } = params;
  if (!keyBundle.secretKeyB64) {
    throw new Error('Signing key is locked. Unlock your private key with your passphrase first.');
  }
  const secretBytes = fromBase64Url(keyBundle.secretKeyB64);
  const id = String(row['Certificate ID'] || '').trim();
  if (!id) throw new Error('Row is missing Certificate ID.');

  const publicFields: Record<string, string> = {};
  const keys = allowedPublicFields.length ? allowedPublicFields : Object.keys(row);
  for (const field of keys) {
    if (field === 'Certificate ID') continue;
    const val = row[field];
    if (val != null && String(val).trim() !== '') {
      publicFields[field] = String(val).trim();
    }
  }

  const payload: SignedPayload = {
    v: 1,
    id,
    t: templateId,
    iss: issuedAt,
    k: keyBundle.keyId,
    d: publicFields,
  };

  const canonical = canonicalStringify(payload);
  const payloadBytes = utf8Encode(canonical);
  const sigBytes = nacl.sign.detached(payloadBytes, secretBytes);
  const token = `${toBase64Url(payloadBytes)}.${toBase64Url(sigBytes)}`;

  return {
    id,
    slug: slugifyId(id),
    row: { ...row, 'Certificate ID': id },
    publicFields,
    templateId,
    issuedAt,
    keyId: keyBundle.keyId,
    token,
    verifyUrl: buildVerifyUrl(baseUrl, token),
    signatureB64: toBase64Url(sigBytes),
    status: 'valid',
  };
}

export function extractTokenFromInput(input: string): string {
  const trimmed = (input || '').trim();
  if (!trimmed) return '';
  const hashMatch = trimmed.match(/[#&?]p=([A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+)/);
  if (hashMatch) return hashMatch[1];
  if (/^[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+$/.test(trimmed)) return trimmed;
  return '';
}

export function verifySignedToken(
  tokenOrUrl: string,
  publicKeyB64: string,
  expectedKeyId?: string,
  revokedSlugs?: Set<string>
): VerificationResult {
  const checkedAt = new Date().toLocaleString();
  const token = extractTokenFromInput(tokenOrUrl);
  if (!token) {
    return {
      valid: false,
      status: 'invalid_format',
      headline: 'Invalid QR token format',
      detail: 'Expected a signed Megathil QR URL (#p=...) or compact token string.',
      checkedAt,
    };
  }

  const parts = token.split('.');
  if (parts.length !== 2) {
    return {
      valid: false,
      status: 'invalid_format',
      headline: 'Malformed signature token',
      detail: 'The verification token is missing its payload or Ed25519 signature segment.',
      checkedAt,
    };
  }

  try {
    const payloadBytes = fromBase64Url(parts[0]);
    const sigBytes = fromBase64Url(parts[1]);
    const pubBytes = fromBase64Url(publicKeyB64);

    if (sigBytes.length !== 64 || pubBytes.length !== 32) {
      return {
        valid: false,
        status: 'invalid_format',
        headline: 'Invalid cryptographic key or signature size',
        detail: 'Ed25519 requires a 32-byte public key and 64-byte signature.',
        checkedAt,
      };
    }

    const parsed = JSON.parse(utf8Decode(payloadBytes)) as SignedPayload;
    const isSigValid = nacl.sign.detached.verify(payloadBytes, sigBytes, pubBytes);

    if (!isSigValid) {
      return {
        valid: false,
        status: 'tampered',
        headline: 'Signature verification failed — content tampered',
        detail:
          'The Ed25519 signature does not match this certificate data. At least one character in the payload or signature was altered.',
        payload: parsed,
        keyMatched: false,
        checkedAt,
      };
    }

    if (expectedKeyId && parsed.k && parsed.k !== expectedKeyId) {
      return {
        valid: false,
        status: 'wrong_key',
        headline: 'Unrecognized signing key ID',
        detail: `Signed with key ${parsed.k}, which does not match active issuer key ${expectedKeyId}.`,
        payload: parsed,
        keyMatched: false,
        checkedAt,
      };
    }

    const slug = slugifyId(parsed.id);
    if (revokedSlugs && revokedSlugs.has(slug)) {
      return {
        valid: false,
        status: 'revoked',
        headline: 'Certificate has been revoked',
        detail: `Signature is authentic, but Certificate ${parsed.id} was marked revoked in the Megathil review register.`,
        payload: parsed,
        keyMatched: true,
        revocationCheckedVia: 'local',
        checkedAt,
      };
    }

    return {
      valid: true,
      status: 'valid',
      headline: 'Cryptographically verified by Megathil',
      detail: `Ed25519 signature verified offline against issuer key ${parsed.k}. No tampering detected.`,
      payload: parsed,
      keyMatched: true,
      revocationCheckedVia: 'local',
      checkedAt,
    };
  } catch {
    return {
      valid: false,
      status: 'invalid_format',
      headline: 'Could not decode certificate payload',
      detail: 'The token data could not be parsed as valid UTF-8 JSON.',
      checkedAt,
    };
  }
}

export async function encryptSecretKey(
  secretKeyB64: string,
  passphrase: string
): Promise<EncryptedSecret> {
  if (!crypto?.subtle) {
    throw new Error('WebCrypto is required to encrypt keys with a passphrase.');
  }
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const baseKey = await crypto.subtle.importKey(
    'raw',
    utf8Encode(passphrase) as BufferSource,
    'PBKDF2',
    false,
    ['deriveKey']
  );
  const aesKey = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations: 120000, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt']
  );
  const cipher = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    aesKey,
    utf8Encode(secretKeyB64) as BufferSource
  );
  return {
    saltB64: toBase64Url(salt),
    ivB64: toBase64Url(iv),
    cipherB64: toBase64Url(new Uint8Array(cipher)),
  };
}

export async function decryptSecretKey(
  enc: EncryptedSecret,
  passphrase: string
): Promise<string> {
  if (!crypto?.subtle) {
    throw new Error('WebCrypto is required to decrypt keys.');
  }
  const salt = fromBase64Url(enc.saltB64);
  const iv = fromBase64Url(enc.ivB64);
  const cipher = fromBase64Url(enc.cipherB64);
  const baseKey = await crypto.subtle.importKey(
    'raw',
    utf8Encode(passphrase) as BufferSource,
    'PBKDF2',
    false,
    ['deriveKey']
  );
  const aesKey = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations: 120000, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt']
  );
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    aesKey,
    cipher as BufferSource
  );
  return utf8Decode(new Uint8Array(plain));
}

export function shardKeyForId(id: string): string {
  const s = slugifyId(id);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0').slice(0, 2);
}

export function isSensitiveColumnName(col: string): boolean {
  return /(phone|mobile|whatsapp|email|mail|aadhaar|aadhar|pan|dob|birth|address|mark|cgpa|gpa|score|password|secret|bank|upi)/i.test(
    col
  );
}
