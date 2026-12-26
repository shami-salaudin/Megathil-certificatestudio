# Deployment, Configuration & Operations Runbook

[← API Reference](./api-reference.md) · [Docs Index](./README.md) · [Security Policy →](../SECURITY.md)

**Studio Site:** `https://<your-studio-domain>` (Netlify Functions + Blobs)  
**Public Verification Site:** `https://<your-verify-domain>` (Separate static Netlify site, e.g. `verify-megathil.netlify.app`)

---

## 1. Environment Variables

Configure in **Netlify → Site configuration → Environment variables** (or local `.env`, never committed):

| Variable | Required? | Purpose |
| --- | :---: | --- |
| `ADMIN_PASSCODE` | Optional* | Master Admin passcode (bypasses first-run setup). |
| `SESSION_SECRET` | Recommended | HMAC-SHA256 secret for 12-hour sessions. |
| `GOOGLE_SCRIPT_URL` | Optional | Default Apps Script Web App `/exec` URL. |
| `GOOGLE_ADMIN_KEY` | Optional | Matches `ADMIN_KEY` in `Code.gs v5.2`. |
| `NETLIFY_AUTH_TOKEN` | Optional | Netlify Personal Access Token for Auto-Deploy. |
| `NETLIFY_SITE_ID` | Optional | Site UUID or domain (`verify-megathil.netlify.app`) of the **public verify** site. |
| `PORTAL_BASE_URL` | Optional | Defaults to `https://verify-megathil.netlify.app/`. |

---

## 2. Local Development

```bash
npm install
cp .env.example .env
npm run dev      # Express + Vite on http://localhost:3000
npm run lint     # tsc --noEmit
npm run build    # Vite production build
```
Local data persists in `data/vault.json` (git-ignored). Verify `GET /api/health` → `{"ok":true,"storage":"local-disk"}`.

---

## 3. Deploying Studio to Netlify

`netlify.toml` handles build (`npm run build`), publish (`dist`), esbuild bundling (`netlify/functions`), and `/api/*` → `/.netlify/functions/api/:splat` redirects.

1. Push updates to GitHub.
2. Connect repo to your private Studio Netlify site with Netlify Functions enabled.
3. Add environment variables (`ADMIN_PASSCODE` and `SESSION_SECRET` recommended).
4. Verify `GET /api/health` returns `{"ok":true,"storage":"netlify-blobs"}`.

---

## 4. Upgrading Google Sheet (`Code.gs v5.2`, Zero Data Loss)

1. Studio **Admin → Google Sheet & Netlify** → **Copy Code.gs**.
2. Google Sheet → **Extensions → Apps Script** → paste into `Code.gs`.
3. Set `var ADMIN_KEY = 'YOUR-LONG-RANDOM-SECRET';` and confirm `TRUSTED_PUBLIC_KEY`.
4. **Save** → **Deploy → Manage deployments → Edit (pencil)** → **Version: New version** → Execute as **Me**, access **Anyone** → **Deploy** (preserves exact `/exec` URL).
5. Save URL + Admin Key in Studio Admin and click **Test Google Sheet**.
6. *(First time on legacy sheet)* **Admin → Sync & Edit Sheet** → **Connect & Pull Existing Sheet** → **Import "Certificates" into Studio**.

---

## 5. Deploying the Public Verification Portal

- **Auto-Deploy:** Create a Netlify Personal Access Token, save Site ID (UUID or `verify-megathil.netlify.app`) + Token in Admin, click **Test Netlify**, then **Auto-Deploy to Netlify**.
- **Manual ZIP Fallback:** Click **Download Netlify ZIP** and drag `verification-website.zip` into the **verify-megathil** Netlify Deploys screen.

---

## 6. Ed25519 Key Rotation

1. Back up active batches.
2. **Admin → Ed25519 Key Vault** → **Rotate Ed25519 Keypair**.
3. Immediately **Copy Code.gs** and re-deploy a **New version** in Apps Script.
4. Immediately run **Auto-Deploy to Netlify** (or upload new ZIP).
5. Note: Certificates signed under the previous key will fail verification against the updated single-key verifier.

---

## 7. Troubleshooting Matrix

| Symptom / Error | Cause | Fix |
| --- | --- | --- |
| `ENOENT ... mkdir '/var/task/data'` | Attempted local disk write inside read-only Lambda. | Push latest `server/app.ts` & `netlify/functions/api.ts` so Netlify Blobs binds via `connectLambda`. |
| `... strong consistency ... 'uncachedEdgeURL'` | Strong consistency requested without `uncachedEdgeURL`. | Fixed in `getBlobsStore()` (conditional strong consistency). Push & redeploy. |
| Still shows **Set Admin Passcode** | Netlify didn't redeploy after adding `ADMIN_PASSCODE`, or typo in name. | Verify exact key `ADMIN_PASSCODE` and **Clear cache and deploy site**. |
| Auto-Deploy **HTTP 413** | ZIP base64 exceeded 6 MB serverless cap. | Latest code uses `DEFLATE` level 9 & omits duplicate logo. Compress large custom background PNGs to JPG or use ZIP drop. |
| Auto-Deploy **401** / **404** | Expired PAT or wrong Site ID. | Regenerate token in Netlify; enter Site UUID or `verify-megathil.netlify.app`. |
| Slow verification (~8–12 s) | Outdated exported `index.html` running sequential Sheet calls. | Push Studio update, then re-run **Auto-Deploy to Netlify** / ZIP drop. |
| `Invalid admin key` | Mismatch with `var ADMIN_KEY` in Apps Script. | Align keys, save `Code.gs`, deploy as **New version**. |
| `Overwrite Protection Triggered` | Duplicate Certificate ID has modified data in Sheet. | Confirm overwrite only if intentional, or pick a new ID prefix. |
| Dense unreadable QR code | Exported with `embedded` (`#p=`) mode. | Switch to **Clean & Scannable QR (`?id=`)** and width `>= 170 px`. |

---

[← API Reference](./api-reference.md) · [Docs Index](./README.md) · [Security Policy →](../SECURITY.md)
