import QRCode from 'qrcode';
import { jsPDF } from 'jspdf';
import JSZip from 'jszip';
import type { CertElement, CertShadow, CertTemplate, SignedCertificate, StudentRow } from '../types/cert';

export interface RenderedBox {
  cx: number;
  cy: number;
  w: number;
  h: number;
  rot: number;
}

export interface TextMetric {
  h: number;
  cx: number;
  cy: number;
  size: number;
  lines: number;
}

export interface QrInfo {
  size: number;
  version: number;
  ecLevel: 'L' | 'M' | 'Q' | 'H';
  length: number;
}

export type HandleId = 'nw' | 'ne' | 'sw' | 'se' | 'e' | 'w';

export interface ElementHandle {
  id: HandleId;
  x: number;
  y: number;
  cursor: string;
}

export interface SnapGuides {
  x?: number[];
  y?: number[];
}

export function getQrInfo(url: string): QrInfo {
  const target = url || 'https://verify-megathil.netlify.app/?id=MGT-2026-0001-PREVIEW';
  const ecLevel: 'L' | 'M' = target.length > 120 ? 'L' : 'M';
  const qr = QRCode.create(target, { errorCorrectionLevel: ecLevel });
  return {
    size: qr.modules.size,
    version: qr.version,
    ecLevel,
    length: target.length,
  };
}

function buildCrispQrCanvas(
  size: number,
  data: Uint8Array,
  fg: string,
  bg: string | undefined,
  style: 'square' | 'round' | undefined,
  targetPx: number
): HTMLCanvasElement {
  // 4-module ISO/IEC 18004 quiet zone around every side guarantees fast phone scanning
  const quietModules = 4;
  const totalModules = size + quietModules * 2;
  const cellPx = Math.max(4, Math.ceil(Math.max(targetPx, 512) / totalModules));
  const dim = totalModules * cellPx;
  const qcv = document.createElement('canvas');
  qcv.width = dim;
  qcv.height = dim;
  const qc = qcv.getContext('2d');
  if (!qc) return qcv;

  qc.imageSmoothingEnabled = false;
  if (bg !== 'transparent') {
    qc.fillStyle = bg || '#ffffff';
    qc.fillRect(0, 0, dim, dim);
  }
  qc.fillStyle = fg || '#000000';
  const rad = style === 'round' ? Math.max(1, cellPx * 0.34) : 0;
  for (let r = 0; r < size; r++) {
    for (let col = 0; col < size; col++) {
      if (data[r * size + col]) {
        const x0 = (col + quietModules) * cellPx;
        const y0 = (r + quietModules) * cellPx;
        if (style === 'round') {
          rrect(qc, x0, y0, cellPx, cellPx, rad);
          qc.fill();
        } else {
          qc.fillRect(x0, y0, cellPx, cellPx);
        }
      }
    }
  }
  return qcv;
}

export function getElementHandles(box: RenderedBox, el: CertElement): ElementHandle[] {
  const rad = (box.rot * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const pad = 6;
  const hw = box.w / 2 + pad;
  const hh = box.h / 2 + pad;
  const toWorld = (lx: number, ly: number) => ({
    x: box.cx + lx * cos - ly * sin,
    y: box.cy + lx * sin + ly * cos,
  });

  if (el.type === 'line') {
    const w = toWorld(-hw, 0);
    const e = toWorld(hw, 0);
    return [
      { id: 'w', x: w.x, y: w.y, cursor: 'ew-resize' },
      { id: 'e', x: e.x, y: e.y, cursor: 'ew-resize' },
    ];
  }

  const corners: ElementHandle[] = [
    { id: 'nw', ...toWorld(-hw, -hh), cursor: 'nwse-resize' },
    { id: 'ne', ...toWorld(hw, -hh), cursor: 'nesw-resize' },
    { id: 'se', ...toWorld(hw, hh), cursor: 'nwse-resize' },
    { id: 'sw', ...toWorld(-hw, hh), cursor: 'nesw-resize' },
  ];

  if (el.type === 'text') {
    corners.push(
      { id: 'w', ...toWorld(-hw, 0), cursor: 'ew-resize' },
      { id: 'e', ...toWorld(hw, 0), cursor: 'ew-resize' }
    );
  }
  return corners;
}

function rrect(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rad = Math.max(0, Math.min(r || 0, Math.abs(w) / 2, Math.abs(h) / 2));
  c.beginPath();
  c.moveTo(x + rad, y);
  c.arcTo(x + w, y, x + w, y + h, rad);
  c.arcTo(x + w, y + h, x, y + h, rad);
  c.arcTo(x, y + h, x, y, rad);
  c.arcTo(x, y, x + w, y, rad);
  c.closePath();
}

function makeGrad(
  c: CanvasRenderingContext2D,
  c1: string,
  c2: string | undefined,
  angle: number | undefined,
  w: number,
  h: number
) {
  const a = ((angle || 0) * Math.PI) / 180;
  const dx = (Math.cos(a) * w) / 2;
  const dy = (Math.sin(a) * h) / 2;
  const g = c.createLinearGradient(-dx, -dy, dx, dy);
  g.addColorStop(0, c1);
  g.addColorStop(1, c2 || c1);
  return g;
}

function applyShadow(c: CanvasRenderingContext2D, s: CertShadow | undefined, S: number) {
  if (s && s.blur > 0) {
    c.shadowColor = s.color || 'rgba(0,0,0,0.35)';
    c.shadowBlur = s.blur * S;
    c.shadowOffsetX = (s.ox || 0) * S;
    c.shadowOffsetY = (s.oy || 0) * S;
  }
}

function place(c: CanvasRenderingContext2D, el: CertElement) {
  c.translate(el.x, el.y);
  c.rotate(((el.rot || 0) * Math.PI) / 180);
  c.globalAlpha = el.opacity == null ? 1 : el.opacity;
}

export function substitutePlaceholders(text: string, row: StudentRow, raw?: boolean): string {
  return String(text || '').replace(/\{\{\s*([^}]+?)\s*\}\}/g, (m, k) => {
    if (raw) return m;
    const key = k.trim();
    if (row[key] != null && row[key] !== '') return String(row[key]);
    const lower = key.toLowerCase();
    for (const rk of Object.keys(row)) {
      if (rk.toLowerCase() === lower && row[rk] != null && row[rk] !== '') {
        return String(row[rk]);
      }
    }
    return '';
  });
}

function fontStr(el: CertElement, size: number, bold?: boolean, ital?: boolean): string {
  return `${el.italic || ital ? 'italic ' : ''}${bold ? '700' : el.weight || '400'} ${size}px "${
    el.font || 'Lora'
  }", sans-serif`;
}

interface TextPart {
  w: string;
  b: boolean;
  i: boolean;
  u: boolean;
  m?: number;
}
interface TextToken {
  parts: TextPart[];
  m: number;
}
interface TextLine {
  tk: TextToken[];
  last: boolean;
  s: number;
}

function tokenize(par: string): TextToken[] {
  const words: TextToken[] = [];
  let bold = false;
  let it = false;
  let un = false;
  let open = false;
  par.split(/(\*\*|\^\^|~~)/).forEach((seg) => {
    if (seg === '**') {
      bold = !bold;
      return;
    }
    if (seg === '^^') {
      it = !it;
      return;
    }
    if (seg === '~~') {
      un = !un;
      return;
    }
    seg.split(' ').forEach((w, j) => {
      if (j > 0) open = false;
      if (w === '') return;
      const q: TextPart = { w, b: bold, i: it, u: un };
      if (open && words.length) words[words.length - 1].parts.push(q);
      else words.push({ parts: [q], m: 0 });
      open = true;
    });
  });
  return words;
}

function layoutText(
  c: CanvasRenderingContext2D,
  el: CertElement,
  row: StudentRow,
  raw?: boolean
) {
  let text = substitutePlaceholders(el.text || '', row, raw);
  if (el.upper) text = text.toUpperCase();
  let size = el.size || 40;
  const maxPx = el.w;
  const wrap = el.wrap !== false;
  let lines: TextLine[] = [];
  (c as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = (el.ls || 0) + 'px';

  const build = () => {
    lines = [];
    c.font = fontStr(el, size, false);
    const s = c.measureText(' ').width;
    text.split('\n').forEach((par) => {
      const tk = tokenize(par);
      tk.forEach((k) => {
        k.m = 0;
        k.parts.forEach((q) => {
          c.font = fontStr(el, size, q.b, q.i);
          q.m = c.measureText(q.w).width;
          k.m += q.m;
        });
      });
      if (!wrap) {
        lines.push({ tk, last: true, s });
        return;
      }
      let cur: TextToken[] = [];
      let cw = 0;
      tk.forEach((k) => {
        const add = (cur.length ? s : 0) + k.m;
        if (cur.length && cw + add > maxPx) {
          lines.push({ tk: cur, last: false, s });
          cur = [k];
          cw = k.m;
        } else {
          cur.push(k);
          cw += add;
        }
      });
      lines.push({ tk: cur, last: true, s });
    });
  };

  const lw = (L: TextLine) => {
    let w = 0;
    L.tk.forEach((k) => {
      w += k.m;
    });
    return w + L.s * Math.max(0, L.tk.length - 1);
  };

  build();
  if (!wrap) {
    let guard = 0;
    while (size > 12 && guard++ < 200 && Math.max(...lines.map(lw)) > maxPx) {
      size -= 2;
      build();
    }
  }
  return { lines, size, lw };
}

function drawText(
  c: CanvasRenderingContext2D,
  el: CertElement,
  row: StudentRow,
  raw: boolean | undefined,
  S: number,
  out: Record<string, TextMetric>
) {
  const L = layoutText(c, el, row, raw);
  const w = el.w;
  const lhPx = L.size * (el.lh || 1.25);
  const h = Math.max(1, L.lines.length) * lhPx;
  const cx = el.x;
  const cy = el.va === 'middle' ? el.y : el.y + h / 2;
  out[el.id] = { h, cx, cy, size: L.size, lines: L.lines.length };

  c.save();
  c.translate(cx, cy);
  c.rotate(((el.rot || 0) * Math.PI) / 180);
  c.globalAlpha = el.opacity == null ? 1 : el.opacity;
  applyShadow(c, el.shadow, S);
  c.fillStyle = el.color || '#000';
  c.textAlign = 'left';
  c.textBaseline = 'middle';
  (c as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = (el.ls || 0) + 'px';

  const top = -h / 2;
  L.lines.forEach((Ln, i) => {
    const ly = top + i * lhPx + lhPx / 2;
    let lineW = Ln.tk.reduce((a, k) => a + k.m, 0) + Ln.s * Math.max(0, Ln.tk.length - 1);
    let sx: number;
    let gap = Ln.s;
    const al = el.align || 'center';
    if (al === 'justify') {
      sx = -w / 2;
      if (!Ln.last && Ln.tk.length > 1) {
        gap = (w - (lineW - Ln.s * (Ln.tk.length - 1))) / (Ln.tk.length - 1);
      }
      lineW = w;
    } else if (al === 'left') sx = -w / 2;
    else if (al === 'right') sx = w / 2 - lineW;
    else sx = -lineW / 2;

    let x = sx;
    Ln.tk.forEach((k, ki) => {
      const nk = Ln.tk[ki + 1];
      k.parts.forEach((q, qi) => {
        c.font = fontStr(el, L.size, q.b, q.i);
        c.fillText(q.w, x, ly);
        if (q.u) {
          const ext = qi === k.parts.length - 1 && nk && nk.parts[0].u ? gap : 0;
          c.save();
          c.shadowColor = 'transparent';
          c.fillRect(x, ly + L.size * 0.42, (q.m || 0) + ext, Math.max(1.5, L.size / 18));
          c.restore();
        }
        x += q.m || 0;
      });
      x += gap;
    });

    if (el.underline && Ln.tk.length) {
      const uw = al === 'justify' && !Ln.last ? w : lineW;
      c.save();
      c.shadowColor = 'transparent';
      c.fillRect(sx, ly + L.size * 0.42, uw, Math.max(1.5, L.size / 18));
      c.restore();
    }
  });
  c.restore();
}

function drawImageEl(
  c: CanvasRenderingContext2D,
  el: CertElement,
  im: HTMLImageElement,
  S: number
) {
  const w = el.w;
  const h = el.h || (w * (im.naturalHeight || im.height || 1)) / Math.max(1, im.naturalWidth || im.width || 1);
  const iw = im.naturalWidth || im.width || 1;
  const ih = im.naturalHeight || im.height || 1;

  c.save();
  place(c, el);
  if (el.flip) c.scale(-1, 1);
  const fit = el.fit || 'contain';
  let dw: number;
  let dh: number;
  if (fit === 'stretch') {
    dw = w;
    dh = h;
  } else {
    const sc = fit === 'cover' ? Math.max(w / iw, h / ih) : Math.min(w / iw, h / ih);
    dw = iw * sc;
    dh = ih * sc;
  }

  let src: HTMLImageElement | HTMLCanvasElement = im;
  if (el.tint) {
    const t = document.createElement('canvas');
    t.width = Math.max(1, Math.round(dw * S));
    t.height = Math.max(1, Math.round(dh * S));
    const tc = t.getContext('2d');
    if (tc) {
      tc.drawImage(im, 0, 0, t.width, t.height);
      tc.globalCompositeOperation = 'source-in';
      tc.fillStyle = el.tint;
      tc.fillRect(0, 0, t.width, t.height);
      src = t;
    }
  }

  if ((el.radius || 0) > 0 || fit === 'cover') {
    rrect(c, -w / 2, -h / 2, w, h, el.radius || 0);
    c.save();
    c.clip();
    c.drawImage(src, -dw / 2, -dh / 2, dw, dh);
    c.restore();
  } else {
    c.drawImage(src, -dw / 2, -dh / 2, dw, dh);
  }

  if ((el.bw || 0) > 0) {
    rrect(c, -w / 2, -h / 2, w, h, el.radius || 0);
    c.lineWidth = el.bw!;
    c.strokeStyle = el.bc || '#000';
    c.stroke();
  }
  c.restore();
}

function drawShapeEl(c: CanvasRenderingContext2D, el: CertElement, S: number) {
  const w = el.w;
  const h = el.h || 100;
  c.save();
  place(c, el);
  const path = () => {
    if (el.kind === 'ellipse') {
      c.beginPath();
      c.ellipse(0, 0, w / 2, h / 2, 0, 0, 2 * Math.PI);
    } else {
      rrect(c, -w / 2, -h / 2, w, h, el.radius || 0);
    }
  };
  const filled = el.fillOn !== false;
  applyShadow(c, el.shadow, S);
  if (filled) {
    path();
    c.fillStyle = el.grad
      ? makeGrad(c, el.fill || '#ccc', el.fill2, el.gradAngle, w, h)
      : el.fill || '#ccc';
    c.fill();
  }
  if ((el.sw || 0) > 0) {
    if (filled) c.shadowColor = 'transparent';
    path();
    c.lineWidth = el.sw!;
    c.strokeStyle = el.stroke || '#000';
    c.stroke();
  }
  c.restore();
}

function drawLineEl(c: CanvasRenderingContext2D, el: CertElement) {
  c.save();
  place(c, el);
  c.strokeStyle = el.color || '#000';
  c.lineWidth = el.th || 2;
  const d = el.dash;
  c.lineCap = d === 'dotted' ? 'round' : 'butt';
  c.setLineDash(
    d === 'dashed'
      ? [(el.th || 2) * 4, (el.th || 2) * 3]
      : d === 'dotted'
        ? [0.01, (el.th || 2) * 2.2]
        : []
  );
  c.beginPath();
  c.moveTo(-el.w / 2, 0);
  c.lineTo(el.w / 2, 0);
  c.stroke();
  c.restore();
}

const imgCache = new Map<string, HTMLImageElement>();

export async function loadTemplateAsset(src: string): Promise<HTMLImageElement | null> {
  if (!src) return null;
  if (imgCache.has(src)) return imgCache.get(src)!;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      imgCache.set(src, img);
      resolve(img);
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export function boxOfElement(
  el: CertElement,
  metrics: Record<string, TextMetric>
): RenderedBox {
  if (el.type === 'text') {
    const m = metrics[el.id];
    const h = m ? m.h : (el.size || 40) * 1.25;
    const cy = m ? m.cy : el.va === 'middle' ? el.y : el.y + h / 2;
    return { cx: el.x, cy, w: el.w, h, rot: el.rot || 0 };
  }
  if (el.type === 'line') {
    return { cx: el.x, cy: el.y, w: el.w, h: Math.max(24, el.th || 4), rot: el.rot || 0 };
  }
  return { cx: el.x, cy: el.y, w: el.w, h: el.h || el.w, rot: el.rot || 0 };
}

export async function renderCertificateCanvas(
  canvas: HTMLCanvasElement,
  tpl: CertTemplate,
  row: StudentRow,
  qrUrl: string,
  opts?: {
    scale?: number;
    raw?: boolean;
    selectedId?: string | null;
    guides?: SnapGuides | null;
    showHandles?: boolean;
  }
): Promise<Record<string, TextMetric>> {
  const S = opts?.scale ?? 1;
  const W = tpl.W || 2000;
  const H = tpl.H || 1414;
  const out: Record<string, TextMetric> = {};

  // Prepare images & QR canvases upfront
  const assetUrls = new Set<string>();
  if (tpl.bg && tpl.assets[tpl.bg]) assetUrls.add(tpl.assets[tpl.bg]);
  tpl.els.forEach((el) => {
    if (!el.hidden && el.type === 'image' && el.src && tpl.assets[el.src]) {
      assetUrls.add(tpl.assets[el.src]);
    }
  });
  await Promise.all(Array.from(assetUrls).map((u) => loadTemplateAsset(u)));

  const qrMatrixMap = new Map<string, { size: number; data: Uint8Array }>();
  for (const el of tpl.els) {
    if (!el.hidden && el.type === 'qr') {
      const targetUrl = qrUrl || 'https://verify-megathil.netlify.app/?id=MGT-2026-0001-PREVIEW';
      const ecLevel = targetUrl.length > 120 ? 'L' : 'M';
      const qr = QRCode.create(targetUrl, { errorCorrectionLevel: ecLevel });
      qrMatrixMap.set(el.id, { size: qr.modules.size, data: qr.modules.data });
    }
  }

  canvas.width = Math.round(W * S);
  canvas.height = Math.round(H * S);
  const c = canvas.getContext('2d');
  if (!c) return out;
  c.setTransform(S, 0, 0, S, 0, 0);

  // Background fill / gradient
  c.save();
  c.translate(W / 2, H / 2);
  c.fillStyle = tpl.bg2
    ? makeGrad(c, tpl.bgColor || '#fff', tpl.bg2, tpl.bgAngle == null ? 90 : tpl.bgAngle, W, H)
    : tpl.bgColor || '#fff';
  c.fillRect(-W / 2, -H / 2, W, H);
  c.restore();

  // Background image cover
  const bgUrl = tpl.bg ? tpl.assets[tpl.bg] : '';
  const bgi = bgUrl ? imgCache.get(bgUrl) : null;
  if (bgi) {
    const iw = bgi.naturalWidth || bgi.width;
    const ih = bgi.naturalHeight || bgi.height;
    const sc = Math.max(W / iw, H / ih);
    c.save();
    c.globalAlpha = tpl.bgOp == null ? 1 : tpl.bgOp;
    c.drawImage(bgi, (W - iw * sc) / 2, (H - ih * sc) / 2, iw * sc, ih * sc);
    c.restore();
  }

  // Border
  const b = tpl.border;
  if (b && b.style && b.style !== 'none') {
    c.save();
    c.strokeStyle = b.color || '#b8892b';
    c.lineWidth = b.w;
    c.strokeRect(b.inset, b.inset, W - 2 * b.inset, H - 2 * b.inset);
    if (b.style === 'double') {
      const i2 = b.inset + b.gap;
      c.lineWidth = Math.max(1, b.w / 4);
      c.strokeRect(i2, i2, W - 2 * i2, H - 2 * i2);
    }
    c.restore();
  }

  // Elements
  for (const el of tpl.els) {
    if (el.hidden) continue;
    if (el.type === 'text') {
      drawText(c, el, row, opts?.raw, S, out);
    } else if (el.type === 'image') {
      const im = el.src ? imgCache.get(tpl.assets[el.src]) : null;
      if (im) drawImageEl(c, el, im, S);
    } else if (el.type === 'shape') {
      drawShapeEl(c, el, S);
    } else if (el.type === 'line') {
      drawLineEl(c, el);
    } else if (el.type === 'qr') {
      const qm = qrMatrixMap.get(el.id);
      if (qm) {
        c.save();
        place(c, el);
        const sz = el.w;
        const qcv = buildCrispQrCanvas(
          qm.size,
          qm.data,
          el.color || '#000000',
          el.qbg || '#ffffff',
          el.qstyle,
          Math.ceil(sz * Math.max(S, 1.5))
        );
        c.imageSmoothingEnabled = false;
        c.drawImage(qcv, -sz / 2, -sz / 2, sz, sz);
        c.imageSmoothingEnabled = true;
        c.restore();
      }
    }
  }

  // Smart snap alignment guides
  if (opts?.guides) {
    c.save();
    c.strokeStyle = '#6366f1';
    c.lineWidth = Math.max(1.5, 2 / Math.max(S, 0.5));
    c.setLineDash([8, 6]);
    (opts.guides.x || []).forEach((gx) => {
      c.beginPath();
      c.moveTo(gx, 0);
      c.lineTo(gx, H);
      c.stroke();
    });
    (opts.guides.y || []).forEach((gy) => {
      c.beginPath();
      c.moveTo(0, gy);
      c.lineTo(W, gy);
      c.stroke();
    });
    c.restore();
  }

  // Selection outline & resize handles
  if (opts?.selectedId) {
    const selEl = tpl.els.find((e) => e.id === opts.selectedId && !e.hidden);
    if (selEl) {
      const box = boxOfElement(selEl, out);
      const invS = 1 / Math.max(S, 0.5);
      c.save();
      c.translate(box.cx, box.cy);
      c.rotate((box.rot * Math.PI) / 180);
      c.strokeStyle = selEl.locked ? '#64748b' : '#4f46e5';
      c.lineWidth = Math.max(2, 2.5 * invS);
      c.setLineDash(selEl.locked ? [6, 6] : [10, 6]);
      c.strokeRect(-box.w / 2 - 6, -box.h / 2 - 6, box.w + 12, box.h + 12);
      c.restore();

      if (opts.showHandles !== false && !selEl.locked) {
        const handles = getElementHandles(box, selEl);
        const hs = Math.max(14, 16 * invS);
        c.save();
        handles.forEach((h) => {
          c.fillStyle = '#ffffff';
          c.strokeStyle = '#4f46e5';
          c.lineWidth = Math.max(2, 2.5 * invS);
          c.fillRect(h.x - hs / 2, h.y - hs / 2, hs, hs);
          c.strokeRect(h.x - hs / 2, h.y - hs / 2, hs, hs);
        });
        c.restore();
      }
    }
  }

  return out;
}

export async function inlineTemplateAssets(tpl: CertTemplate): Promise<CertTemplate> {
  const copy: CertTemplate = JSON.parse(JSON.stringify(tpl));
  const entries = Object.entries(copy.assets || {});
  await Promise.all(
    entries.map(async ([k, url]) => {
      if (url.startsWith('data:')) return;
      try {
        const res = await fetch(url);
        const blob = await res.blob();
        const dataUrl = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || url));
          reader.readAsDataURL(blob);
        });
        copy.assets[k] = dataUrl;
      } catch {
        // keep original URL on error
      }
    })
  );
  return copy;
}

export async function exportSinglePdf(
  tpl: CertTemplate,
  row: StudentRow,
  qrUrl: string,
  filename: string
): Promise<void> {
  const cv = document.createElement('canvas');
  await renderCertificateCanvas(cv, tpl, row, qrUrl, { scale: 1 });
  const pdf = new jsPDF({
    orientation: tpl.mmW >= tpl.mmH ? 'l' : 'p',
    unit: 'mm',
    format: [tpl.mmW, tpl.mmH],
  });
  pdf.addImage(cv.toDataURL('image/jpeg', 0.94), 'JPEG', 0, 0, tpl.mmW, tpl.mmH);
  pdf.save(filename.endsWith('.pdf') ? filename : `${filename}.pdf`);
}

export async function exportBatchIndividualPdfZip(
  tpl: CertTemplate,
  records: SignedCertificate[],
  onProgress?: (done: number, total: number) => void
): Promise<Blob> {
  const zip = new JSZip();
  const cv = document.createElement('canvas');

  for (let i = 0; i < records.length; i++) {
    const rec = records[i];
    await renderCertificateCanvas(cv, tpl, rec.row, rec.verifyUrl, { scale: 1 });
    const pdf = new jsPDF({
      orientation: tpl.mmW >= tpl.mmH ? 'l' : 'p',
      unit: 'mm',
      format: [tpl.mmW, tpl.mmH],
    });
    pdf.addImage(cv.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, tpl.mmW, tpl.mmH);
    const safeName = String(rec.row['Student Name'] || rec.id)
      .trim()
      .replace(/[^A-Za-z0-9._-]+/g, '_');
    zip.file(`${rec.id}_${safeName}.pdf`, pdf.output('arraybuffer'));
    onProgress?.(i + 1, records.length);
  }
  return zip.generateAsync({ type: 'blob' });
}

export async function exportCombinedPrintPdf(
  tpl: CertTemplate,
  records: SignedCertificate[],
  onProgress?: (done: number, total: number) => void
): Promise<Blob> {
  const cv = document.createElement('canvas');
  const pdf = new jsPDF({
    orientation: tpl.mmW >= tpl.mmH ? 'l' : 'p',
    unit: 'mm',
    format: [tpl.mmW, tpl.mmH],
  });

  for (let i = 0; i < records.length; i++) {
    if (i > 0) pdf.addPage([tpl.mmW, tpl.mmH], tpl.mmW >= tpl.mmH ? 'l' : 'p');
    await renderCertificateCanvas(cv, tpl, records[i].row, records[i].verifyUrl, { scale: 1 });
    pdf.addImage(cv.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, tpl.mmW, tpl.mmH);
    onProgress?.(i + 1, records.length);
  }
  return pdf.output('blob');
}
