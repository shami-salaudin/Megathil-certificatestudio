# Security Policy — Megathil CertSign Studio

Megathil Endeavours takes credential integrity and user privacy seriously. This document outlines our security model and how to report vulnerabilities.

---

## Security Architecture Summary

- **Asymmetric Certificate Signing:** Every certificate record is signed server-side using **Ed25519 detached signatures** (`tweetnacl`). Private keys never leave the server and are never exposed to browsers, Certificate Managers, or the public verification portal.
- **Role Separation:** Certificate Managers can design templates and generate signed batches without access to Admin secrets, Google Admin Keys, Netlify tokens, Ed25519 keys, or certificate revocation controls.
- **Credential Storage:** User PINs/passcodes are hashed with `scrypt` (16-byte random salt, 32-byte derived key) and verified via `crypto.timingSafeEqual`. LMS API keys are stored solely as SHA-256 hashes.
- **Session Management:** Stateless HMAC-SHA256 session tokens with a 12-hour expiration window; held in React memory inside the Studio client.
- **Data Minimization:** Only allowlisted public credential fields are included in standard verification payloads. Sensitive column names (phone, email, Aadhaar, PAN, DOB, bank/UPI, marks, CGPA) are excluded from public Sheet columns.
- **Hardened Public Portal Headers:** Exported Netlify sites ship with:
  - `X-Robots-Tag: noindex` (and `robots.txt` `Disallow: /`)
  - `Referrer-Policy: no-referrer`
  - `X-Content-Type-Options: nosniff`
  - `X-Frame-Options: DENY`
- **Overwrite Protection:** Batch synchronization pauses before overwriting existing Certificate IDs in Google Sheets whose public data differs.

---

## Secret Handling Rules

Never commit the following to Git:
- `.env` or environment variable exports
- `data/vault.json` (contains hashed users and private Ed25519 key)
- Google Apps Script `ADMIN_KEY`
- Netlify Personal Access Tokens
- Live `mgt_live_*` LMS API keys

---

## Reporting a Vulnerability

If you discover a security vulnerability, forgery vector, or privacy exposure, **do not open a public GitHub issue**.

Email **`contactus@megathil.com`** with:
1. Subject: `[Security] Megathil CertSign — <short summary>`
2. Steps to reproduce (or proof of concept)
3. Affected URL / Certificate ID (if applicable)

We aim to acknowledge reports promptly and coordinate a fix prior to public disclosure.
