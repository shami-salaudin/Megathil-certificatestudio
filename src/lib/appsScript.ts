import type { CertTemplate, SignedCertificate, SiteConfig } from '../types/cert';

export function buildAppsScriptSource(publicKeyB64: string, keyId: string): string {
  return `/**
 * Megathil CertSign — Google Sheet Team Review & Revocation Register
 * 1. Open your Google Sheet -> Extensions -> Apps Script
 * 2. Paste this entire file and set ADMIN_KEY below (do NOT leave the default)
 * 3. Deploy -> New deployment -> Web app (Execute as: Me, Who has access: Anyone)
 */
var ADMIN_KEY = 'REPLACE-WITH-LONG-RANDOM-ADMIN-SECRET';
var TRUSTED_PUBLIC_KEY = '${publicKeyB64}';
var TRUSTED_KEY_ID = '${keyId}';

var CERT_HEAD = [
  'Slug',
  'Certificate ID',
  'Student Name',
  'Department',
  'Year',
  'Program',
  'Status',
  'Template',
  'Issued At',
  'Key ID',
  'Verify URL',
  'Public JSON',
  'Updated At'
];

function ss_() { return SpreadsheetApp.getActiveSpreadsheet(); }
function cache_() { return CacheService.getScriptCache(); }

function sheet_(name, head) {
  var s = ss_().getSheetByName(name);
  if (!s) {
    s = ss_().insertSheet(name);
    s.getRange(1, 1, 1, head.length).setValues([head]);
    s.getRange(1, 1, 1, head.length).setFontWeight('bold');
    s.getRange(1, 1, 5000, head.length).setNumberFormat('@');
    if (s.setFrozenRows) s.setFrozenRows(1);
  }
  return s;
}

function out_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function slug_(id) {
  return String(id == null ? '' : id)
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9._-]+/g, '_');
}

function clearCaches_() {
  cache_().removeAll(['cfg_v2', 'rev_v2']);
}

function logAudit_(action, summary, count) {
  var log = sheet_('AuditLog', ['Timestamp', 'Action', 'Summary', 'Records']);
  log.appendRow([new Date().toISOString(), action, summary, String(count || 0)]);
}

/* Optional: Install an "On edit" trigger in Apps Script so manual edits to Status clear cache immediately */
function onEdit(e) {
  clearCaches_();
}

/* ---------- PUBLIC ENDPOINTS (Netlify Portal calls these) ---------- */
function doGet(e) {
  try {
    var p = (e && e.parameter) || {};
    var a = p.action || 'verify';

    if (a === 'revocations') {
      var cachedRev = cache_().get('rev_v2');
      if (cachedRev) return ContentService.createTextOutput(cachedRev).setMimeType(ContentService.MimeType.JSON);
      var s = sheet_('Certificates', CERT_HEAD);
      var last = s.getLastRow();
      var revoked = [];
      if (last >= 2) {
        var slugsAndStatus = s.getRange(2, 1, last - 1, 7).getValues();
        for (var i = 0; i < slugsAndStatus.length; i++) {
          if (String(slugsAndStatus[i][6] || '').trim().toLowerCase() === 'revoked') {
            revoked.push(String(slugsAndStatus[i][0]));
          }
        }
      }
      var revPayload = JSON.stringify({ revoked: revoked, keyId: TRUSTED_KEY_ID, updatedAt: new Date().toISOString() });
      cache_().put('rev_v2', revPayload, 300);
      return ContentService.createTextOutput(revPayload).setMimeType(ContentService.MimeType.JSON);
    }

    if (a === 'verify') {
      var slug = slug_(p.id);
      if (!slug) return out_({ found: false });
      var s = sheet_('Certificates', CERT_HEAD);
      var last = s.getLastRow();
      if (last < 2) return out_({ found: false });
      // Fast TextFinder lookup on column A instead of loading entire sheet into memory
      var finder = s.getRange(2, 1, last - 1, 1).createTextFinder(slug).matchEntireCell(true);
      var cell = finder.findNext();
      if (!cell) return out_({ found: false });
      var rowIdx = cell.getRow();
      var r = s.getRange(rowIdx, 1, 1, 13).getValues()[0];
      var pub = {};
      try { pub = JSON.parse(r[11] || '{}'); } catch (err) {}
      return out_({
        found: true,
        id: String(r[1]),
        status: String(r[6] || 'valid').trim().toLowerCase(),
        t: String(r[7]),
        issued: String(r[8]),
        keyId: String(r[9] || TRUSTED_KEY_ID),
        verifyUrl: String(r[10] || ''),
        row: pub
      });
    }

    if (a === 'template') {
      var tKey = String(p.t || '');
      if (!tKey) return out_({ found: false });
      var cacheKey = 'tpl_' + slug_(tKey);
      var cachedTpl = cache_().get(cacheKey);
      if (cachedTpl) return ContentService.createTextOutput(cachedTpl).setMimeType(ContentService.MimeType.JSON);
      var ts = sheet_('Templates', ['Key', 'Part', 'Data']);
      var tLast = ts.getLastRow();
      if (tLast < 2) return out_({ found: false });
      var parts = [];
      ts.getRange(2, 1, tLast - 1, 3).getValues().forEach(function (r) {
        if (String(r[0]) === tKey) parts.push([Number(r[1]), String(r[2])]);
      });
      if (!parts.length) return out_({ found: false });
      parts.sort(function (x, y) { return x[0] - y[0]; });
      var tplJson = JSON.stringify({ found: true, tpl: JSON.parse(parts.map(function (x) { return x[1]; }).join('')) });
      if (tplJson.length < 95000) cache_().put(cacheKey, tplJson, 21600);
      return ContentService.createTextOutput(tplJson).setMimeType(ContentService.MimeType.JSON);
    }

    if (a === 'config') {
      var cachedCfg = cache_().get('cfg_v2');
      if (cachedCfg) return ContentService.createTextOutput(cachedCfg).setMimeType(ContentService.MimeType.JSON);
      var cs = sheet_('Config', ['Key', 'Value']);
      var cLast = cs.getLastRow();
      var site = {};
      if (cLast >= 2) {
        cs.getRange(2, 1, cLast - 1, 2).getValues().forEach(function (r) {
          if (String(r[0]) === 'site') { try { site = JSON.parse(r[1]); } catch (err) {} }
        });
      }
      var cfgPayload = JSON.stringify({ site: site, publicKey: TRUSTED_PUBLIC_KEY, keyId: TRUSTED_KEY_ID });
      cache_().put('cfg_v2', cfgPayload, 21600);
      return ContentService.createTextOutput(cfgPayload).setMimeType(ContentService.MimeType.JSON);
    }

    return out_({ error: 'unknown action' });
  } catch (err) {
    return out_({ error: String(err) });
  }
}

/* ---------- PRIVATE ENDPOINTS (Studio writes here with ADMIN_KEY) ---------- */
function doPost(e) {
  var lock = LockService.getScriptLock();
  var locked = false;
  try {
    var b = JSON.parse(e.postData.contents);
    if (!ADMIN_KEY || ADMIN_KEY === 'REPLACE-WITH-LONG-RANDOM-ADMIN-SECRET') {
      return out_({ ok: false, error: 'Set a custom ADMIN_KEY inside Apps Script first.' });
    }
    if (b.key !== ADMIN_KEY) return out_({ ok: false, error: 'Invalid admin key' });
    lock.waitLock(30000);
    locked = true;

    if (b.action === 'ping') {
      var s = sheet_('Certificates', CERT_HEAD);
      return out_({ ok: true, count: Math.max(0, s.getLastRow() - 1), keyId: TRUSTED_KEY_ID });
    }
    if (b.action === 'publish') return out_(publish_(b));
    if (b.action === 'status') return out_(status_(b));
    if (b.action === 'clearCache') { clearCaches_(); return out_({ ok: true }); }

    return out_({ ok: false, error: 'unknown action' });
  } catch (err) {
    return out_({ ok: false, error: String(err) });
  } finally {
    if (locked) { try { lock.releaseLock(); } catch (x) {} }
  }
}

function publish_(b) {
  var s = sheet_('Certificates', CERT_HEAD);
  var last = s.getLastRow();
  var existing = {};
  if (last >= 2) {
    s.getRange(2, 1, last - 1, 12).getValues().forEach(function (r, idx) {
      existing[String(r[0])] = { row: idx + 2, json: String(r[11]) };
    });
  }

  var recs = b.records || [];
  var dups = [];
  recs.forEach(function (r) {
    var k = slug_(r.id);
    var ex = existing[k];
    if (ex && ex.json !== JSON.stringify(r.publicFields)) dups.push(r.id);
  });
  if (dups.length && !b.overwrite) {
    return { ok: false, duplicates: dups.slice(0, 50), duplicateCount: dups.length };
  }

  var now = new Date().toISOString();
  var toAdd = [];
  var added = 0, updated = 0, skipped = 0;

  recs.forEach(function (r) {
    var k = slug_(r.id);
    if (!k) return;
    var pubStr = JSON.stringify(r.publicFields || {});
    var line = [
      k,
      String(r.id),
      String((r.publicFields && r.publicFields['Student Name']) || ''),
      String((r.publicFields && r.publicFields['Department']) || ''),
      String((r.publicFields && r.publicFields['Year']) || ''),
      String((r.publicFields && r.publicFields['Program']) || ''),
      r.status === 'revoked' ? 'revoked' : 'valid',
      String(r.templateId || ''),
      String(r.issuedAt || ''),
      String(r.keyId || TRUSTED_KEY_ID),
      String(r.verifyUrl || ''),
      pubStr,
      now
    ];
    var ex = existing[k];
    if (ex) {
      if (ex.json === pubStr) { skipped++; return; }
      s.getRange(ex.row, 1, 1, line.length).setValues([line]);
      updated++;
    } else {
      toAdd.push(line);
      added++;
    }
  });

  if (toAdd.length) {
    s.getRange(s.getLastRow() + 1, 1, toAdd.length, CERT_HEAD.length).setValues(toAdd);
  }

  if (b.site) {
    var cs = sheet_('Config', ['Key', 'Value']);
    var cLast = cs.getLastRow();
    var foundRow = -1;
    if (cLast >= 2) {
      cs.getRange(2, 1, cLast - 1, 1).getValues().forEach(function (r, i) {
        if (String(r[0]) === 'site') foundRow = i + 2;
      });
    }
    var cfgVal = JSON.stringify(b.site);
    if (foundRow > 0) cs.getRange(foundRow, 2).setValue(cfgVal);
    else cs.appendRow(['site', cfgVal]);
  }

  if (b.template) {
    var ts = sheet_('Templates', ['Key', 'Part', 'Data']);
    var tKey = String(b.template.id || 'default');
    var raw = JSON.stringify(b.template);
    var tLast = ts.getLastRow();
    if (tLast >= 2) {
      var rows = ts.getRange(2, 1, tLast - 1, 3).getValues();
      for (var d = rows.length - 1; d >= 0; d--) {
        if (String(rows[d][0]) === tKey) ts.deleteRow(d + 2);
      }
    }
    var chunks = [];
    for (var pos = 0; pos < raw.length; pos += 45000) {
      chunks.push([tKey, String(chunks.length), raw.slice(pos, pos + 45000)]);
    }
    if (chunks.length) ts.getRange(ts.getLastRow() + 1, 1, chunks.length, 3).setValues(chunks);
    cache_().remove('tpl_' + slug_(tKey));
  }

  clearCaches_();
  logAudit_('PUBLISH', 'Added ' + added + ', Updated ' + updated + ', Skipped ' + skipped, added + updated);
  return { ok: true, added: added, updated: updated, skipped: skipped };
}

function status_(b) {
  var s = sheet_('Certificates', CERT_HEAD);
  var last = s.getLastRow();
  var changed = 0, missing = [];
  if (last >= 2) {
    (b.updates || []).forEach(function (u) {
      var slug = slug_(u.id);
      var cell = s.getRange(2, 1, last - 1, 1).createTextFinder(slug).matchEntireCell(true).findNext();
      if (cell) {
        var r = cell.getRow();
        s.getRange(r, 7).setValue(u.status === 'revoked' ? 'revoked' : 'valid');
        s.getRange(r, 13).setValue(new Date().toISOString());
        changed++;
      } else {
        missing.push(u.id);
      }
    });
  }
  clearCaches_();
  logAudit_('STATUS', 'Updated ' + changed + ' status records', changed);
  return { ok: true, changed: changed, missing: missing };
}
`;
}

export async function pingSheetApi(
  sheetApiUrl: string,
  adminKey: string
): Promise<{ ok: boolean; count?: number; keyId?: string; error?: string }> {
  const res = await fetch(sheetApiUrl.trim(), {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ action: 'ping', key: adminKey }),
  });
  return res.json();
}

export async function publishBatchToSheet(params: {
  sheetApiUrl: string;
  adminKey: string;
  records: SignedCertificate[];
  template: CertTemplate;
  site: SiteConfig;
  overwrite?: boolean;
}): Promise<{
  ok: boolean;
  added?: number;
  updated?: number;
  skipped?: number;
  duplicateCount?: number;
  error?: string;
}> {
  const { sheetApiUrl, adminKey, records, template, site, overwrite } = params;
  const res = await fetch(sheetApiUrl.trim(), {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({
      action: 'publish',
      key: adminKey,
      overwrite: !!overwrite,
      site: {
        orgName: site.orgName,
        baseUrl: site.baseUrl,
        allowedPublicFields: site.allowedPublicFields,
        allowDownloads: site.allowDownloads,
        headline: site.headline,
        footer: site.footer,
      },
      template,
      records: records.map((r) => ({
        id: r.id,
        status: r.status,
        templateId: r.templateId,
        issuedAt: r.issuedAt,
        keyId: r.keyId,
        verifyUrl: r.verifyUrl,
        publicFields: r.publicFields,
      })),
    }),
  });
  return res.json();
}

export async function updateSheetCertificateStatus(params: {
  sheetApiUrl: string;
  adminKey: string;
  updates: { id: string; status: 'valid' | 'revoked' }[];
}): Promise<{ ok: boolean; changed?: number; missing?: string[]; error?: string }> {
  const res = await fetch(params.sheetApiUrl.trim(), {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({
      action: 'status',
      key: params.adminKey,
      updates: params.updates,
    }),
  });
  return res.json();
}
