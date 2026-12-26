# Megathil CertSign Studio

Cryptographically signed digital certificate design, batch issuance, and instant public verification platform built for **Megathil Endeavours (OPC) Private Limited**.

- **Studio Workspace (Private):** `https://megathil-certificate.netlify.app/`
- **Public Verification Portal:** `https://verify-megathil.netlify.app/`
- **Support:** `contactus@megathil.com`

---

## Why This Exists

Issuing verifiable certificates should not require manual Photoshop edits, fragile mail-merges, unreadable QR codes, or sharing secret keys with every designer.

**Megathil CertSign Studio** separates credential authoring from public verification:

1. **Private Studio** — Role-based internal app (`Admin` & `Certificate Manager`) with a Canva-style drag-and-drop template editor, dynamic Excel roster import, server-side **Ed25519** signing, print-ready PDF/ZIP generation, and Google Sheet sync.
2. **Public Verification Portal** — Zero-login, ultra-fast static site on Netlify CDN (with live Google Sheet backup) featuring parallel CDN + live revocation checks, official PDF/PNG downloads, and one-click **Share on LinkedIn** (pre-filled post + Add to Profile).

---

## Key Capabilities

- **Canva-Style Template Studio:** 6 starter presets, drag/resize/snap canvas, Undo/Redo, arrow nudging, rich text formatting (`**bold**`, `^^italic^^`, `~~underline~~`), dynamic `{{placeholders}}`, and v1/v2 JSON import/export.
- **Crisp, Scannable QR Codes:** Short `?id=` verification links rendered with a 4-module ISO/IEC 18004 quiet zone and integer-pixel bitmaps (Version 4, 33×33, EC `M`) for instant phone camera scanning.
- **Server-Side Ed25519 Security:** Private signing keys never leave the server; Manager accounts sign batches without ever seeing signing keys, Netlify tokens, or Google Admin keys.
- **Excel Batch Issuance:** Download a dynamic **Example Excel** tailored to the active template, upload up to 2,000 rows, and export Individual PDFs ZIP, Combined Print PDF, and Signed Excel Register.
- **Google Sheet Sync (`Code.gs v5.2`):** Zero-loss compatibility with legacy 6-column sheets, overwrite protection, inline sheet editor, and instant revocation updates.
- **Sub-Second Verification:** Parallel static CDN shard (`index/<hex>.json`) + live Google Sheet lookup, local template caching, 450 ms font-ready cap, and background live revocation confirmation.
- **LinkedIn Growth Loop:** Built-in Share modal with editable pre-filled caption, post composer deep link, and LinkedIn Licenses & Certifications profile link.
- **LMS & Mobile API:** Key-authenticated REST endpoints (`/api/v1/certificates/issue`, `/api/v1/certificates/:id`) for automated course-completion issuance.

---

## Documentation

Browse the complete documentation inside [`/docs`](./docs/README.md):

| Document | Audience | Contents |
| --- | --- | --- |
| **[Documentation Index](./docs/README.md)** | Everyone | Full guide map & reading paths by role |
| **[Product Overview & PRD](./docs/product-overview.md)** | PM / Stakeholders | Vision, personas, RBAC matrix, scope, limits & roadmap |
| **[User & Operations Manual](./docs/user-guide.md)** | Admins & Managers | Setup, template design, Excel batches, Sheet editor & publishing |
| **[Verifier & Student Guide](./docs/verifier-guide.md)** | Students & Employers | QR/ID verification, statuses, downloads & LinkedIn sharing |
| **[Architecture & Data Model](./docs/architecture.md)** | Tech Leads & Engineers | Dual runtime, Vault schema, Ed25519 crypto, QR & CDN fast-path |
| **[API & Apps Script Reference](./docs/api-reference.md)** | Integrators & Devs | Studio/Admin/Public/LMS REST API & `Code.gs v5.2` protocol |
| **[Deployment & Ops Runbook](./docs/deployment-runbook.md)** | DevOps & Admins | Env vars, Netlify setup, Sheet upgrade, key rotation & troubleshooting |
| **[Security Policy](./SECURITY.md)** | Security Reviewers | Crypto model, headers, secret handling & disclosure |

---

## Quick Start (Local Development)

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

Local state is stored in `data/vault.json` (git-ignored). In production on Netlify, state automatically persists in **Netlify Blobs** (`megathil-vault`).

---

## Project Structure

```text
├── netlify.toml                  # Netlify build, esbuild functions, & /api redirects
├── netlify/functions/api.ts      # Serverless API handler (connectLambda + serverless-http)
├── server.ts                     # Local Express + Vite dev/prod entry point
├── server/app.ts                 # Shared API, Auth, Ed25519 signing, Vault & Code.gs v5.2
├── public/assets/cert/           # Default Megathil & partner visual assets
├── src/
│   ├── App.tsx                   # App shell, routing, auth state & error boundary
│   ├── components/               # AuthGate, Studio, BatchSign, Verify, Admin, SheetEditor
│   ├── lib/                      # crypto, renderer, megathilTemplates, netlifyExporter
│   └── types/cert.ts             # Shared TypeScript interfaces
└── docs/                         # Complete product, user, architecture, API & ops docs
```

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide Icons
- **Backend / Serverless:** Express 4, Netlify Functions (`serverless-http`), `@netlify/blobs`
- **Cryptography & Export:** `tweetnacl` (Ed25519), Node `crypto` (`scrypt`, HMAC-SHA256), `qrcode`, `jspdf`, `jszip`, `xlsx`
- **Registry Integration:** Google Sheets + Apps Script (`Code.gs v5.2`)

---

## Security & Support

- Never commit `.env`, API tokens, signing keys, or `data/vault.json`.
- See **[SECURITY.md](./SECURITY.md)** for full security architecture and vulnerability reporting.
- Questions or verification issues: **`contactus@megathil.com`**.
