# Product Requirements Document (PRD) & Executive Overview

[← Docs Index](./README.md) · [Next: User & Operations Manual →](./user-guide.md)

**Document Version:** 1.0  
**Last Updated:** December 26, 2026  
**Brand / Organization:** Megathil Endeavours (OPC) Private Limited  
**Support Contact (Public Portal):** `contactus@megathil.com`  
**Production Environments:**
- **Studio Workspace:** Self-hosted / private team deployment (`https://<your-studio-domain>`)
- **Public Verification Portal:** `https://verify-megathil.netlify.app/`

---

## 1. Executive Summary

**Megathil CertSign Studio** is an end-to-end digital credential design, cryptographic signing, batch issuance, and instant verification platform built for Megathil Endeavours and its partner colleges.

Before CertSign Studio, issuing certificates required manual graphic editing, fragile spreadsheet mail-merges, and email-based verification requests from employers. CertSign Studio unifies the entire lifecycle into two decoupled web applications:

1. **Private Studio (Self-Hosted)** — An access-controlled internal workspace where Admins and Certificate Managers design Canva-style certificate templates, upload Excel/CSV rosters, generate cryptographically signed PDFs/registers, edit Google Sheet records, and publish updates.
2. **Public Verification Portal (`verify-megathil.netlify.app`)** — A fast, zero-login static site hosted on Netlify CDN (with live Google Sheet backup) where students, employers, and recruiters verify credentials in milliseconds, download authentic PDF/PNG copies, and share verified achievements directly to LinkedIn.

---

## 2. Problem Statement & Product Goals

| Pain Point | Product Solution |
| --- | --- |
| Manual certificate design and JSON template editing are slow and error-prone. | Visual **New Template** creator with 6 starter presets and a Canva-style drag, resize, snap, undo/redo canvas editor. |
| Forged or altered PDF certificates undermine institutional credibility. | Server-side **Ed25519 detached signatures** bound to every Certificate ID and public field payload. |
| Dense QR codes fail to scan on student smartphones. | Short `?id=` verification URLs rendered with a **4-module ISO/IEC 18004 quiet zone**, crisp integer-pixel bitmaps, and Version 4 (33×33) EC `M` sizing. |
| Sharing signing keys with designers or staff creates security risk. | Role-based **Admin vs. Certificate Manager** access: signing happens strictly server-side; private keys never leave the server. |
| Unclear Excel upload formats cause batch errors. | Dynamic **Download Example Excel** generator (`.xlsx`) that automatically includes every `{{placeholder}}` in the active template. |
| Employer verification takes too long or depends on one slow server. | Parallel **static CDN shard + live Google Sheet** lookup with immediate banner rendering, local template caching, and background revocation confirmation. |
| Graduates rarely promote completed programs on LinkedIn. | Built-in **Share on LinkedIn** modal with pre-filled caption, one-click post composer link, and LinkedIn **Add to Profile** certification deep link. |

### Key Success Metrics (KPIs)
- **Verification Latency:** `< 200 ms` on static CDN fast-path (warm), `< 2.5 s` cold live Sheet lookup.
- **QR Scan Success Rate:** First-try mobile camera scan on standard printed A4 certificates.
- **Zero Key Leakage:** `0` private signing keys, Netlify tokens, or Google Admin Keys exposed to browsers or Manager roles.
- **Zero Data Loss:** Existing legacy Google Sheet records (6-column A–F layout) preserved without renumbering or accidental overwrites.
- **Batch Issuance Throughput:** Up to `2,000` student rows signed in a single batch call.

---

## 3. User Personas & Role Matrix

### Personas
1. **Studio Administrator (Admin):** Full control over system configuration, team access approvals, signing keys, Google Sheet synchronization, certificate revocation, Netlify deployments, and LMS API keys.
2. **Certificate Manager (Manager / Designer):** Staff member or designer who creates templates, uploads rosters, generates signed batches, and downloads PDF/Excel deliverables—without access to Admin secrets or revocation powers.
3. **Student / Graduate:** Scans the QR code or opens their verification link, confirms validity, downloads official PDF/PNG, prints, and shares to LinkedIn.
4. **Employer / Recruiter:** Verifies authenticity by Certificate ID, URL, or camera QR scan without creating an account.
5. **External LMS / Mobile App:** Automated system calling `/api/v1/certificates/issue` and `/api/v1/certificates/:id` using a scoped `x-api-key`.

### Role-Based Access Control (RBAC) Matrix

| Capability | Public Visitor | Certificate Manager | Administrator | LMS API (`x-api-key`) |
| --- | :---: | :---: | :---: | :---: |
| Verify certificate by ID / URL / QR | Yes | Yes | Yes | Yes (`GET /api/v1/...`) |
| Download verified PDF / PNG & Share to LinkedIn | Yes* | Yes | Yes | Metadata/URL only |
| Design, edit, import/export, delete custom templates | — | Yes | Yes | — |
| Upload Excel/CSV & download Example Excel | — | Yes | Yes | — |
| Generate & sign batches (server-side Ed25519) | — | Yes | Yes | Yes (1 cert/call) |
| View/download own batches (PDF ZIP, print PDF, Excel) | — | Own only | All batches | — |
| Cancel / remove pending batch from Studio queue | — | Own only | All batches | — |
| Test Verify tab & Simulate Tamper Check | — | — | Yes | — |
| Revoke / Restore certificate status | — | — | Yes | — |
| Configure Google Sheet, Netlify & Org settings | — | — | Yes | — |
| Sync, import & inline-edit Google Sheet tabs | — | — | Yes | — |
| Download Netlify ZIP / Auto-Deploy to Netlify | — | — | Yes | — |
| Approve, disable, reset PIN, or remove Managers | — | — | Yes | — |
| View Ed25519 Public Key / Rotate Keypair | — | — | Yes | — |
| Create / revoke LMS & Mobile App API keys | — | — | Yes | — |

*\*When `allowDownloads` is enabled in server config (enabled by default).*

---

## 4. Product Scope & Core Features

### 4.1 Authentication & Access Gate
- First-run **Set Admin Passcode** wizard (no email required; minimum 4 characters).
- Optional `ADMIN_PASSCODE` environment variable bypasses interactive first-run setup.
- **Admin Sign-In:** Passcode-only unlock.
- **Manager Sign-In & Request Access:** Username/email + personal PIN (4–16 alphanumeric characters on self-signup). New requests enter `pending` status until Admin approves.
- Signed stateless **HMAC-SHA256 session tokens** with 12-hour expiry.

### 4.2 Studio — Visual Template Designer
- **4 Built-in Templates:** `Megathil Standard` (editable partner layout), `Royal Gold`, `Modern Navy`, and `Blank`.
- **New Template Creator Modal** with 6 presets: Upload Your Background, Blank Landscape (A4), Blank Portrait (A4), Classic Gold Frame, Modern Navy Accent, Megathil Standard.
- **Canvas Editor:** Click-to-select, drag-to-move, corner/edge resize handles, smart center/edge **snap guides**, Undo/Redo stack, arrow-key nudging, `Ctrl+D` duplicate, Lock/Unlock layers, Center H/V, zoom (`Fit` / `75%` / `100%` / `150%`), drag-and-drop image upload.
- **Elements:** Rich text (`**bold**`, `^^italic^^`, `~~underline~~`, auto-fit, shadows, `{{placeholders}}`), Images, Shapes, Divider Lines, Decorative SVGs (seal, divider, corner, stars), and crisp **Verification QR** element.
- **JSON Import / Export:** Native v2 templates + automatic legacy v1 `.certdesign.json` migration. Custom templates can be deleted; built-ins are protected.

### 4.3 Batch & Sign Workspace
- Excel/CSV upload (`.xlsx`, `.xls`, `.csv`), **Load Sample 6**, dynamic **Download Example Excel**, and expected column preview.
- Configurable Batch Name, ID Prefix (`MGT-2026`), Anti-Guess Random Code (`6` chars recommended), Issued Date, QR Scan Density (`short` recommended vs. `embedded`), and Auto-sync toggle.
- Overwrite protection on conflicting Certificate IDs; deliverables include Individual PDFs ZIP, Combined Print PDF, and Signed Excel Register.

### 4.4 Admin Console
Five dedicated sub-sections: **Google Sheet & Netlify**, **Sync & Edit Sheet**, **Team Access (Managers)**, **Ed25519 Key Vault**, and **LMS & Mobile App API**.

### 4.5 Public Verification Portal (`verify-megathil.netlify.app`)
Logo-only minimal header, concise safety indicator, `contactus@megathil.com`, single lookup bar + optional camera QR scanner, parallel CDN shard + live Sheet verification pipeline, PDF/PNG/Print/Copy Link actions, and the **Share on LinkedIn** modal & toast.

---

## 5. Non-Functional Requirements

| Category | Implementation |
| --- | --- |
| **Security** | Server-side Ed25519 signing; `scrypt` + salt + `timingSafeEqual` PINs; HMAC-SHA256 12h sessions; SHA-256 hashed LMS keys; `noindex` & `X-Frame-Options: DENY` headers. |
| **Privacy** | Allowlisted public fields (`allowedPublicFields`); sensitive columns excluded from public Sheet fields. |
| **Portability** | Dual runtime: local Express (`data/vault.json`) and Netlify Functions (`@netlify/blobs`). |
| **Payload Limits** | `15 MB` Express JSON limit; `DEFLATE` level 9 ZIP compression to stay safely inside Netlify's `6 MB` serverless request cap. |
| **Accessibility** | Responsive desktop/mobile UI, semantic HTML/ARIA roles, keyboard `Escape` modal dismissal. |

---

## 6. Known Limitations & Technical Debt

1. Deleting a custom template removes it from Studio Vault, not from existing rows in Google Sheet `Templates` tab.
2. Cancelling/removing a batch deletes it from Studio Vault only; synced Google Sheet rows stay untouched to prevent accidental live revocation.
3. In-page **Scan QR** requires `BarcodeDetector` (Chrome/Edge/Android); iOS Safari users scan using the native Camera app.
4. Newly issued batches verify immediately via Google Sheets; ultra-fast CDN shard caching kicks in after running **Auto-Deploy to Netlify** (or ZIP drop).
5. Rotating the Ed25519 keypair invalidates signatures created by the previous key against the updated verifier.
6. Audit log entries are stored in Google Sheet `AuditLog` tab rather than a dedicated Studio UI view.
7. Auth tokens stay in React memory (tab refresh locks Studio again for shared-PC safety).
8. The default built-in `megathil` template includes sample institutional program text/dates; customize or create a new template for each cohort.

---

## 7. Recommended Roadmap

- **Short-Term:** Multi-key verification ring (`trustedKeys[]`), optional "Remember for 12h" toggle, bulk email/WhatsApp dispatch sheet export, and `jsQR` fallback for Safari/iOS camera scanning.
- **Medium-Term:** White-label partner branding/domains, verification scan & LinkedIn share analytics, automated CI webhook shard rebuilds, and template-scoped Manager permissions.

---

[← Docs Index](./README.md) · [Next: User & Operations Manual →](./user-guide.md)
