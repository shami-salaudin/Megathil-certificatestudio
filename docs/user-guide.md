# User & Operations Manual (Admins & Managers)

[← Product Overview](./product-overview.md) · [Docs Index](./README.md) · [Next: Verifier Guide →](./verifier-guide.md)

**Audience:** Studio Administrators and Certificate Managers / Designers  
**Studio URL:** Your private Studio deployment (`https://<your-studio-domain>`)  
**Public Verify Site:** `https://verify-megathil.netlify.app/`

---

## 1. Getting Started & Signing In

### First-Time Setup (Admin Only)
When no Admin passcode exists in storage (and `ADMIN_PASSCODE` is not set as an environment variable), the login screen automatically opens **Set Admin Passcode**:
1. Enter a private **Passcode** (minimum 4 characters). Use the eye icon to verify your typing.
2. Re-enter it in **Confirm Passcode**.
3. Click **Save Passcode & Enter**. No email address is required.

> **Important:** Keep your passcode safe. If you forget it and cannot access storage, your hosting administrator can set the `ADMIN_PASSCODE` environment variable in Netlify and redeploy.

### Signing In Later
The **Unlock Studio** screen has three tabs:
- **Admin:** Enter your Admin passcode and click **Unlock Studio**. You see **Studio**, **Batch & Sign**, **Verify Portal**, and **Admin**.
- **Manager:** Enter your assigned **Username or Email** and **Personal PIN**, then click **Sign In**. You see **Studio** and **Batch & Downloads**.
- **Request:** New team members can fill in **Display Name**, **Username or Email**, and a **Personal PIN** (4–16 letters or numbers), then click **Send Request**. An Admin must approve the request before sign-in works.

> **Tip:** Refreshing the browser tab signs you out automatically for security on shared computers. Save your template before refreshing.

---

## 2. Studio — Designing Certificate Templates

The **Studio** tab is a drag-and-drop visual designer similar to Canva.

### Choosing or Creating a Template
- **Switch Templates:** Click any template in the template bar (`Megathil Standard`, `Royal Gold`, `Modern Navy`, `Blank`, or your saved custom templates).
- **Create a New Template:** Click **+ New Template** to choose from 6 starter presets:
  1. **Upload Your Background** — Upload a clean PNG/JPG exported from Canva, Figma, or Photoshop.
  2. **Blank Landscape (A4)** — `297 × 210 mm` horizontal canvas.
  3. **Blank Portrait (A4)** — `210 × 297 mm` vertical canvas.
  4. **Classic Gold Frame** — Double gold border with serif typography.
  5. **Modern Navy Accent** — Modern vertical band layout.
  6. **Megathil Standard** — Ready institutional layout with logos, citation, signature, and QR.
- **Delete a Custom Template:** Built-in templates are protected. Custom templates can be deleted with confirmation.
- **Import / Export JSON:** Export designs as `.json` backups or import v2 templates (legacy v1 `.certdesign.json` files auto-convert).

### Editing Elements on the Canvas
- **Select & Move:** Click and drag elements. Smart purple dashed **snap guides** align to center or edges.
- **Resize:** Drag white corner handles (or left/right handles on text boxes and lines).
- **Drag & Drop Images:** Drop PNG/JPG/SVG logos or signatures directly onto the canvas.
- **Shortcuts:** Arrow keys to nudge, `Ctrl + D` / `Cmd + D` to duplicate, Undo/Redo buttons in the toolbar.
- **Zoom & Layers:** Switch between `Fit`, `75%`, `100%`, `150%`; hide/show, Lock/Unlock, reorder, delete, or Center H/V.

### Dynamic Placeholders & Text Formatting
- Placeholders: `{{Student Name}}`, `{{Department}}`, `{{Year}}`, `{{Program}}`, `{{Issued Date}}`, `{{Certificate ID}}` (plus any custom `{{Column Name}}` you add—automatically picked up by **Download Example Excel**).
- Inline formatting: `**bold**`, `^^italic^^`, `~~underline~~`.

### Crisp QR Code Guidelines
- Keep **QR Scan Density** set to **Clean & Scannable QR (`?id=` + Full Ed25519 Verification)** (default).
- Short `?id=` URLs generate clean **33×33 (Version 4, Error Correction M)** QR codes that scan on the first try.
- Keep QR width `>= 140 px` (`170–230 px` recommended) with light background (`#ffffff`) and dark foreground (`#000000`). The renderer adds an ISO 4-module quiet zone automatically.

### Saving Templates
Click **Save** in Studio to persist to Vault and automatically sync to the Google Sheet `Templates` tab.

---

## 3. Batch & Sign — Uploading Rosters & Generating Certificates

1. Click **Download Example Excel** (`example-roster-<template>.xlsx`) — includes 6 sample rows and every column required by the active template.
2. Replace sample rows with your real roster (up to **2,000 rows**). Leave `Certificate ID` blank to auto-generate. Avoid unnecessary sensitive columns (phone, Aadhaar, PAN, DOB, bank/UPI).
3. Click **Upload Excel / CSV** (or **Load Sample 6** for a test).
4. Configure **Batch Name**, **ID Prefix** (`MGT-2026`), **Anti-Guess Random Code** (`6 chars` recommended), **Issued Date**, **QR Scan Density** (`short` recommended), and **Auto-sync to Google Sheet**.
5. Click **Generate Certificates (N)** to sign on the server with Ed25519 and sync to Google Sheets.
6. Download deliverables from **Recent Batches**:
   - **Individual PDFs ZIP** — 1 file per student.
   - **Combined Print PDF** — multi-page print deck.
   - **Signed Excel Register** — IDs, public fields, status, issued date, and verify URLs.
7. **Cancel / Remove Batch:** Click the trash icon and confirm **Remove / Keep**. (Synced records in Google Sheets are never deleted by this action.)

---

## 4. Verify Portal (Admin Preview & Revocation)

Test any Certificate ID, URL, or **Quick test student** chip, click **Simulate Tamper Check** to verify signature-tamper detection, and click **Revoke Certificate / Restore Valid Status** to update live status in both Vault and Google Sheets.

---

## 5. Admin Console

- **Google Sheet & Netlify:** Save Organization Name, Public Verify URL, Apps Script URL & Admin Key, and Netlify Site ID/domain & Personal Access Token. Test connections with **Test Google Sheet** and **Test Netlify**. Publish pending batches (with overwrite protection), cancel/remove queued batches, **Download Netlify ZIP**, **Auto-Deploy to Netlify**, and **Copy Code.gs**.
- **Sync & Edit Sheet:** Pull existing tabs (protected tabs `Config`, `Templates`, `AuditLog` are hidden), auto-map columns, import legacy records with original IDs intact (optionally appending trailing Verify URL & token columns), inline-edit cells, add/delete rows, and **Save & Sync Sheet**.
- **Team Access (Managers):** Add Managers directly, approve `pending` self-signups, reset PINs, disable, or delete accounts.
- **Ed25519 Key Vault:** View active Key ID, creation date, and public verification key, or rotate the Ed25519 keypair.
- **LMS & Mobile App API:** Issue/revoke `mgt_live_*` keys (shown once), copy JS integration snippets, and run **Test Live LMS Issue**.

---

## 6. Recommended Day-to-Day Workflow

1. **Design / Confirm Template** in **Studio** → **Save**.
2. **Download Example Excel** in **Batch & Sign** → fill students → **Upload Excel / CSV**.
3. **Generate Certificates** (auto-syncs live to Google Sheet).
4. **Download Deliverables** (Individual PDFs ZIP, Combined Print PDF, Signed Excel Register).
5. Run **Admin → Auto-Deploy to Netlify** so new batches also hit the ultra-fast CDN shard cache.

---

[← Product Overview](./product-overview.md) · [Docs Index](./README.md) · [Next: Verifier Guide →](./verifier-guide.md)
