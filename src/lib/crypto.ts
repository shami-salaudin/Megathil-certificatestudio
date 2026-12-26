export function slugifyId(id: string): string {
  return String(id ?? '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9._-]+/g, '_');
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

export function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function fromBase64Url(str: string): Uint8Array {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function utf8Encode(str: string): Uint8Array {
  return new TextEncoder().encode(str);
}

export function utf8Decode(bytes: Uint8Array): string {
  return new TextDecoder().decode(bytes);
}
