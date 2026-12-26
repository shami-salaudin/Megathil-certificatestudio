# Security Policy — Megathil CertSign Studio

Megathil Endeavours takes credential integrity and privacy seriously. Because this repository may be viewed publicly, please read our security model and deployment guidance carefully.

---

## Cryptographic & Application Security Model

- **Asymmetric Signing:** Certificates are signed server-side using **Ed25519 detached signatures** (`tweetnacl`). Private signing keys never leave the server and are never exposed to browsers, Certificate Managers, or the public verification site.
- **Role Separation:** Certificate Managers can design templates and generate signed batches without access to Admin secrets, deployment tokens, signing keys, or certificate revocation controls.
- **Password / PIN & API Key Hashing:**
  - User passcodes/PINs are hashed with `scrypt` (16-byte random salt, 32-byte key) and verified via `crypto.timingSafeEqual`.
  - LMS/Mobile API keys (`mgt_live_*`) are stored solely as SHA-256 hashes.
- **Session Tokens:** Stateless HMAC-SHA256 tokens with a 12-hour TTL, stored only in browser memory inside Studio.
- **Data Minimization:** Standard batch signing allowlists public credential fields only. Sensitive columns (phone, email, Aadhaar, PAN, DOB, marks, CGPA, bank/UPI) are excluded from public Sheet columns.
- **Public Portal Hardening:** Exported static sites ship with:
  - `X-Robots-Tag: noindex` and `robots.txt` (`Disallow: /`)
  - `Referrer-Policy: no-referrer`
  - `X-Content-Type-Options: nosniff`
  - `X-Frame-Options: DENY`
- **Overwrite Protection:** Batch sync pauses before modifying existing Certificate IDs in Google Sheets with conflicting public data.

---

## Public Repository Hygiene Checklist

If you host this repository publicly on GitHub:

1. **Never commit runtime secrets or Vault files:** `.env`, `data/vault.json`, Google Apps Script `ADMIN_KEY`, Netlify Personal Access Tokens, `SESSION_SECRET`, `ADMIN_PASSCODE`, and `mgt_live_*` API keys must stay out of Git (`.gitignore` already excludes `.env*` and `data/`).
2. **Do not store real handwritten signature images in a public repo:** Anyone can download files placed inside `public/assets/cert/`. Replace or remove real signature images (`sign.png`) and upload them directly inside the private Studio template editor (which stores them in Vault / Google Sheets instead of public Git history).
3. **Keep private Studio URLs & deployment identifiers private:** Do not commit your internal Studio admin URL, Netlify Site UUID, or Apps Script `/exec` deployment URL in public documentation or issues.
4. **Understand what Ed25519 protects:** Even if someone copies visual assets or edits a PDF, they **cannot** forge a valid verification result on the official portal without the server's private Ed25519 key.

---

## Reporting a Vulnerability

If you discover a security vulnerability, forgery vector, or sensitive data exposure, **please do not open a public GitHub issue**.

Email **`contactus@megathil.com`** with:
1. Subject: `[Security] Megathil CertSign — <brief summary>`
2. Steps to reproduce or proof of concept
3. Affected URL or Certificate ID (if applicable)

We will review and respond promptly to coordinate a safe fix before public disclosure.
