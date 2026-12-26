import JSZip from 'jszip';
import naclFastRaw from 'tweetnacl/nacl-fast.min.js?raw';
import jsPdfRaw from 'jspdf/dist/jspdf.umd.min.js?raw';
import type { CertTemplate, SignedCertificate, SigningKeyBundle, SiteConfig } from '../types/cert';
import { shardKeyForId } from './crypto';

function escapeHtml(str: string): string {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildNetlifyPortalHtml(params: {
  site: SiteConfig;
  keyBundle: SigningKeyBundle;
}): string {
  const { site, keyBundle } = params;
  const org = escapeHtml(site.orgName || 'Megathil Endeavours');
  const headline = escapeHtml(site.headline || 'Verify a Megathil Certificate');
  const footer = escapeHtml(
    site.footer || `${site.orgName || 'Megathil Endeavours'} · Cryptographically Signed Credentials`
  );

  const bootConfig = JSON.stringify({
    orgName: site.orgName || 'Megathil Endeavours',
    baseUrl: site.baseUrl || 'https://verify-megathil.netlify.app/',
    sheetApiUrl: (site.sheetApiUrl || '').trim(),
    publicKeyB64: keyBundle.publicKeyB64,
    keyId: keyBundle.keyId,
    allowDownloads: site.allowDownloads !== false,
    allowedPublicFields: site.allowedPublicFields,
  });

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="robots" content="noindex, nofollow" />
  <meta name="referrer" content="no-referrer" />
  <title>${headline}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,600;0,700;1,600&family=DM+Sans:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&family=Nunito+Sans:wght@400;600;700&family=Playfair+Display:wght@600;700&family=Plus+Jakarta+Sans:wght@600;700;800&family=Cinzel:wght@600;700&display=swap" rel="stylesheet" />
  <style>
    :root { --bg:#f8fafc; --card:#ffffff; --ink:#0f172a; --muted:#475569; --line:#e2e8f0; --accent:#4f46e5; --ok:#15803d; --ok-bg:#f0fdf4; --bad:#b91c1c; --bad-bg:#fef2f2; }
    * { box-sizing:border-box; }
    body { margin:0; font-family:"DM Sans",system-ui,sans-serif; background:var(--bg); color:var(--ink); line-height:1.5; }
    .wrap { max-width:980px; margin:0 auto; padding:28px 18px 48px; }
    header { display:flex; align-items:center; justify-content:space-between; gap:16px; padding-bottom:18px; border-bottom:1px solid var(--line); margin-bottom:28px; }
    .brand { font-family:"Plus Jakarta Sans",sans-serif; font-weight:800; font-size:18px; letter-spacing:-0.02em; color:#1b2a47; }
    .key-meta { font-family:"JetBrains Mono",monospace; font-size:12px; color:var(--muted); }
    h1 { font-family:"Plus Jakarta Sans",sans-serif; font-size:clamp(1.6rem,3vw,2.2rem); margin:0 0 8px; letter-spacing:-0.02em; }
    .sub { color:var(--muted); margin:0 0 20px; font-size:15px; }
    .search-box { display:flex; gap:10px; background:var(--card); border:1px solid var(--line); border-radius:12px; padding:8px; }
    .search-box input { flex:1; border:0; outline:none; font:inherit; padding:10px 12px; font-family:"JetBrains Mono",monospace; font-size:14px; background:transparent; }
    .btn { border:0; border-radius:8px; padding:10px 18px; font:inherit; font-weight:600; font-size:14px; cursor:pointer; background:var(--accent); color:#fff; white-space:nowrap; }
    .btn:hover { opacity:0.93; }
    .btn.alt { background:#fff; color:var(--ink); border:1px solid var(--line); }
    .panel { margin-top:24px; background:var(--card); border:1px solid var(--line); border-radius:12px; padding:22px; }
    .status-row { display:flex; gap:14px; align-items:flex-start; padding:16px; border-radius:10px; border:1px solid var(--line); }
    .status-row.ok { background:var(--ok-bg); border-color:#bbf7d0; color:var(--ok); }
    .status-row.bad { background:var(--bad-bg); border-color:#fecaca; color:var(--bad); }
    .status-row h2 { margin:0 0 4px; font-size:17px; font-family:"Plus Jakarta Sans",sans-serif; }
    .status-row p { margin:0; font-size:14px; color:var(--ink); }
    .facts { display:grid; grid-template-columns:repeat(auto-fit,minmax(190px,1fr)); gap:14px; margin:20px 0 0; padding:16px 0 0; border-top:1px solid var(--line); }
    .fact dt { font-size:12px; color:var(--muted); margin-bottom:2px; }
    .fact dd { margin:0; font-weight:600; font-size:15px; }
    .canvas-wrap { margin-top:22px; background:#f1f5f9; border:1px solid var(--line); border-radius:10px; padding:14px; overflow:hidden; }
    canvas { display:block; width:100%; height:auto; border-radius:4px; background:#fff; }
    .acts { display:flex; flex-wrap:wrap; gap:10px; margin-top:16px; }
    .foot { margin-top:36px; padding-top:18px; border-top:1px solid var(--line); font-size:12.5px; color:var(--muted); display:flex; justify-content:space-between; flex-wrap:wrap; gap:8px; }
    @media print {
      body * { visibility:hidden !important; }
      #cert-cv, #cert-cv * { visibility:visible !important; }
      #cert-cv { position:fixed; inset:0; margin:auto; max-width:100%; max-height:100%; }
    }
  </style>
</head>
<body>
  <div class="wrap">
    <header>
      <div class="brand">${org}</div>
      <div class="key-meta">Ed25519 Key: ${escapeHtml(keyBundle.keyId)}</div>
    </header>
    <h1>${headline}</h1>
    <p class="sub">Scan a Megathil certificate QR code for instant offline-capable Ed25519 verification, or enter a Certificate ID below.</p>
    <form class="search-box" id="lookup-form">
      <input id="q" type="text" placeholder="Enter Certificate ID (e.g. MGT-2026-0001-K7Q2M9) or paste signed URL" autocomplete="off" />
      <button class="btn" type="submit">Verify</button>
    </form>
    <div id="result"></div>
    <footer class="foot">
      <span>${footer}</span>
      <span id="checked-at"></span>
    </footer>
  </div>

  <script src="./vendor/nacl-fast.min.js"></script>
  <script src="./vendor/jspdf.umd.min.js"></script>
  <script src="https://cdnjs.cloudflare.com/ajax/libs/qrcode-generator/1.4.4/qrcode.min.js"></script>
  <script>
    (function () {
      var CFG = ${bootConfig};
      var TPLS = null;
      var REV_SET = null;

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

      async function loadTemplates() {
        if (TPLS) return TPLS;
        try {
          var r = await fetch('./templates.json', { cache: 'no-cache' });
          if (r.ok) { TPLS = await r.json(); return TPLS; }
        } catch (e) {}
        return {};
      }

      async function checkRevoked(id) {
        var s = slug(id);
        // 1. Check live Google Sheet revocations endpoint if configured
        if (CFG.sheetApiUrl) {
          try {
            var res = await fetch(CFG.sheetApiUrl + '?action=revocations', { cache: 'no-store' });
            if (res.ok) {
              var data = await res.json();
              if (Array.isArray(data.revoked)) {
                return { revoked: data.revoked.indexOf(s) !== -1, source: 'Google Sheet Live Register' };
              }
            }
          } catch (e) {}
        }
        // 2. Static edge fallback revoked.json
        try {
          if (!REV_SET) {
            var rr = await fetch('./revoked.json', { cache: 'no-cache' });
            if (rr.ok) {
              var rd = await rr.json();
              REV_SET = {};
              (rd.revoked || []).forEach(function (x) { REV_SET[slug(x)] = true; });
            } else { REV_SET = {}; }
          }
          return { revoked: !!REV_SET[s], source: 'Netlify Edge List' };
        } catch (e) {
          return { revoked: false, source: 'Offline Signature Check' };
        }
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
            if (rec) return { found: true, id: rec.id, status: rec.status || 'valid', t: rec.t, issued: rec.iss, verifyUrl: rec.verifyUrl, row: rec.d };
          }
        } catch (e) {}
        return null;
      }

      function interpolate(str, row) {
        return String(str || '').replace(/\\{\\{\\s*([^}]+?)\\s*\\}\\}/g, function (_, k) {
          k = k.trim();
          return row[k] != null && row[k] !== '' ? String(row[k]) : '';
        });
      }

      function renderCert(canvas, tpl, row, qrUrl) {
        canvas.width = tpl.pxW;
        canvas.height = tpl.pxH;
        var ctx = canvas.getContext('2d');
        ctx.fillStyle = tpl.bg || '#ffffff';
        ctx.fillRect(0, 0, tpl.pxW, tpl.pxH);

        (tpl.elements || []).forEach(function (el) {
          if (el.hidden) return;
          ctx.save();
          if (el.type === 'rect') {
            if (el.fill && el.fill !== 'transparent') { ctx.fillStyle = el.fill; ctx.fillRect(el.x, el.y, el.w, el.h); }
            if (el.stroke && el.stroke !== 'transparent' && (el.strokeWidth || 1) > 0) { ctx.strokeStyle = el.stroke; ctx.lineWidth = el.strokeWidth || 2; ctx.strokeRect(el.x, el.y, el.w, el.h); }
          } else if (el.type === 'line') {
            ctx.strokeStyle = el.stroke || '#0f172a'; ctx.lineWidth = el.strokeWidth || 2;
            ctx.beginPath(); ctx.moveTo(el.x, el.y); ctx.lineTo(el.x + el.w, el.y); ctx.stroke();
          } else if (el.type === 'ornament') {
            ctx.strokeStyle = el.color || '#C59B42'; ctx.fillStyle = el.color || '#C59B42';
            if (el.ornament === 'corners') {
              ctx.lineWidth = 3;
              [[el.x,el.y,1,1],[el.x+el.w,el.y,-1,1],[el.x,el.y+el.h,1,-1],[el.x+el.w,el.y+el.h,-1,-1]].forEach(function (c) {
                ctx.beginPath(); ctx.moveTo(c[0], c[1] + c[3]*46); ctx.lineTo(c[0], c[1]); ctx.lineTo(c[0] + c[2]*46, c[1]); ctx.stroke();
              });
            } else if (el.ornament === 'divider') {
              var cy = el.y + el.h/2, cx = el.x + el.w/2;
              ctx.lineWidth = 1.6;
              ctx.beginPath(); ctx.moveTo(el.x, cy); ctx.lineTo(cx - 26, cy); ctx.moveTo(cx + 26, cy); ctx.lineTo(el.x + el.w, cy); ctx.stroke();
            } else if (el.ornament === 'seal') {
              var sx = el.x + el.w/2, sy = el.y + el.h/2, sr = Math.min(el.w, el.h)/2 - 6;
              ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(sx, sy, sr, 0, Math.PI*2); ctx.stroke();
              ctx.font = '700 13px "Plus Jakarta Sans",sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
              ctx.fillText('ED25519', sx, sy - 7); ctx.fillText('SIGNED', sx, sy + 9);
            }
          } else if (el.type === 'text') {
            var txt = interpolate(el.text, row).replace(/\\*\\*|\\^\\^|~~/g, '');
            var sz = el.size || 24, lh = sz * (el.lineHeight || 1.35);
            ctx.fillStyle = el.color || '#0f172a';
            ctx.font = (el.italic ? 'italic ' : '') + (el.bold ? '700 ' : '400 ') + sz + 'px "' + (el.font || 'DM Sans') + '",sans-serif';
            ctx.textAlign = el.align || 'left';
            var tx = el.align === 'center' ? el.x + el.w/2 : el.align === 'right' ? el.x + el.w : el.x;
            var y = el.y + sz;
            txt.split(/\\r?\\n/).forEach(function (para) {
              var words = para.split(' '), line = '';
              words.forEach(function (w) {
                var test = line ? line + ' ' + w : w;
                if (ctx.measureText(test).width > el.w && line) {
                  ctx.fillText(line, tx, y); y += lh; line = w;
                } else { line = test; }
              });
              if (line) { ctx.fillText(line, tx, y); y += lh; }
            });
          } else if (el.type === 'qr' && window.qrcode && qrUrl) {
            var qr = window.qrcode(0, 'M'); qr.addData(qrUrl); qr.make();
            var cnt = qr.getModuleCount(), cell = el.w / cnt;
            ctx.fillStyle = el.qrLight || '#fff'; ctx.fillRect(el.x - 4, el.y - 4, el.w + 8, el.h + 8);
            ctx.fillStyle = el.qrDark || '#0f172a';
            for (var r = 0; r < cnt; r++) for (var c = 0; c < cnt; c++) {
              if (qr.isDark(r, c)) ctx.fillRect(el.x + c * cell, el.y + r * cell, Math.ceil(cell), Math.ceil(cell));
            }
          }
          ctx.restore();
        });
      }

      function showResult(ok, title, desc, metaRows, tpl, certRow, qrUrl, cid) {
        var box = $('#result');
        box.innerHTML = '';
        var panel = document.createElement('div');
        panel.className = 'panel';

        var st = document.createElement('div');
        st.className = 'status-row ' + (ok ? 'ok' : 'bad');
        st.innerHTML = '<div><h2>' + escapeText(title) + '</h2><p>' + escapeText(desc) + '</p></div>';
        panel.appendChild(st);

        if (metaRows && metaRows.length) {
          var dl = document.createElement('dl');
          dl.className = 'facts';
          metaRows.forEach(function (m) {
            var d = document.createElement('div'); d.className = 'fact';
            d.innerHTML = '<dt>' + escapeText(m[0]) + '</dt><dd>' + escapeText(m[1]) + '</dd>';
            dl.appendChild(d);
          });
          panel.appendChild(dl);
        }

        if (ok && tpl && certRow) {
          var cw = document.createElement('div'); cw.className = 'canvas-wrap';
          var cv = document.createElement('canvas'); cv.id = 'cert-cv';
          cw.appendChild(cv); panel.appendChild(cw);
          renderCert(cv, tpl, certRow, qrUrl);

          if (CFG.allowDownloads) {
            var acts = document.createElement('div'); acts.className = 'acts';
            var bPdf = document.createElement('button'); bPdf.className = 'btn'; bPdf.textContent = 'Download PDF';
            bPdf.onclick = function () {
              var J = window.jspdf.jsPDF;
              var pdf = new J({ orientation: tpl.mmW >= tpl.mmH ? 'l' : 'p', unit: 'mm', format: [tpl.mmW, tpl.mmH] });
              pdf.addImage(cv.toDataURL('image/jpeg', 0.94), 'JPEG', 0, 0, tpl.mmW, tpl.mmH);
              pdf.save((cid || 'certificate') + '.pdf');
            };
            var bPng = document.createElement('button'); bPng.className = 'btn alt'; bPng.textContent = 'Download PNG';
            bPng.onclick = function () { var a = document.createElement('a'); a.href = cv.toDataURL('image/png'); a.download = (cid || 'certificate') + '.png'; a.click(); };
            var bPrint = document.createElement('button'); bPrint.className = 'btn alt'; bPrint.textContent = 'Print';
            bPrint.onclick = function () { window.print(); };
            acts.appendChild(bPdf); acts.appendChild(bPng); acts.appendChild(bPrint);
            panel.appendChild(acts);
          }
        }

        box.appendChild(panel);
        $('#checked-at').textContent = 'Verified at ' + new Date().toLocaleString();
      }

      function escapeText(s) {
        var d = document.createElement('div'); d.textContent = String(s == null ? '' : s); return d.innerHTML;
      }

      async function runVerify(rawInput) {
        var inp = String(rawInput || '').trim();
        if (!inp) return;
        var tokenMatch = inp.match(/([A-Za-z0-9\\-_]+\\.[A-Za-z0-9\\-_]+)/);
        var templates = await loadTemplates();

        if (tokenMatch && inp.indexOf('.') !== -1 && (inp.indexOf('#p=') !== -1 || tokenMatch[1].length > 40)) {
          var parts = tokenMatch[1].split('.');
          try {
            var payloadBytes = b64uToBytes(parts[0]);
            var sigBytes = b64uToBytes(parts[1]);
            var pubBytes = b64uToBytes(CFG.publicKeyB64);
            var validSig = window.nacl && window.nacl.sign.detached.verify(payloadBytes, sigBytes, pubBytes);
            var payload = JSON.parse(new TextDecoder().decode(payloadBytes));

            if (!validSig) {
              showResult(false, 'Signature verification failed', 'This certificate payload was altered or signed with an unauthorized key.', [['Certificate ID', payload.id || 'Unknown']], null, null, '', '');
              return;
            }
            var rev = await checkRevoked(payload.id);
            if (rev.revoked) {
              showResult(false, 'Certificate has been revoked', 'Cryptographic signature is authentic, but this credential was revoked (' + rev.source + ').', [['Certificate ID', payload.id]], null, null, '', '');
              return;
            }
            var row = Object.assign({ 'Certificate ID': payload.id, 'Issued Date': payload.iss }, payload.d || {});
            var meta = [['Certificate ID', payload.id], ['Issuer Key', payload.k], ['Issued Date', payload.iss], ['Revocation Check', rev.source]];
            Object.keys(payload.d || {}).forEach(function (k) { meta.push([k, payload.d[k]]); });
            var qrUrl = (CFG.baseUrl || location.origin).replace(/\\/+$/, '') + '/#p=' + tokenMatch[1];
            showResult(true, 'Cryptographically verified by ' + CFG.orgName, 'Ed25519 digital signature verified locally in your browser with zero tampering.', meta, templates[payload.t], row, qrUrl, payload.id);
            return;
          } catch (e) {
            showResult(false, 'Invalid verification token', 'The scanned QR payload could not be decoded.', [], null, null, '', '');
            return;
          }
        }

        // Manual Certificate ID lookup via Google Sheet or Netlify shard index
        var rec = await lookupById(inp);
        if (!rec) {
          showResult(false, 'Certificate not found', 'No record matching ID "' + inp + '" was found in the register.', [], null, null, '', '');
          return;
        }
        if (rec.status === 'revoked') {
          showResult(false, 'Certificate has been revoked', 'Certificate ID ' + rec.id + ' is marked revoked in the Megathil review register.', [['Certificate ID', rec.id]], null, null, '', '');
          return;
        }
        var row2 = Object.assign({ 'Certificate ID': rec.id, 'Issued Date': rec.issued || '' }, rec.row || {});
        var meta2 = [['Certificate ID', rec.id], ['Verification Mode', 'Register Lookup'], ['Issued Date', rec.issued || '—']];
        Object.keys(rec.row || {}).forEach(function (k) { meta2.push([k, rec.row[k]]); });
        showResult(true, 'Verified in ' + CFG.orgName + ' register', 'Certificate ID ' + rec.id + ' is active and valid.', meta2, templates[rec.t], row2, rec.verifyUrl || location.href, rec.id);
      }

      $('#lookup-form').onsubmit = function (e) {
        e.preventDefault();
        runVerify($('#q').value);
      };

      var hashMatch = (location.hash || '').match(/p=([A-Za-z0-9\\-_]+\\.[A-Za-z0-9\\-_]+)/);
      var qParam = new URLSearchParams(location.search).get('id');
      if (hashMatch) { $('#q').value = hashMatch[1]; runVerify(hashMatch[1]); }
      else if (qParam) { $('#q').value = qParam; runVerify(qParam); }
    })();
  </script>
</body>
</html>`;
}

export async function exportNetlifyVerificationZip(params: {
  site: SiteConfig;
  keyBundle: SigningKeyBundle;
  templates: CertTemplate[];
  records: SignedCertificate[];
}): Promise<Blob> {
  const { site, keyBundle, templates, records } = params;
  const zip = new JSZip();

  // 1. Self-contained index.html + locally bundled vendor scripts (no external crypto/PDF CDN risk)
  zip.file('index.html', buildNetlifyPortalHtml({ site, keyBundle }));
  zip.file('vendor/nacl-fast.min.js', naclFastRaw);
  zip.file('vendor/jspdf.umd.min.js', jsPdfRaw);

  // 2. Netlify privacy & security headers + robots.txt
  zip.file(
    '_headers',
    `/*\n  X-Robots-Tag: noindex\n  Referrer-Policy: no-referrer\n  X-Content-Type-Options: nosniff\n  X-Frame-Options: DENY\n`
  );
  zip.file('robots.txt', `User-agent: *\nDisallow: /\n`);

  // 3. Templates map for instant canvas re-rendering
  const tplMap: Record<string, CertTemplate> = {};
  templates.forEach((t) => {
    tplMap[t.id] = t;
  });
  zip.file('templates.json', JSON.stringify(tplMap));

  // 4. Static revoked fallback list
  const revoked = records.filter((r) => r.status === 'revoked').map((r) => r.slug);
  zip.file(
    'revoked.json',
    JSON.stringify({ keyId: keyBundle.keyId, revoked, updatedAt: new Date().toISOString() })
  );

  // 5. Sharded manual-lookup index (256 buckets max, prevents full-directory scraping)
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
      d: r.publicFields,
    };
  });
  Object.keys(shards).forEach((sk) => {
    zip.file(`index/${sk}.json`, JSON.stringify(shards[sk]));
  });

  return zip.generateAsync({ type: 'blob' });
}
