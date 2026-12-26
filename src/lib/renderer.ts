import QRCode from 'qrcode';
import { jsPDF } from 'jspdf';
import JSZip from 'jszip';
import type { CertElement, CertTemplate, SignedCertificate, StudentRow } from '../types/cert';

export function interpolateText(templateStr: string, row: StudentRow): string {
  return String(templateStr || '').replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_, key) => {
    const k = key.trim();
    if (row[k] != null && row[k] !== '') return String(row[k]);
    const lower = k.toLowerCase();
    for (const rk of Object.keys(row)) {
      if (rk.toLowerCase() === lower && row[rk] != null && row[rk] !== '') {
        return String(row[rk]);
      }
    }
    return `{{${k}}}`;
  });
}

interface TextRun {
  text: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
}

function parseRuns(line: string, baseBold: boolean, baseItalic: boolean, baseUnderline: boolean): TextRun[] {
  const runs: TextRun[] = [];
  const tokenRe = /(\*\*[^*]+\*\*|\^\^[^^]+\^\^|~~[^~]+~~)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = tokenRe.exec(line)) !== null) {
    if (m.index > last) {
      runs.push({
        text: line.slice(last, m.index),
        bold: baseBold,
        italic: baseItalic,
        underline: baseUnderline,
      });
    }
    const tok = m[0];
    if (tok.startsWith('**')) {
      runs.push({ text: tok.slice(2, -2), bold: true, italic: baseItalic, underline: baseUnderline });
    } else if (tok.startsWith('^^')) {
      runs.push({ text: tok.slice(2, -2), bold: baseBold, italic: true, underline: baseUnderline });
    } else if (tok.startsWith('~~')) {
      runs.push({ text: tok.slice(2, -2), bold: baseBold, italic: baseItalic, underline: true });
    }
    last = m.index + tok.length;
  }
  if (last < line.length) {
    runs.push({
      text: line.slice(last),
      bold: baseBold,
      italic: baseItalic,
      underline: baseUnderline,
    });
  }
  return runs;
}

function drawOrnament(ctx: CanvasRenderingContext2D, el: CertElement): void {
  const color = el.color || '#C59B42';
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;

  if (el.ornament === 'corners') {
    const len = 46;
    const pad = 10;
    const corners: [number, number, number, number][] = [
      [el.x, el.y, 1, 1],
      [el.x + el.w, el.y, -1, 1],
      [el.x, el.y + el.h, 1, -1],
      [el.x + el.w, el.y + el.h, -1, -1],
    ];
    ctx.lineWidth = 3;
    for (const [cx, cy, dx, dy] of corners) {
      ctx.beginPath();
      ctx.moveTo(cx, cy + dy * len);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx + dx * len, cy);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx + dx * pad, cy + dy * pad, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (el.ornament === 'divider') {
    const cy = el.y + el.h / 2;
    const cx = el.x + el.w / 2;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(el.x, cy);
    ctx.lineTo(cx - 26, cy);
    ctx.moveTo(cx + 26, cy);
    ctx.lineTo(el.x + el.w, cy);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(cx, cy - 8);
    ctx.lineTo(cx + 10, cy);
    ctx.lineTo(cx, cy + 8);
    ctx.lineTo(cx - 10, cy);
    ctx.closePath();
    ctx.fill();
  } else if (el.ornament === 'seal') {
    const cx = el.x + el.w / 2;
    const cy = el.y + el.h / 2;
    const r = Math.min(el.w, el.h) / 2 - 4;
    ctx.lineWidth = 3;
    ctx.beginPath();
    const teeth = 24;
    for (let i = 0; i <= teeth * 2; i++) {
      const ang = (i * Math.PI) / teeth;
      const rad = i % 2 === 0 ? r : r - 6;
      const px = cx + Math.cos(ang) * rad;
      const py = cy + Math.sin(ang) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();

    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, r - 14, 0, Math.PI * 2);
    ctx.stroke();

    ctx.font = '700 13px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('ED25519', cx, cy - 8);
    ctx.font = '600 11px "DM Sans", sans-serif';
    ctx.fillText('SIGNED', cx, cy + 9);
  }
  ctx.restore();
}

function drawFormattedText(
  ctx: CanvasRenderingContext2D,
  el: CertElement,
  row: StudentRow
): void {
  const raw = interpolateText(el.text || '', row);
  const lines = raw.split(/\r?\n/);
  const fontName = el.font || 'DM Sans';
  const size = el.size || 24;
  const lineH = size * (el.lineHeight || 1.35);
  const align = el.align || 'left';
  const color = el.color || '#0F172A';
  const letterSpacing = el.letterSpacing || 0;

  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.textBaseline = 'alphabetic';

  const setFont = (bold: boolean, italic: boolean) => {
    const style = italic ? 'italic ' : '';
    const weight = bold ? '700 ' : '400 ';
    ctx.font = `${style}${weight}${size}px "${fontName}", sans-serif`;
  };

  const measureTextSpacing = (txt: string, bold: boolean, italic: boolean) => {
    setFont(bold, italic);
    if (!letterSpacing) return ctx.measureText(txt).width;
    let w = 0;
    for (let i = 0; i < txt.length; i++) {
      w += ctx.measureText(txt[i]).width + (i < txt.length - 1 ? letterSpacing : 0);
    }
    return w;
  };

  const drawTextSpacing = (txt: string, x: number, y: number, bold: boolean, italic: boolean) => {
    setFont(bold, italic);
    if (!letterSpacing) {
      ctx.fillText(txt, x, y);
      return ctx.measureText(txt).width;
    }
    let cur = x;
    for (let i = 0; i < txt.length; i++) {
      ctx.fillText(txt[i], cur, y);
      cur += ctx.measureText(txt[i]).width + (i < txt.length - 1 ? letterSpacing : 0);
    }
    return cur - x;
  };

  // Word-wrap runs per paragraph
  interface WrappedLine {
    runs: TextRun[];
    width: number;
  }
  const wrapped: WrappedLine[] = [];

  for (const para of lines) {
    const runs = parseRuns(para, !!el.bold, !!el.italic, !!el.underline);
    let currentRuns: TextRun[] = [];
    let currentWidth = 0;

    for (const run of runs) {
      const words = run.text.split(/(\s+)/);
      for (const word of words) {
        if (!word) continue;
        const w = measureTextSpacing(word, run.bold, run.italic);
        if (currentWidth + w > el.w && currentRuns.length > 0 && word.trim() !== '') {
          wrapped.push({ runs: currentRuns, width: currentWidth });
          currentRuns = [];
          currentWidth = 0;
          if (word.trim() === '') continue;
        }
        const prev = currentRuns[currentRuns.length - 1];
        if (
          prev &&
          prev.bold === run.bold &&
          prev.italic === run.italic &&
          prev.underline === run.underline
        ) {
          prev.text += word;
        } else {
          currentRuns.push({ ...run, text: word });
        }
        currentWidth += w;
      }
    }
    wrapped.push({ runs: currentRuns, width: currentWidth });
  }

  let curY = el.y + size;
  for (const wl of wrapped) {
    let startX = el.x;
    if (align === 'center') startX = el.x + (el.w - wl.width) / 2;
    else if (align === 'right') startX = el.x + (el.w - wl.width);

    let cursorX = startX;
    for (const run of wl.runs) {
      const rw = drawTextSpacing(run.text, cursorX, curY, run.bold, run.italic);
      if (run.underline) {
        ctx.lineWidth = Math.max(1, size * 0.055);
        ctx.beginPath();
        ctx.moveTo(cursorX, curY + size * 0.14);
        ctx.lineTo(cursorX + rw, curY + size * 0.14);
        ctx.stroke();
      }
      cursorX += rw;
    }
    curY += lineH;
  }
  ctx.restore();
}

const imageCache = new Map<string, HTMLImageElement>();

async function loadImageCached(src: string): Promise<HTMLImageElement | null> {
  if (!src) return null;
  if (imageCache.has(src)) return imageCache.get(src)!;
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      imageCache.set(src, img);
      resolve(img);
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export async function renderCertificateCanvas(
  canvas: HTMLCanvasElement,
  template: CertTemplate,
  row: StudentRow,
  qrTargetUrl: string,
  options?: { scale?: number; selectedId?: string | null }
): Promise<void> {
  const scale = options?.scale ?? 1;
  const width = Math.round(template.pxW * scale);
  const height = Math.round(template.pxH * scale);
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.save();
  ctx.scale(scale, scale);

  // Canvas background
  ctx.fillStyle = template.bg || '#FFFFFF';
  ctx.fillRect(0, 0, template.pxW, template.pxH);

  // Preload images & QR offscreen canvas in parallel
  const qrCanvasCache = new Map<string, HTMLCanvasElement>();
  await Promise.all(
    template.elements.map(async (el) => {
      if (el.hidden) return;
      if (el.type === 'image' && el.src) {
        await loadImageCached(el.src);
      } else if (el.type === 'qr') {
        const qcv = document.createElement('canvas');
        await QRCode.toCanvas(qcv, qrTargetUrl || 'https://verify-megathil.netlify.app/', {
          width: Math.max(200, Math.round(el.w)),
          margin: 1,
          errorCorrectionLevel: 'M',
          color: {
            dark: el.qrDark || '#0F172A',
            light: el.qrLight || '#FFFFFF',
          },
        });
        qrCanvasCache.set(el.id, qcv);
      }
    })
  );

  for (const el of template.elements) {
    if (el.hidden) continue;
    ctx.save();
    if (el.opacity != null && el.opacity < 1) ctx.globalAlpha = el.opacity;

    if (el.type === 'rect') {
      if (el.fill && el.fill !== 'transparent') {
        ctx.fillStyle = el.fill;
        ctx.fillRect(el.x, el.y, el.w, el.h);
      }
      if (el.stroke && el.stroke !== 'transparent' && (el.strokeWidth ?? 1) > 0) {
        ctx.strokeStyle = el.stroke;
        ctx.lineWidth = el.strokeWidth ?? 2;
        ctx.strokeRect(el.x, el.y, el.w, el.h);
      }
    } else if (el.type === 'line') {
      ctx.strokeStyle = el.stroke || '#0F172A';
      ctx.lineWidth = el.strokeWidth ?? 2;
      ctx.beginPath();
      ctx.moveTo(el.x, el.y);
      ctx.lineTo(el.x + el.w, el.y);
      ctx.stroke();
    } else if (el.type === 'ornament') {
      drawOrnament(ctx, el);
    } else if (el.type === 'text') {
      drawFormattedText(ctx, el, row);
    } else if (el.type === 'image' && el.src) {
      const img = imageCache.get(el.src);
      if (img) ctx.drawImage(img, el.x, el.y, el.w, el.h);
    } else if (el.type === 'qr') {
      const qcv = qrCanvasCache.get(el.id);
      if (qcv) {
        ctx.fillStyle = el.qrLight || '#FFFFFF';
        ctx.fillRect(el.x - 4, el.y - 4, el.w + 8, el.h + 8);
        ctx.drawImage(qcv, el.x, el.y, el.w, el.h);
      }
    }

    if (options?.selectedId && el.id === options.selectedId) {
      ctx.strokeStyle = '#4F46E5';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([8, 6]);
      ctx.strokeRect(el.x - 4, el.y - 4, el.w + 8, Math.max(el.h, 24) + 8);
      ctx.setLineDash([]);
    }

    ctx.restore();
  }

  ctx.restore();
}

export async function exportSinglePdf(
  template: CertTemplate,
  row: StudentRow,
  qrTargetUrl: string,
  filename: string
): Promise<void> {
  const cv = document.createElement('canvas');
  await renderCertificateCanvas(cv, template, row, qrTargetUrl, { scale: 1 });
  const pdf = new jsPDF({
    orientation: template.mmW >= template.mmH ? 'l' : 'p',
    unit: 'mm',
    format: [template.mmW, template.mmH],
  });
  pdf.addImage(cv.toDataURL('image/jpeg', 0.94), 'JPEG', 0, 0, template.mmW, template.mmH);
  pdf.save(filename.endsWith('.pdf') ? filename : `${filename}.pdf`);
}

export async function exportBatchIndividualPdfZip(
  template: CertTemplate,
  records: SignedCertificate[],
  onProgress?: (done: number, total: number) => void
): Promise<Blob> {
  const zip = new JSZip();
  const cv = document.createElement('canvas');

  for (let i = 0; i < records.length; i++) {
    const rec = records[i];
    await renderCertificateCanvas(cv, template, rec.row, rec.verifyUrl, { scale: 1 });
    const pdf = new jsPDF({
      orientation: template.mmW >= template.mmH ? 'l' : 'p',
      unit: 'mm',
      format: [template.mmW, template.mmH],
    });
    pdf.addImage(cv.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, template.mmW, template.mmH);
    const ab = pdf.output('arraybuffer');
    const safeName = String(rec.row['Student Name'] || rec.id)
      .trim()
      .replace(/[^A-Za-z0-9._-]+/g, '_');
    zip.file(`${rec.id}_${safeName}.pdf`, ab);
    onProgress?.(i + 1, records.length);
  }

  return zip.generateAsync({ type: 'blob' });
}

export async function exportCombinedPrintPdf(
  template: CertTemplate,
  records: SignedCertificate[],
  onProgress?: (done: number, total: number) => void
): Promise<Blob> {
  const cv = document.createElement('canvas');
  const pdf = new jsPDF({
    orientation: template.mmW >= template.mmH ? 'l' : 'p',
    unit: 'mm',
    format: [template.mmW, template.mmH],
  });

  for (let i = 0; i < records.length; i++) {
    if (i > 0) pdf.addPage([template.mmW, template.mmH], template.mmW >= template.mmH ? 'l' : 'p');
    await renderCertificateCanvas(cv, template, records[i].row, records[i].verifyUrl, { scale: 1 });
    pdf.addImage(cv.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, template.mmW, template.mmH);
    onProgress?.(i + 1, records.length);
  }

  return pdf.output('blob');
}
