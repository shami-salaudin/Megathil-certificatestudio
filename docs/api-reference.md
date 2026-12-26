# REST API & Google Apps Script Reference

[← Architecture](./architecture.md) · [Docs Index](./README.md) · [Next: Deployment Runbook →](./deployment-runbook.md)

**Base Paths:** `/api/...` (local & redirected prod) · `/.netlify/functions/api/...` (direct Netlify Function)  
**Auth Headers:** `Authorization: Bearer <hmac_token>` (Studio/Admin) · `x-api-key: mgt_live_<key>` (LMS/Mobile)  
**JSON Body Limit:** `15 MB`

---

## 1. Health & Authentication

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public | `{ ok: true, storage: "netlify-blobs" \| "local-disk" }` |
| `GET` | `/api/auth/status` | Public | `{ hasAdmin, envAdminConfigured, storage }` (`503` if serverless storage missing & no `ADMIN_PASSCODE`). |
| `POST` | `/api/auth/claim-admin` | Public* | First-run setup `{ pin, name?, email? }`. `403` once Admin or `ADMIN_PASSCODE` exists. |
| `POST` | `/api/auth/manager-signup` | Public | Creates `pending` manager `{ name, identifier, pin }` (4–16 alphanumeric PIN). |
| `POST` | `/api/auth/login` | Public | Admin `{ role: "admin", pin }` or Manager `{ role: "manager", identifier, pin }`. Returns `{ token, user }`. |
| `GET` | `/api/auth/me` | `requireAuth` | Returns sanitized `{ user }`. |

*\*Available only when zero active Admins exist and `ADMIN_PASSCODE` is unset.*

---

## 2. Studio Workspace (Admin & Manager)

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/site/public-settings` | `requireAuth` | Non-secret site branding & download settings. |
| `GET` | `/api/templates` | `requireAuth` | Saved custom/modified v2 templates. |
| `POST` | `/api/templates` | `requireAuth` | Upserts `{ template }` and best-effort pushes to Google Sheet `Templates`. |
| `DELETE` | `/api/templates/:id` | `requireAuth` | Deletes template from Vault. |
| `GET` | `/api/batches` | `requireAuth` | Admins see all batches; Managers see only their own. |
| `POST` | `/api/batches/sign` | `requireAuth` | Signs 1–2,000 rows with Ed25519, saves batch, optionally syncs to Sheet. |
| `DELETE` | `/api/batches/:id` | `requireAuth` | Removes batch from Vault (Admin or batch owner). |

---

## 3. Public Verification

### `POST /api/public/verify`
Body: `{ "query": "<Certificate ID | ?id= URL | #p= token URL | raw token>" }`  
Returns: `{ valid, status, headline, detail, payload?, checkedAt }`.  
Status values: `valid` | `revoked` | `tampered` | `invalid_format` | `wrong_key` | `not_found`.

---

## 4. Admin-Only Endpoints (`requireAdmin`)

| Area | Method | Path | Purpose |
| --- | --- | --- | --- |
| Config | `GET` | `/api/admin/config` | Masked config + public key metadata (never raw secrets). |
| Config | `PUT` | `/api/admin/config` | Updates settings; normalizes `netlifySiteId`; blanks preserve saved secrets. |
| Keys | `POST` | `/api/admin/keys/rotate` | Rotates Ed25519 keypair on server. |
| Script | `GET` | `/api/admin/apps-script` | Generates personalized `Code.gs v5.2` with active `TRUSTED_PUBLIC_KEY`. |
| Team | `GET` | `/api/admin/managers` | Lists sanitized Managers. |
| Team | `POST` | `/api/admin/managers` | Creates active Manager `{ name, identifier/email, pin }`. |
| Team | `PATCH` | `/api/admin/managers/:id` | Approves/disables `{ status }` and/or resets `{ pin }`. |
| Team | `DELETE` | `/api/admin/managers/:id` | Deletes Manager account. |
| Sheet | `POST` | `/api/admin/sheet/ping` | Tests Apps Script connectivity. |
| Sheet | `POST` | `/api/admin/sheet/tabs` | Lists non-protected sheet tabs. |
| Sheet | `POST` | `/api/admin/sheet/pull` | Reads headers & rows for `{ tab }`. |
| Sheet | `POST` | `/api/admin/sheet/import-to-vault` | Imports legacy Sheet rows preserving IDs; optional trailing verify/token columns. |
| Sheet | `POST` | `/api/admin/sheet/save-edits` | Upserts dirty/new rows, signs missing tokens, deletes specified rows. |
| Sheet | `POST` | `/api/admin/batches/:id/publish-sheet` | Pushes batch + template (`{ overwrite }`) with duplicate protection. |
| Status | `POST` | `/api/admin/certificates/:id/status` | Updates `{ status: "valid" \| "revoked" }` in Vault & Sheet. |
| Netlify | `POST` | `/api/admin/netlify/ping` | Validates Netlify Site ID/domain & PAT via Netlify API. |
| Netlify | `GET` | `/api/admin/netlify-export-bundle` | Deduplicated `{ site, publicKeyB64, records }` for ZIP export. |
| Netlify | `POST` | `/api/admin/netlify-deploy-zip` | Uploads base64 ZIP to Netlify site deploys API. |
| LMS | `GET` | `/api/admin/lms-keys` | Lists key metadata (never hashes). |
| LMS | `POST` | `/api/admin/lms-keys` | Creates key (`mgt_live_*`); plaintext shown **once**. |
| LMS | `DELETE` | `/api/admin/lms-keys/:id` | Revokes LMS key. |

---

## 5. External LMS & Mobile API (`/api/v1/*`)

Requires header: `x-api-key: mgt_live_<key>`

```bash
# Issue a signed certificate
curl -X POST https://megathil-certificate.netlify.app/api/v1/certificates/issue \
  -H "Content-Type: application/json" \
  -H "x-api-key: mgt_live_YOUR_KEY" \
  -d '{
    "studentName": "Aarav Karthik",
    "department": "B.E. Computer Science",
    "year": "2026",
    "program": "Campus to Confidence",
    "templateId": "megathil"
  }'

# Check certificate status
curl https://megathil-certificate.netlify.app/api/v1/certificates/MGT-LMS-0004-9P4R7K \
  -H "x-api-key: mgt_live_YOUR_KEY"
```

---

## 6. Google Apps Script (`Code.gs v5.2`)

### Tabs
- `Certificates` — `Slug`, `Certificate ID`, `Student Name`, `Department`, `Year`, `Program`, `Status`, `Template`, `Issued At`, `Verify URL`, `Public JSON`, `Signature Token`, `Updated At` *(backward-compatible with legacy 6-col sheets)*.
- `Templates` *(protected)* — `Key`, `Part`, `Data` (45,000-char chunks).
- `Config` *(protected)* — `Key`, `Value` (`site` JSON).
- `AuditLog` *(protected)* — `Timestamp`, `Action`, `Summary`.

### `doGet` Actions (Public)
- `?action=verify&id=<id>` — Live uncached record lookup including `status`.
- `?action=revocations` — Revoked slugs (cached 180s).
- `?action=template&t=<id>` — Reassembles chunked template JSON.
- `?action=config` — Site config + `TRUSTED_PUBLIC_KEY` (cached 6h).

### `doPost` Actions (`key === ADMIN_KEY`, `LockService` 30s, `text/plain;charset=utf-8`)
`ping` · `list_tabs` · `read_sheet` · `sync_edit` · `save_templates` · `publish` · `status`.

---

[← Architecture](./architecture.md) · [Docs Index](./README.md) · [Next: Deployment Runbook →](./deployment-runbook.md)
