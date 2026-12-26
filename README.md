# Megathil CertSign Studio

An end-to-end digital certificate design, cryptographic signing, batch issuance, and instant verification platform built by **Megathil Endeavours (OPC) Private Limited**.

- **Public Verification Portal:** `https://verify-megathil.netlify.app/`
- **Contact / Support:** `contactus@megathil.com`

---

## Overview

Issuing trustworthy certificates shouldn't require manual image editing, fragile mail-merges, unreadable QR codes, or sharing secret signing keys with every designer.

**Megathil CertSign Studio** separates internal authoring from public verification across two decoupled apps:

1. **Private Studio (Self-Hosted / Team Only)** — Role-based internal workspace (`Admin` & `Certificate Manager`) featuring a Canva-style drag-and-drop template editor, dynamic Excel roster import, server-side **Ed25519** signing, print-ready PDF/ZIP export, and Google Sheets synchronization.
2. **Public Verification Portal (Static CDN)** — Zero-login verification website hosted on Netlify CDN (with live Google Sheet backup), parallel CDN + live revocation checks, official PDF/PNG downloads, and one-click **Share on LinkedIn**.

---

## Features

- **Visual Template Studio:** 6 starter presets, drag/resize/snap canvas, Undo/Redo, arrow nudging, rich text (`**bold**`, `^^italic^^`, `~~underline~~`), dynamic `{{placeholders}}`, and v1/v2 JSON import/export.
- **Camera-Friendly QR Codes:** Short `?id=` verification links rendered with a 4-module ISO/IEC 18004 quiet zone and integer-pixel bitmaps (Version 4, 33×33, EC Level `M`).
- **Server-Side Ed25519 Signing:** Private signing keys stay strictly on the server; Certificate Managers sign batches without ever seeing signing keys, deployment tokens, or Admin secrets.
- **Batch Excel Issuance:** Auto-generated **Example Excel** tailored to the active template, up to 2,000 rows per batch, Individual PDFs ZIP, Combined Print PDF, and Signed Excel Register.
- **Google Sheet Sync (`Code.gs v5.2`):** Backward-compatible with legacy 6-column sheets, overwrite protection, inline sheet editor, and live revocation status.
- **Fast Verification Pipeline:** Parallel static CDN shard (`index/<hex>.json`) + live Google Sheet lookup, browser template caching, 450 ms font cap, and background live revocation confirmation.
- **LinkedIn Sharing Loop:** Pre-filled editable post caption, one-click LinkedIn composer link, and LinkedIn Licenses & Certifications profile deep link.
- **LMS & Mobile API:** Key-authenticated REST endpoints (`/api/v1/certificates/issue`, `/api/v1/certificates/:id`) for automated issuance.

---

## Documentation

Full documentation lives inside [`/docs`](./docs/README.md):

| Guide | Audience | Summary |
| --- | --- | --- |
| **[Documentation Index](./docs/README.md)** | Everyone | Reading paths by role |
| **[Product Overview](./docs/product-overview.md)** | PM / Stakeholders | Goals, personas, RBAC matrix, scope & roadmap |
| **[User & Operations Manual](./docs/user-guide.md)** | Admins & Managers | Studio editor, Excel batches, Sheet editor & publishing |
| **[Verifier & Student Guide](./docs/verifier-guide.md)** | Students & Employers | QR/ID verification, statuses, downloads & LinkedIn sharing |
| **[Architecture & Data Model](./docs/architecture.md)** | Engineers | Dual runtime, Vault schema, Ed25519 crypto & fast-path design |
| **[API & Apps Script Reference](./docs/api-reference.md)** | Integrators | REST API endpoints & `Code.gs v5.2` protocol |
| **[Self-Hosting & Deployment Guide](./docs/deployment-runbook.md)** | DevOps | Env vars, Netlify setup, Sheet upgrade & troubleshooting |
| **[Security Policy](./SECURITY.md)** | Security Reviewers | Threat model, secret hygiene & disclosure |

---

## Quick Start

**Prerequisites:** Node.js 20+ and npm.

```bash
# 1. Install dependencies
npm install

# 2. Configure optional environment variables (never commit .env)
cp .env.example .env

# 3. Run full-stack Express + Vite server on http://localhost:3000
npm run dev

# 4. Type-check & build for production
npm run lint
npm run build
```

Local state persists in `data/vault.json` (git-ignored). When deployed to Netlify, state persists in **Netlify Blobs** (`megathil-vault`).

---

## Notice for Public Forks / Deployments

Before publishing or forking this repository publicly:
- **Replace brand & signature assets:** Swap out the sample files in `public/assets/cert/` (especially any real handwritten signature image such as `sign.png` and partner logos) with your own assets—or upload signatures privately inside the Studio UI instead of committing them to Git.
- **Never commit secrets:** Keep `.env`, `data/vault.json`, Apps Script `ADMIN_KEY`, Netlify tokens, and `mgt_live_*` API keys strictly out of source control.
- **Review default templates:** Customize the starter template copy in `src/lib/megathilTemplates.ts` before issuing certificates for your organization.

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide Icons
- **Backend / Serverless:** Express 4, Netlify Functions (`serverless-http`), `@netlify/blobs`
- **Cryptography & Export:** `tweetnacl` (Ed25519), Node `crypto` (`scrypt`, HMAC-SHA256), `qrcode`, `jspdf`, `jszip`, `xlsx`
- **Registry Integration:** Google Sheets + Apps Script (`Code.gs v5.2`)

---

## License & Contact

All rights reserved by **Megathil Endeavours (OPC) Private Limited** unless a separate license file is added to this repository.

- Questions, verification help, or security reports: **`contactus@megathil.com`**
