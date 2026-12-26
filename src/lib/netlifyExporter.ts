import JSZip from 'jszip';
import naclFastRaw from 'tweetnacl/nacl-fast.min.js?raw';
import jsPdfRaw from 'jspdf/dist/jspdf.umd.min.js?raw';
import { shardKeyForId } from './crypto';
import { inlineTemplateAssets } from './renderer';
import type { CertTemplate, SignedCertificate } from '../types/cert';

function escapeHtml(str: string): string {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildPublicNetlifyHtml(params: {
  orgName: string;
  baseUrl: string;
  headline: string;
  footer: string;
  allowDownloads: boolean;
  sheetApiUrl: string;
  publicKeyB64: string;
}): string {
  const org = escapeHtml(params.orgName || 'Megathil Endeavours');
  const headline = escapeHtml(params.headline || 'Verify Official Megathil Credentials');
  const footer = escapeHtml(
    params.footer || `${params.orgName || 'Megathil Endeavours'} (OPC) Private Limited`
  );

  // Public key stays embedded silently in runtime JS for cryptographic checks — never shown in UI
  const bootConfig = JSON.stringify({
    orgName: params.orgName || 'Megathil Endeavours',
    baseUrl: params.baseUrl || 'https://verify-megathil.netlify.app/',
    sheetApiUrl: (params.sheetApiUrl || '').trim(),
    allowDownloads: params.allowDownloads !== false,
    _pk: params.publicKeyB64,
  });

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="robots" content="noindex, nofollow" />
  <meta name="referrer" content="no-referrer" />
  <title>${headline} — ${org}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Cinzel:wght@600;700&family=Cormorant+Garamond:ital,wght@0,400;0,600;0,700;1,400;1,600&family=DM+Sans:wght@400;500;600;700&family=Great+Vibes&family=JetBrains+Mono:wght@400;500;600&family=Lora:ital,wght@0,400;0,600;0,700;1,400&family=Montserrat:wght@400;600;700&family=Playfair+Display:ital,wght@0,600;0,700;1,600&family=Plus+Jakarta+Sans:wght@600;700;800&family=Poppins:wght@400;600;700&display=swap" rel="stylesheet" />
  <style>
    :root {
      --bg: #f8fafc;
      --surface: #ffffff;
      --navy: #1b2a47;
      --navy-deep: #0f172a;
      --gold: #b8892b;
      --ink: #0f172a;
      --muted: #475569;
      --line: #e2e8f0;
      --ok: #15803d;
      --ok-bg: #f0fdf4;
      --ok-line: #bbf7d0;
      --bad: #b91c1c;
      --bad-bg: #fef2f2;
      --bad-line: #fecaca;
    }
    * { box-sizing: border-box; }
    html { scroll-behavior: smooth; }
    body {
      margin: 0;
      font-family: "DM Sans", system-ui, -apple-system, sans-serif;
      background: var(--bg);
      color: var(--ink);
      line-height: 1.6;
      -webkit-font-smoothing: antialiased;
    }
    .container { max-width: 1120px; margin: 0 auto; padding: 0 24px; }
    .topbar {
      background: var(--surface);
      border-bottom: 1px solid var(--line);
      position: sticky;
      top: 0;
      z-index: 30;
    }
    .topbar-inner {
      height: 68px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 32px;
    }
    .wordmark {
      font-family: "Plus Jakarta Sans", sans-serif;
      font-weight: 800;
      font-size: 18px;
      letter-spacing: -0.02em;
      color: var(--navy);
      text-decoration: none;
      white-space: nowrap;
      flex-shrink: 0;
    }
    .nav {
      display: flex;
      align-items: center;
      gap: 28px;
      overflow-x: auto;
    }
    .nav a {
      font-size: 14px;
      font-weight: 500;
      color: var(--muted);
      text-decoration: none;
      white-space: nowrap;
      flex-shrink: 0;
      transition: color 150ms ease;
    }
    .nav a:hover { color: var(--navy); text-decoration: underline; text-underline-offset: 6px; }
    .nav-cta {
      padding: 9px 18px;
      border-radius: 8px;
      background: var(--navy);
      color: #fff;
      font-size: 13px;
      font-weight: 600;
      text-decoration: none;
      white-space: nowrap;
      flex-shrink: 0;
    }
    .nav-cta:hover { background: var(--navy-deep); }

    .hero {
      background: var(--surface);
      border-bottom: 1px solid var(--line);
      padding: 56px 0 64px;
    }
    .hero-kicker {
      font-size: 13px;
      font-weight: 600;
      color: var(--gold);
      margin: 0 0 12px;
    }
    .hero h1 {
      font-family: "Plus Jakarta Sans", sans-serif;
      font-size: clamp(2rem, 3.8vw, 3rem);
      font-weight: 800;
      letter-spacing: -0.025em;
      line-height: 1.15;
      color: var(--navy-deep);
      margin: 0 0 14px;
      max-width: 720px;
      text-wrap: balance;
    }
    .hero-sub {
      color: var(--muted);
      font-size: 16px;
      max-width: 680px;
      margin: 0 0 28px;
    }
    .lookup-card {
      background: var(--bg);
      border: 1px solid var(--line);
      border-radius: 14px;
      padding: 10px;
      max-width: 820px;
    }
    .lookup-form {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      align-items: center;
    }
    .lookup-form input {
      flex: 1;
      min-width: 240px;
      border: 1px solid var(--line);
      background: var(--surface);
      border-radius: 9px;
      padding: 13px 16px;
      font-family: "JetBrains Mono", monospace;
      font-size: 14px;
      color: var(--ink);
      outline: none;
    }
    .lookup-form input:focus { border-color: var(--navy); }
    .btn {
      border: 0;
      border-radius: 9px;
      padding: 13px 22px;
      font-family: inherit;
      font-weight: 600;
      font-size: 14px;
      cursor: pointer;
      background: var(--navy);
      color: #fff;
      white-space: nowrap;
      flex-shrink: 0;
      transition: background 150ms ease;
    }
    .btn:hover { background: var(--navy-deep); }
    .btn.secondary {
      background: var(--surface);
      color: var(--ink);
      border: 1px solid var(--line);
    }
    .btn.secondary:hover { background: #f1f5f9; }
    .lookup-hint {
      margin: 10px 4px 2px;
      font-size: 13px;
      color: var(--muted);
    }
    .scanner-box {
      margin-top: 14px;
      background: #0f172a;
      border-radius: 10px;
      padding: 12px;
      display: none;
      max-width: 440px;
    }
    .scanner-box video { width: 100%; border-radius: 8px; display: block; }
    .scanner-box p { color: #cbd5e1; font-size: 12.5px; margin: 8px 0 0; }

    .result-wrap { margin-top: 28px; }
    .result-panel {
      background: var(--surface);
      border: 1px solid var(--line);
      border-radius: 14px;
      padding: 28px;
    }
    .status-banner {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-start;
      justify-content: space-between;
      gap: 16px;
      padding: 18px 20px;
      border-radius: 10px;
      border: 1px solid var(--line);
    }
    .status-banner.ok { background: var(--ok-bg); border-color: var(--ok-line); color: var(--ok); }
    .status-banner.bad { background: var(--bad-bg); border-color: var(--bad-line); color: var(--bad); }
    .status-banner h2 {
      margin: 0 0 4px;
      font-family: "Plus Jakarta Sans", sans-serif;
      font-size: 18px;
    }
    .status-banner p { margin: 0; font-size: 14px; color: var(--ink); }
    .facts {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
      gap: 18px;
      margin: 22px 0 0;
      padding-top: 20px;
      border-top: 1px solid var(--line);
    }
    .fact dt { font-size: 12px; color: var(--muted); margin-bottom: 4px; }
    .fact dd { margin: 0; font-weight: 600; font-size: 15px; font-variant-numeric: tabular-nums; }
    .canvas-stage {
      margin-top: 24px;
      background: #f1f5f9;
      border: 1px solid var(--line);
      border-radius: 10px;
      padding: 16px;
    }
    canvas { display: block; width: 100%; height: auto; border-radius: 4px; background: #fff; }
    .action-bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-top: 18px;
    }
    .action-buttons { display: flex; flex-wrap: wrap; gap: 10px; }
    .timestamp { font-size: 12.5px; color: var(--muted); font-variant-numeric: tabular-nums; }

    .section { padding: 64px 0; }
    .section-alt { background: var(--surface); border-top: 1px solid var(--line); border-bottom: 1px solid var(--line); }
    .section-title {
      font-family: "Plus Jakarta Sans", sans-serif;
      font-size: clamp(1.4rem, 2.4vw, 1.9rem);
      font-weight: 700;
      color: var(--navy-deep);
      margin: 0 0 10px;
    }
    .section-lead { color: var(--muted); font-size: 15px; max-width: 640px; margin: 0 0 36px; }
    .steps-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
      gap: 24px;
    }
    .step-item {
      background: var(--surface);
      border: 1px solid var(--line);
      border-radius: 12px;
      padding: 24px;
    }
    .step-num {
      font-family: "JetBrains Mono", monospace;
      font-size: 13px;
      font-weight: 600;
      color: var(--gold);
      margin-bottom: 10px;
    }
    .step-item h3 {
      font-family: "Plus Jakarta Sans", sans-serif;
      font-size: 16px;
      margin: 0 0 8px;
      color: var(--navy-deep);
    }
    .step-item p { margin: 0; font-size: 14px; color: var(--muted); }
    .support-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
      gap: 28px;
      align-items: start;
    }
    .footer {
      padding: 32px 0;
      font-size: 13px;
      color: var(--muted);
    }
    .footer-inner {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
    }
    @media (max-width: 720px) {
      .nav { display: none; }
      .hero { padding: 36px 0 44px; }
      .result-panel { padding: 18px; }
    }
    @media print {
      body * { visibility: hidden !important; }
      #cert-cv, #cert-cv * { visibility: visible !important; }
      #cert-cv { position: fixed; inset: 0; margin: auto; max-width: 100%; max-height: 100%; }
    }
  </style>
</head>
<body>
  <header class="topbar">
    <div class="container topbar-inner">
      <a href="#verify" class="wordmark">${org}</a>
      <nav class="nav">
        <a href="#verify">Verify Credential</a>
        <a href="#how-it-works">How Verification Works</a>
        <a href="#employers">For Employers &amp; Colleges</a>
      </nav>
      <a href="#verify" class="nav-cta" id="focus-lookup">Verify ID</a>
    </div>
  </header>

  <main>
    <section class="hero" id="verify">
      <div class="container">
        <p class="hero-kicker">Official Credential Verification Registry</p>
        <h1>${headline}</h1>
        <p class="hero-sub">
          Confirm the authenticity of certificates issued under Megathil Endeavours training, Campus to Confidence workshops, and partner college cohorts.
        </p>

        <div class="lookup-card">
          <form class="lookup-form" id="lookup-form">
            <input id="q" type="text" placeholder="Enter Certificate ID (e.g. MGT-2026-0001-K7Q2M9) or scan QR" autocomplete="off" />
            <button class="btn" type="submit">Verify Credential</button>
            <button class="btn secondary" type="button" id="scan-btn" style="display:none;">Scan QR</button>
          </form>
          <p class="lookup-hint">Enter the Certificate ID printed below the QR code, or open a verification link directly from a certificate QR scan.</p>
          <div class="scanner-box" id="scanner-box">
            <video id="scanner-video" autoplay playsinline></video>
            <p id="scanner-status">Point your camera at the certificate QR code...</p>
          </div>
        </div>

        <div id="result" class="result-wrap"></div>
      </div>
    </section>

    <section class="section" id="how-it-works">
      <div class="container">
        <h2 class="section-title">How Megathil Verification Works</h2>
        <p class="section-lead">Every issued certificate is verified directly against our institutional registry with cryptographic tamper protection.</p>
        <div class="steps-grid">
          <article class="step-item">
            <div class="step-num">01</div>
            <h3>Cryptographic Tamper Protection</h3>
            <p>Each certificate ID is bound to a digital signature computed at issuance so altered student names, dates, or programs fail verification automatically.</p>
          </article>
          <article class="step-item">
            <div class="step-num">02</div>
            <h3>Instant QR &amp; ID Lookup</h3>
            <p>Scan the clean QR code printed on any certificate or enter its unique Certificate ID above—free for students, HR teams, and academic registrars.</p>
          </article>
          <article class="step-item">
            <div class="step-num">03</div>
            <h3>Live Revocation Sync</h3>
            <p>Credentials are checked against our live institutional register so any revoked or re-issued certificate reflects immediately.</p>
          </article>
        </div>
      </div>
    </section>

    <section class="section section-alt" id="employers">
      <div class="container support-grid">
        <div>
          <h2 class="section-title">For Employers, Colleges &amp; Registrars</h2>
          <p class="section-lead" style="margin-bottom:0;">
            A genuine Megathil credential displays the recipient’s name, academic department, program title, issuance date, and a reproducible digital copy matching the physical certificate.
          </p>
        </div>
        <div class="step-item">
          <h3 style="margin-bottom:8px;">Need Official Assistance?</h3>
          <p style="margin-bottom:10px;">
            If a scanned certificate shows an error or requires institutional re-verification, contact our credential desk with the Certificate ID:
          </p>
          <p style="font-family:'JetBrains Mono',monospace; font-size:13.5px; color:var(--navy-deep); font-weight:600;">
            sit.megathil@gmail.com
          </p>
        </div>
      </div>
    </section>
  </main>

  <footer class="footer">
    <div class="container footer-inner">
      <span>${footer}</span>
      <span id="checked-at">Official Verification Registry</span>
    </div>
  </footer>

  <script src="./vendor/nacl-fast.min.js"></script>
  <script src="./vendor/jspdf.umd.min.js"></script>
  <script src="https://cdnjs.cloudflare.com/ajax/libs/qrcode-generator/1.4.4/qrcode.min.js"></script>
  <script>
    (function () {
      var CFG = ${bootConfig};
      var TPLS = null;
      var REV_SET = null;
      var IMGS = {};
      var stream = null;
      function $(s) { return document.querySelector(s); }
      function b64uToBytes(str) {
        var p = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
        var bin = atob(p), out = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
        return out;
      }
      function slug(id) { return String(id || '').trim().toUpperCase().replace(/[^A-Z0-9._-]+/g, '_'); }
      function shardKey(id) {
        var s = slug(id), h = 0x811c9dc5;
        for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
        return (h >>> 0).toString(16).padStart(8, '0').slice(0, 2);
      }
      function loadImg(src) {
        if (!src) return Promise.resolve(null);
        if (IMGS[src]) return Promise.resolve(IMGS[src]);
        return new Promise(function (res) {
          var i = new Image();
          i.onload = function () { IMGS[src] = i; res(i); };
          i.onerror = function () { res(null); };
          i.src = src;
        });
      }
      async function loadTemplates() {
        if (TPLS) return TPLS;
        try {
          var r = await fetch('./templates.json', { cache: 'no-cache' });
          if (r.ok) { TPLS = await r.json(); return TPLS; }
        } catch (e) {}
        TPLS = {};
        return TPLS;
      }
      async function resolveTemplate(tId, templates) {
        if (tId && CFG.sheetApiUrl) {
          try {
            var res = await fetch(CFG.sheetApiUrl + '?action=template&t=' + encodeURIComponent(tId), { cache: 'no-store' });
            if (res.ok) {
              var d = await res.json();
              if (d && d.found && d.tpl) { templates[tId] = d.tpl; return d.tpl; }
            }
          } catch (e) {}
        }
        if (tId && templates[tId]) return templates[tId];
        return Object.values(templates)[0] || null;
      }
      async function checkRevoked(id) {
        var s = slug(id);
        if (CFG.sheetApiUrl) {
          try {
            var res = await fetch(CFG.sheetApiUrl + '?action=revocations', { cache: 'no-store' });
            if (res.ok) {
              var data = await res.json();
              if (Array.isArray(data.revoked)) return data.revoked.indexOf(s) !== -1;
            }
          } catch (e) {}
        }
        try {
          if (!REV_SET) {
            var rr = await fetch('./revoked.json', { cache: 'no-cache' });
            REV_SET = {};
            if (rr.ok) {
              var rd = await rr.json();
              (rd.revoked || []).forEach(function (x) { REV_SET[slug(x)] = true; });
            }
          }
          return !!REV_SET[s];
        } catch (e) { return false; }
      }
      async function lookupById(id) {
        if (CFG.sheetApiUrl) {
          try {
            var res = await fetch(CFG.sheetApiUrl + '?action=verify&id=' + encodeURIComponent(id), { cache: 'no-store' });
            if (res.ok) {
              var d = await res.json();
              if (d && d.found) return d;
            }
          } catch (e) {}
        }
        try {
          var sr = await fetch('./index/' + shardKey(id) + '.json', { cache: 'no-cache' });
          if (sr.ok) {
            var shard = await sr.json();
            var rec = shard[slug(id)];
            if (rec) return { found: true, id: rec.id, status: rec.status || 'valid', t: rec.t, issued: rec.iss, verifyUrl: rec.verifyUrl, token: rec.token || '', row: rec.d };
          }
        } catch (e) {}
        return null;
      }

      function rrect(c, x, y, w, h, r) {
        r = Math.max(0, Math.min(r || 0, Math.abs(w) / 2, Math.abs(h) / 2));
        c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
        c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
      }
      function sub(txt, row) {
        return String(txt || '').replace(/\\{\\{\\s*([^}]+?)\\s*\\}\\}/g, function (_, k) {
          var key = k.trim();
          if (row[key] != null && row[key] !== '') return String(row[key]);
          var low = key.toLowerCase();
          var keys = Object.keys(row || {});
          for (var i = 0; i < keys.length; i++) {
            if (keys[i].toLowerCase() === low && row[keys[i]] != null && row[keys[i]] !== '') return String(row[keys[i]]);
          }
          return '';
        });
      }
      async function renderCert(canvas, tpl, row, qrUrl) {
        var W = tpl.W || 2000, H = tpl.H || 1414;
        var assets = Object.values(tpl.assets || {});
        await Promise.all(assets.map(loadImg));
        try { await document.fonts.ready; } catch (e) {}
        canvas.width = W; canvas.height = H;
        var c = canvas.getContext('2d');
        c.fillStyle = tpl.bgColor || '#fff';
        c.fillRect(0, 0, W, H);
        var bgSrc = tpl.bg && tpl.assets[tpl.bg];
        var bgi = bgSrc && IMGS[bgSrc];
        if (bgi) {
          var iw = bgi.naturalWidth || bgi.width, ih = bgi.naturalHeight || bgi.height, sc = Math.max(W / iw, H / ih);
          c.drawImage(bgi, (W - iw * sc) / 2, (H - ih * sc) / 2, iw * sc, ih * sc);
        }
        var b = tpl.border;
        if (b && b.style && b.style !== 'none') {
          c.save(); c.strokeStyle = b.color || '#b8892b'; c.lineWidth = b.w;
          c.strokeRect(b.inset, b.inset, W - 2 * b.inset, H - 2 * b.inset);
          if (b.style === 'double') { var i2 = b.inset + b.gap; c.lineWidth = Math.max(1, b.w / 4); c.strokeRect(i2, i2, W - 2 * i2, H - 2 * i2); }
          c.restore();
        }
        (tpl.els || []).forEach(function (el) {
          if (el.hidden) return;
          c.save();
          if (el.type === 'shape') {
            c.translate(el.x, el.y); c.rotate((el.rot || 0) * Math.PI / 180);
            rrect(c, -el.w / 2, -(el.h || 100) / 2, el.w, el.h || 100, el.radius || 0);
            c.fillStyle = el.fill || '#1b2a47'; c.fill();
          } else if (el.type === 'line') {
            c.translate(el.x, el.y); c.rotate((el.rot || 0) * Math.PI / 180);
            c.strokeStyle = el.color || '#000'; c.lineWidth = el.th || 2;
            c.beginPath(); c.moveTo(-el.w / 2, 0); c.lineTo(el.w / 2, 0); c.stroke();
          } else if (el.type === 'image') {
            var im = el.src && IMGS[tpl.assets[el.src]];
            if (im) {
              c.translate(el.x, el.y); c.rotate((el.rot || 0) * Math.PI / 180);
              var sc = Math.min(el.w / (im.naturalWidth || 1), (el.h || el.w) / (im.naturalHeight || 1));
              var dw = (im.naturalWidth || 1) * sc, dh = (im.naturalHeight || 1) * sc;
              c.drawImage(im, -dw / 2, -dh / 2, dw, dh);
            }
          } else if (el.type === 'qr' && window.qrcode && qrUrl) {
            c.translate(el.x, el.y);
            var qr = window.qrcode(0, qrUrl.length > 120 ? 'L' : 'M'); qr.addData(qrUrl); qr.make();
            var n = qr.getModuleCount(), sz = el.w, qm = 4, total = n + qm * 2;
            var cellPx = Math.max(4, Math.ceil(Math.max(sz * 1.5, 512) / total));
            var qcv = document.createElement('canvas');
            qcv.width = total * cellPx; qcv.height = total * cellPx;
            var qc = qcv.getContext('2d');
            qc.imageSmoothingEnabled = false;
            qc.fillStyle = el.qbg || '#ffffff';
            qc.fillRect(0, 0, qcv.width, qcv.height);
            qc.fillStyle = el.color || '#000000';
            for (var r = 0; r < n; r++) for (var k = 0; k < n; k++) if (qr.isDark(r, k)) {
              var x0 = (k + qm) * cellPx, y0 = (r + qm) * cellPx;
              if (el.qstyle === 'round') {
                rrect(qc, x0, y0, cellPx, cellPx, Math.max(1, cellPx * 0.34)); qc.fill();
              } else {
                qc.fillRect(x0, y0, cellPx, cellPx);
              }
            }
            c.imageSmoothingEnabled = false;
            c.drawImage(qcv, -sz / 2, -sz / 2, sz, sz);
            c.imageSmoothingEnabled = true;
          } else if (el.type === 'text') {
            var raw = sub(el.text, row).replace(/\\*\\*|\\^\\^|~~/g, '');
            if (el.upper) raw = raw.toUpperCase();
            var fsz = el.size || 40, lh = fsz * (el.lh || 1.25);
            c.fillStyle = el.color || '#111';
            c.font = (el.italic ? 'italic ' : '') + (el.weight || '400') + ' ' + fsz + 'px "' + (el.font || 'Lora') + '",sans-serif';
            c.textBaseline = 'middle';
            var pars = raw.split('\\n'), lines = [];
            pars.forEach(function (par) {
              if (el.wrap === false) { lines.push(par); return; }
              var words = par.split(' '), line = '';
              words.forEach(function (w) {
                var t = line ? line + ' ' + w : w;
                if (c.measureText(t).width > el.w && line) { lines.push(line); line = w; } else line = t;
              });
              lines.push(line);
            });
            var totalH = Math.max(1, lines.length) * lh;
            var cy = el.va === 'middle' ? el.y : el.y + totalH / 2;
            c.translate(el.x, cy);
            c.textAlign = el.align === 'justify' ? 'left' : (el.align || 'center');
            var xPos = el.align === 'left' || el.align === 'justify' ? -el.w / 2 : el.align === 'right' ? el.w / 2 : 0;
            lines.forEach(function (ln, idx) {
              c.fillText(ln, xPos, -totalH / 2 + idx * lh + lh / 2);
            });
          }
          c.restore();
        });
      }

      function escapeText(s) {
        var d = document.createElement('div'); d.textContent = String(s == null ? '' : s); return d.innerHTML;
      }

      async function showResult(ok, title, desc, metaRows, tpl, certRow, qrUrl, cid) {
        var box = $('#result'); box.innerHTML = '';
        var panel = document.createElement('div'); panel.className = 'result-panel';
        var st = document.createElement('div'); st.className = 'status-banner ' + (ok ? 'ok' : 'bad');
        st.innerHTML = '<div><h2>' + escapeText(title) + '</h2><p>' + escapeText(desc) + '</p></div>';
        panel.appendChild(st);
        if (metaRows && metaRows.length) {
          var dl = document.createElement('dl'); dl.className = 'facts';
          metaRows.forEach(function (m) {
            var d = document.createElement('div'); d.className = 'fact';
            d.innerHTML = '<dt>' + escapeText(m[0]) + '</dt><dd>' + escapeText(m[1]) + '</dd>';
            dl.appendChild(d);
          });
          panel.appendChild(dl);
        }
        if (ok && tpl && certRow) {
          var cw = document.createElement('div'); cw.className = 'canvas-stage';
          var cv = document.createElement('canvas'); cv.id = 'cert-cv';
          cw.appendChild(cv); panel.appendChild(cw);
          await renderCert(cv, tpl, certRow, qrUrl);
          if (CFG.allowDownloads) {
            var bar = document.createElement('div'); bar.className = 'action-bar';
            var acts = document.createElement('div'); acts.className = 'action-buttons';
            var bPdf = document.createElement('button'); bPdf.className = 'btn'; bPdf.textContent = 'Download Official PDF';
            bPdf.onclick = function () {
              var J = window.jspdf.jsPDF;
              var pdf = new J({ orientation: tpl.mmW >= tpl.mmH ? 'l' : 'p', unit: 'mm', format: [tpl.mmW, tpl.mmH] });
              pdf.addImage(cv.toDataURL('image/jpeg', 0.94), 'JPEG', 0, 0, tpl.mmW, tpl.mmH);
              pdf.save((cid || 'certificate') + '.pdf');
            };
            var bPng = document.createElement('button'); bPng.className = 'btn secondary'; bPng.textContent = 'Download PNG';
            bPng.onclick = function () { var a = document.createElement('a'); a.href = cv.toDataURL('image/png'); a.download = (cid || 'certificate') + '.png'; a.click(); };
            var bPrint = document.createElement('button'); bPrint.className = 'btn secondary'; bPrint.textContent = 'Print';
            bPrint.onclick = function () { window.print(); };
            var bCopy = document.createElement('button'); bCopy.className = 'btn secondary'; bCopy.textContent = 'Copy Verify Link';
            bCopy.onclick = function () {
              if (navigator.clipboard) navigator.clipboard.writeText(qrUrl || location.href);
              bCopy.textContent = 'Copied Link';
              setTimeout(function () { bCopy.textContent = 'Copy Verify Link'; }, 1600);
            };
            acts.appendChild(bPdf); acts.appendChild(bPng); acts.appendChild(bPrint); acts.appendChild(bCopy);
            var ts = document.createElement('span'); ts.className = 'timestamp';
            ts.textContent = 'Verified ' + new Date().toLocaleString();
            bar.appendChild(acts); bar.appendChild(ts);
            panel.appendChild(bar);
          }
        }
        box.appendChild(panel);
        $('#checked-at').textContent = 'Last checked ' + new Date().toLocaleString();
      }

      async function runVerify(rawInput) {
        var inp = String(rawInput || '').trim(); if (!inp) return;
        var tokenMatch = inp.match(/#p=([A-Za-z0-9\\-_]+\\.[A-Za-z0-9\\-_]+)/) || inp.match(/([A-Za-z0-9\\-_]{16,}\\.[A-Za-z0-9\\-_]{40,})/);
        var templates = await loadTemplates();
        if (tokenMatch) {
          var parts = tokenMatch[1].split('.');
          try {
            var payloadBytes = b64uToBytes(parts[0]), sigBytes = b64uToBytes(parts[1]), pubBytes = b64uToBytes(CFG._pk);
            var validSig = window.nacl && window.nacl.sign.detached.verify(payloadBytes, sigBytes, pubBytes);
            var payload = JSON.parse(new TextDecoder().decode(payloadBytes));
            if (!validSig) {
              showResult(false, 'Certificate signature invalid', 'This credential payload was altered or does not match an authentic signature.', [['Certificate ID', payload.id || 'Unknown']], null, null, '', '');
              return;
            }
            var isRevoked = await checkRevoked(payload.id);
            if (isRevoked) {
              showResult(false, 'This certificate has been revoked', 'Certificate ID ' + payload.id + ' is no longer active.', [['Certificate ID', payload.id]], null, null, '', '');
              return;
            }
            var row = Object.assign({ 'Certificate ID': payload.id, 'Issued Date': payload.iss }, payload.d || {});
            var meta = [['Certificate ID', payload.id], ['Issued Date', payload.iss], ['Status', 'Verified & Active']];
            Object.keys(payload.d || {}).forEach(function (k) { meta.push([k, payload.d[k]]); });
            var qrUrl = (CFG.baseUrl || location.origin).replace(/\\/+$/, '') + '/?id=' + encodeURIComponent(payload.id);
            var matchedTpl = await resolveTemplate(payload.t, templates);
            showResult(true, 'Digitally verified by ' + CFG.orgName, 'Certificate ID ' + payload.id + ' is genuine and active.', meta, matchedTpl, row, qrUrl, payload.id);
            return;
          } catch (e) {
            showResult(false, 'Invalid verification code', 'This verification link could not be decoded.', [], null, null, '', '');
            return;
          }
        }
        var idMatch = inp.match(/[?&]id=([^&#]+)/i);
        var hashIdMatch = !idMatch && inp.match(/#([^/?&#][^&#]*)$/);
        var cleanId = idMatch
          ? decodeURIComponent(idMatch[1]).trim()
          : (hashIdMatch && ['verify', 'how-it-works', 'employers'].indexOf(hashIdMatch[1].toLowerCase()) === -1
              ? decodeURIComponent(hashIdMatch[1]).trim()
              : inp.replace(/^#/, '').trim());
        var rec = await lookupById(cleanId);
        if (!rec) { showResult(false, 'Certificate not found', 'No certificate matching "' + cleanId + '" was found in our records.', [], null, null, '', ''); return; }
        if (rec.token && window.nacl && CFG._pk) {
          try {
            var tp = rec.token.split('.');
            var ok = window.nacl.sign.detached.verify(b64uToBytes(tp[0]), b64uToBytes(tp[1]), b64uToBytes(CFG._pk));
            if (!ok) {
              showResult(false, 'Certificate signature mismatch', 'Record signature could not be verified.', [['Certificate ID', rec.id]], null, null, '', '');
              return;
            }
          } catch (err) {}
        }
        var rev = rec.status === 'revoked' || await checkRevoked(rec.id);
        if (rev) { showResult(false, 'This certificate has been revoked', 'Certificate ID ' + rec.id + ' is no longer valid.', [['Certificate ID', rec.id]], null, null, '', ''); return; }
        var row2 = Object.assign({ 'Certificate ID': rec.id, 'Issued Date': rec.issued || '' }, rec.row || {});
        var meta2 = [['Certificate ID', rec.id], ['Issued Date', rec.issued || '—'], ['Status', 'Verified & Active']];
        Object.keys(rec.row || {}).forEach(function (k) { meta2.push([k, rec.row[k]]); });
        var qrFinal = rec.verifyUrl || ((CFG.baseUrl || location.origin).replace(/\\/+$/, '') + '/?id=' + encodeURIComponent(rec.id));
        var matchedTpl2 = await resolveTemplate(rec.t, templates);
        showResult(true, 'Digitally verified by ' + CFG.orgName, 'Certificate ID ' + rec.id + ' was issued by ' + CFG.orgName + ' and is genuine.', meta2, matchedTpl2, row2, qrFinal, rec.id);
      }

      $('#lookup-form').onsubmit = function (e) { e.preventDefault(); runVerify($('#q').value); };
      $('#focus-lookup').onclick = function () { setTimeout(function () { $('#q').focus(); }, 100); };

      if ('BarcodeDetector' in window && navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
        var scanBtn = $('#scan-btn');
        scanBtn.style.display = 'inline-block';
        scanBtn.onclick = async function () {
          var box = $('#scanner-box'), vid = $('#scanner-video');
          if (stream) {
            stream.getTracks().forEach(function (t) { t.stop(); });
            stream = null; box.style.display = 'none'; scanBtn.textContent = 'Scan QR';
            return;
          }
          try {
            stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
            vid.srcObject = stream; box.style.display = 'block'; scanBtn.textContent = 'Stop Camera';
            var det = new window.BarcodeDetector({ formats: ['qr_code'] });
            var loop = async function () {
              if (!stream) return;
              try {
                var codes = await det.detect(vid);
                if (codes && codes.length) {
                  var val = codes[0].rawValue;
                  $('#q').value = val;
                  stream.getTracks().forEach(function (t) { t.stop(); });
                  stream = null; box.style.display = 'none'; scanBtn.textContent = 'Scan QR';
                  runVerify(val);
                  return;
                }
              } catch (err) {}
              requestAnimationFrame(loop);
            };
            requestAnimationFrame(loop);
          } catch (err) {
            $('#scanner-status').textContent = 'Camera permission denied or unavailable.';
          }
        };
      }

      var rawHash = (location.hash || '').replace(/^#/, '');
      var hashMatch = rawHash.match(/(?:^|&)p=([A-Za-z0-9\\-_]+\\.[A-Za-z0-9\\-_]+)/);
      var qParam = new URLSearchParams(location.search).get('id');
      if (hashMatch) { $('#q').value = hashMatch[1]; runVerify(hashMatch[1]); }
      else if (qParam) { $('#q').value = qParam; runVerify(qParam); }
      else if (rawHash && ['verify', 'how-it-works', 'employers'].indexOf(rawHash.toLowerCase()) === -1) {
        var legacyId = decodeURIComponent(rawHash);
        $('#q').value = legacyId;
        runVerify(legacyId);
      }
    })();
  </script>
</body>
</html>`;
}

export async function buildNetlifyZipBlob(params: {
  site: {
    orgName: string;
    baseUrl: string;
    headline: string;
    footer: string;
    allowDownloads: boolean;
    sheetApiUrl: string;
  };
  publicKeyB64: string;
  templates: CertTemplate[];
  records: SignedCertificate[];
}): Promise<Blob> {
  const { site, publicKeyB64, templates, records } = params;
  const zip = new JSZip();

  zip.file(
    'index.html',
    buildPublicNetlifyHtml({
      ...site,
      publicKeyB64,
    })
  );
  zip.file('vendor/nacl-fast.min.js', naclFastRaw);
  zip.file('vendor/jspdf.umd.min.js', jsPdfRaw);
  zip.file(
    '_headers',
    `/*\n  X-Robots-Tag: noindex\n  Referrer-Policy: no-referrer\n  X-Content-Type-Options: nosniff\n  X-Frame-Options: DENY\n`
  );
  zip.file('robots.txt', `User-agent: *\nDisallow: /\n`);

  const tplMap: Record<string, CertTemplate> = {};
  const inlined = await Promise.all(templates.map((t) => inlineTemplateAssets(t)));
  inlined.forEach((t) => {
    tplMap[t.id] = t;
  });
  zip.file('templates.json', JSON.stringify(tplMap));

  const revoked = records.filter((r) => r.status === 'revoked').map((r) => r.slug);
  zip.file('revoked.json', JSON.stringify({ revoked, updatedAt: new Date().toISOString() }));

  const shards: Record<string, Record<string, unknown>> = {};
  records.forEach((r) => {
    const sk = shardKeyForId(r.id);
    if (!shards[sk]) shards[sk] = {};
    shards[sk][r.slug] = {
      id: r.id,
      status: r.status,
      t: r.templateId,
      iss: r.issuedAt,
      verifyUrl: r.verifyUrl,
      token: r.token,
      d: r.publicFields,
    };
  });
  Object.keys(shards).forEach((sk) => {
    zip.file(`index/${sk}.json`, JSON.stringify(shards[sk]));
  });

  return zip.generateAsync({ type: 'blob' });
}
