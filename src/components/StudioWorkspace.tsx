import React, { useEffect, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowUp,
  Copy,
  Download,
  Eye,
  EyeOff,
  ImagePlus,
  Plus,
  QrCode,
  Trash2,
  Type,
  Upload,
} from 'lucide-react';
import { exportSinglePdf, renderCertificateCanvas } from '../lib/renderer';
import type { CertElement, CertTemplate, SignedCertificate, StudentRow } from '../types/cert';

interface StudioWorkspaceProps {
  templates: CertTemplate[];
  activeTemplateId: string;
  onSelectTemplate: (id: string) => void;
  onUpdateTemplate: (tpl: CertTemplate) => void;
  onImportTemplate: (tpl: CertTemplate) => void;
  previewRow: StudentRow;
  previewRecord?: SignedCertificate | null;
  baseUrl: string;
}

const FONT_OPTIONS = [
  'Plus Jakarta Sans',
  'DM Sans',
  'Cormorant Garamond',
  'Playfair Display',
  'Cinzel',
  'Nunito Sans',
  'Baloo 2',
  'JetBrains Mono',
];

const PLACEHOLDERS = [
  '{{Student Name}}',
  '{{Department}}',
  '{{Year}}',
  '{{Program}}',
  '{{Certificate ID}}',
  '{{Issued Date}}',
];

export const StudioWorkspace: React.FC<StudioWorkspaceProps> = ({
  templates,
  activeTemplateId,
  onSelectTemplate,
  onUpdateTemplate,
  onImportTemplate,
  previewRow,
  previewRecord,
  baseUrl,
}) => {
  const activeTemplate = templates.find((t) => t.id === activeTemplateId) || templates[0];
  const [selectedId, setSelectedId] = useState<string | null>(
    activeTemplate?.elements.find((e) => e.type === 'text')?.id || null
  );
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const selectedEl = activeTemplate.elements.find((e) => e.id === selectedId) || null;
  const qrPreviewUrl =
    previewRecord?.verifyUrl ||
    `${baseUrl.replace(/\/+$/, '')}/#p=DEMO_PREVIEW_SIGN_IN_BATCH_TAB`;

  useEffect(() => {
    let cancelled = false;
    const cv = canvasRef.current;
    if (!cv) return;
    const draw = () => {
      if (cancelled) return;
      renderCertificateCanvas(cv, activeTemplate, previewRow, qrPreviewUrl, {
        scale: 0.6,
        selectedId,
      }).catch(() => {});
    };
    draw();
    document.fonts?.ready.then(draw).catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [activeTemplate, previewRow, qrPreviewUrl, selectedId]);

  const updateElement = (id: string, patch: Partial<CertElement>) => {
    onUpdateTemplate({
      ...activeTemplate,
      elements: activeTemplate.elements.map((el) => (el.id === id ? { ...el, ...patch } : el)),
    });
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const cv = canvasRef.current;
    if (!cv) return;
    const rect = cv.getBoundingClientRect();
    const scaleX = activeTemplate.pxW / rect.width;
    const scaleY = activeTemplate.pxH / rect.height;
    const px = (e.clientX - rect.left) * scaleX;
    const py = (e.clientY - rect.top) * scaleY;

    // Hit-test topmost non-hidden element first (prefer text/qr/image over full-canvas frames)
    const candidates = [...activeTemplate.elements].reverse().filter((el) => !el.hidden);
    const hit =
      candidates.find(
        (el) =>
          el.type !== 'rect' &&
          px >= el.x &&
          px <= el.x + el.w &&
          py >= el.y &&
          py <= el.y + Math.max(el.h, 30)
      ) ||
      candidates.find(
        (el) =>
          px >= el.x &&
          px <= el.x + el.w &&
          py >= el.y &&
          py <= el.y + Math.max(el.h, 30)
      );

    if (hit) {
      setSelectedId(hit.id);
      if (!hit.locked) {
        dragRef.current = {
          id: hit.id,
          startX: px,
          startY: py,
          origX: hit.x,
          origY: hit.y,
        };
        cv.setPointerCapture(e.pointerId);
      }
    } else {
      setSelectedId(null);
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    const cv = canvasRef.current;
    if (!drag || !cv) return;
    const rect = cv.getBoundingClientRect();
    const scaleX = activeTemplate.pxW / rect.width;
    const scaleY = activeTemplate.pxH / rect.height;
    const px = (e.clientX - rect.left) * scaleX;
    const py = (e.clientY - rect.top) * scaleY;
    const nx = Math.round(drag.origX + (px - drag.startX));
    const ny = Math.round(drag.origY + (py - drag.startY));
    updateElement(drag.id, { x: nx, y: ny });
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragRef.current && canvasRef.current) {
      try {
        canvasRef.current.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    }
    dragRef.current = null;
  };

  const addTextElement = () => {
    const id = `txt-${Date.now()}`;
    const el: CertElement = {
      id,
      type: 'text',
      label: 'Custom Text',
      x: 440,
      y: 740,
      w: 800,
      h: 48,
      text: 'New Certificate Text',
      font: 'DM Sans',
      size: 26,
      color: '#1B2A47',
      align: 'center',
    };
    onUpdateTemplate({ ...activeTemplate, elements: [...activeTemplate.elements, el] });
    setSelectedId(id);
  };

  const addQrElement = () => {
    const existing = activeTemplate.elements.find((e) => e.type === 'qr');
    if (existing) {
      setSelectedId(existing.id);
      return;
    }
    const id = `qr-${Date.now()}`;
    const el: CertElement = {
      id,
      type: 'qr',
      label: 'Signed Ed25519 QR',
      x: 1344,
      y: 828,
      w: 176,
      h: 176,
      qrDark: '#1B2A47',
      qrLight: '#FFFFFF',
    };
    onUpdateTemplate({ ...activeTemplate, elements: [...activeTemplate.elements, el] });
    setSelectedId(id);
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const img = new Image();
      img.onload = () => {
        const w = 220;
        const h = Math.round((w * img.height) / Math.max(1, img.width));
        const id = `img-${Date.now()}`;
        onUpdateTemplate({
          ...activeTemplate,
          elements: [
            ...activeTemplate.elements,
            {
              id,
              type: 'image',
              label: file.name.slice(0, 22),
              x: 140,
              y: 120,
              w,
              h,
              src: dataUrl,
            },
          ],
        });
        setSelectedId(id);
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const moveLayer = (id: string, dir: -1 | 1) => {
    const idx = activeTemplate.elements.findIndex((e) => e.id === id);
    if (idx < 0) return;
    const next = idx + dir;
    if (next < 0 || next >= activeTemplate.elements.length) return;
    const copy = [...activeTemplate.elements];
    const [item] = copy.splice(idx, 1);
    copy.splice(next, 0, item);
    onUpdateTemplate({ ...activeTemplate, elements: copy });
  };

  const deleteLayer = (id: string) => {
    onUpdateTemplate({
      ...activeTemplate,
      elements: activeTemplate.elements.filter((e) => e.id !== id),
    });
    if (selectedId === id) setSelectedId(null);
  };

  const duplicateTemplate = () => {
    const copy: CertTemplate = {
      ...JSON.parse(JSON.stringify(activeTemplate)),
      id: `custom-${Date.now()}`,
      name: `${activeTemplate.name} (Copy)`,
    };
    onImportTemplate(copy);
  };

  const exportTemplateJson = () => {
    const blob = new Blob([JSON.stringify(activeTemplate, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeTemplate.id}.certdesign.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const importTemplateJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '')) as CertTemplate;
        if (parsed && parsed.elements && parsed.pxW) {
          onImportTemplate({ ...parsed, id: parsed.id || `imported-${Date.now()}` });
        }
      } catch {
        // ignore invalid file
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[270px_1fr_300px] gap-5 items-start">
      {/* Left Sidebar: Templates & Layers */}
      <aside className="bg-white border border-slate-200 rounded-xl p-4 space-y-5">
        <div>
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-sm font-semibold text-slate-900">Templates</h2>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={duplicateTemplate}
                title="Duplicate template"
                className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={exportTemplateJson}
                title="Export .certdesign.json"
                className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100"
              >
                <Download className="w-3.5 h-3.5" />
              </button>
              <label
                title="Import .certdesign.json"
                className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <input type="file" accept=".json" className="hidden" onChange={importTemplateJson} />
              </label>
            </div>
          </div>
          <div className="space-y-1.5">
            {templates.map((tpl) => {
              const active = tpl.id === activeTemplate.id;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => onSelectTemplate(tpl.id)}
                  className={`w-full text-left px-3 py-2 rounded-lg border text-xs transition-colors ${
                    active
                      ? 'bg-indigo-50 border-indigo-200 text-indigo-950 font-semibold'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <div className="truncate">{tpl.name}</div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="pt-4 border-t border-slate-200">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-sm font-semibold text-slate-900">Add Elements</h3>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={addTextElement}
              className="flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-lg border border-slate-200 text-xs text-slate-700 hover:bg-slate-50"
            >
              <Type className="w-3.5 h-3.5" />
              <span>Text</span>
            </button>
            <button
              type="button"
              onClick={addQrElement}
              className="flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-lg border border-slate-200 text-xs text-slate-700 hover:bg-slate-50"
            >
              <QrCode className="w-3.5 h-3.5" />
              <span>QR Seal</span>
            </button>
            <label className="flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-lg border border-slate-200 text-xs text-slate-700 hover:bg-slate-50 cursor-pointer">
              <ImagePlus className="w-3.5 h-3.5" />
              <span>Logo</span>
              <input type="file" accept="image/*" className="hidden" onChange={handleImageUpload} />
            </label>
          </div>
        </div>

        <div className="pt-4 border-t border-slate-200">
          <h3 className="text-sm font-semibold text-slate-900 mb-2">Layers</h3>
          <div className="max-h-72 overflow-y-auto space-y-1 pr-1">
            {[...activeTemplate.elements].reverse().map((el) => {
              const isSel = el.id === selectedId;
              return (
                <div
                  key={el.id}
                  onClick={() => setSelectedId(el.id)}
                  className={`flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-md text-xs cursor-pointer ${
                    isSel ? 'bg-indigo-50 text-indigo-900 font-medium' : 'hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  <span className="truncate flex-1">{el.label}</span>
                  <button
                    type="button"
                    onClick={(ev) => {
                      ev.stopPropagation();
                      updateElement(el.id, { hidden: !el.hidden });
                    }}
                    className="p-1 text-slate-400 hover:text-slate-700"
                    title={el.hidden ? 'Show layer' : 'Hide layer'}
                  >
                    {el.hidden ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </aside>

      {/* Center Canvas Stage */}
      <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
          <div className="text-xs text-slate-600 flex items-center gap-2">
            <span className="font-semibold text-slate-900">{activeTemplate.name}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {activeTemplate.mmW}×{activeTemplate.mmH} mm
            </span>
            <span aria-hidden="true">·</span>
            <span>Drag elements directly on canvas</span>
          </div>
          <button
            type="button"
            onClick={() =>
              exportSinglePdf(
                activeTemplate,
                previewRow,
                qrPreviewUrl,
                `${previewRow['Certificate ID'] || 'certificate-preview'}.pdf`
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Download Sample PDF
          </button>
        </div>

        <div className="bg-slate-100 border border-slate-200 rounded-lg p-3 overflow-hidden">
          <canvas
            ref={canvasRef}
            onPointerDown={handleCanvasPointerDown}
            onPointerMove={handleCanvasPointerMove}
            onPointerUp={handleCanvasPointerUp}
            className="w-full h-auto rounded shadow-sm bg-white cursor-move touch-none"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span>
            Previewing: <strong className="text-slate-800">{previewRow['Student Name']}</strong>
            {' · '}
            {previewRow['Department']}
          </span>
          <span className="font-mono">
            {previewRecord ? 'Signed Ed25519 QR active' : 'Sample preview QR (sign batch in Batch & Sign)'}
          </span>
        </div>
      </section>

      {/* Right Inspector */}
      <aside className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-200">
          <h2 className="text-sm font-semibold text-slate-900">
            {selectedEl ? selectedEl.label : 'Canvas Settings'}
          </h2>
          {selectedEl && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => moveLayer(selectedEl.id, 1)}
                title="Bring forward"
                className="p-1.5 rounded text-slate-500 hover:bg-slate-100"
              >
                <ArrowUp className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => moveLayer(selectedEl.id, -1)}
                title="Send backward"
                className="p-1.5 rounded text-slate-500 hover:bg-slate-100"
              >
                <ArrowDown className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => deleteLayer(selectedEl.id)}
                title="Delete element"
                className="p-1.5 rounded text-red-600 hover:bg-red-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {!selectedEl ? (
          <div className="space-y-3 text-xs">
            <label className="block space-y-1">
              <span className="text-slate-600 font-medium">Template Name</span>
              <input
                type="text"
                value={activeTemplate.name}
                onChange={(e) => onUpdateTemplate({ ...activeTemplate, name: e.target.value })}
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-slate-600 font-medium">Paper Background</span>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={activeTemplate.bg}
                  onChange={(e) => onUpdateTemplate({ ...activeTemplate, bg: e.target.value })}
                  className="h-8 w-12 rounded border border-slate-200 cursor-pointer"
                />
                <span className="font-mono text-slate-700">{activeTemplate.bg}</span>
              </div>
            </label>
            <p className="text-slate-500 pt-2">
              Click any text, border, seal, or QR block on the certificate to inspect and style it.
            </p>
          </div>
        ) : (
          <div className="space-y-3.5 text-xs">
            {selectedEl.type === 'text' && (
              <>
                <label className="block space-y-1">
                  <span className="text-slate-600 font-medium">Text &amp; Placeholders</span>
                  <textarea
                    rows={4}
                    value={selectedEl.text || ''}
                    onChange={(e) => updateElement(selectedEl.id, { text: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md font-sans text-xs"
                  />
                </label>

                <div className="flex flex-wrap gap-1">
                  {PLACEHOLDERS.map((ph) => (
                    <button
                      key={ph}
                      type="button"
                      onClick={() =>
                        updateElement(selectedEl.id, {
                          text: `${selectedEl.text || ''}${selectedEl.text ? ' ' : ''}${ph}`,
                        })
                      }
                      className="px-2 py-1 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 font-mono text-[11px] text-slate-700"
                    >
                      <Plus className="w-2.5 h-2.5 inline mr-0.5" />
                      {ph.replace(/[{}]/g, '')}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1">
                    <span className="text-slate-600 font-medium">Font</span>
                    <select
                      value={selectedEl.font || 'DM Sans'}
                      onChange={(e) => updateElement(selectedEl.id, { font: e.target.value })}
                      className="w-full px-2 py-1.5 border border-slate-200 rounded-md bg-white"
                    >
                      {FONT_OPTIONS.map((f) => (
                        <option key={f} value={f}>
                          {f}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-600 font-medium">Size (px)</span>
                    <input
                      type="number"
                      min={10}
                      max={160}
                      value={selectedEl.size || 24}
                      onChange={(e) =>
                        updateElement(selectedEl.id, { size: Number(e.target.value) || 24 })
                      }
                      className="w-full px-2 py-1.5 border border-slate-200 rounded-md tabular-nums"
                    />
                  </label>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
                    {(['left', 'center', 'right'] as const).map((al) => (
                      <button
                        key={al}
                        type="button"
                        onClick={() => updateElement(selectedEl.id, { align: al })}
                        className={`p-1.5 rounded ${
                          (selectedEl.align || 'left') === al
                            ? 'bg-white text-slate-900 shadow-sm'
                            : 'text-slate-500'
                        }`}
                      >
                        {al === 'left' && <AlignLeft className="w-3.5 h-3.5" />}
                        {al === 'center' && <AlignCenter className="w-3.5 h-3.5" />}
                        {al === 'right' && <AlignRight className="w-3.5 h-3.5" />}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => updateElement(selectedEl.id, { bold: !selectedEl.bold })}
                      className={`px-2.5 py-1.5 rounded border font-bold ${
                        selectedEl.bold
                          ? 'bg-indigo-50 border-indigo-200 text-indigo-900'
                          : 'border-slate-200 text-slate-600'
                      }`}
                    >
                      B
                    </button>
                    <button
                      type="button"
                      onClick={() => updateElement(selectedEl.id, { italic: !selectedEl.italic })}
                      className={`px-2.5 py-1.5 rounded border italic ${
                        selectedEl.italic
                          ? 'bg-indigo-50 border-indigo-200 text-indigo-900'
                          : 'border-slate-200 text-slate-600'
                      }`}
                    >
                      I
                    </button>
                  </div>
                </div>
              </>
            )}

            {(selectedEl.type === 'text' || selectedEl.type === 'ornament') && (
              <label className="block space-y-1">
                <span className="text-slate-600 font-medium">Color</span>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={selectedEl.color || '#1B2A47'}
                    onChange={(e) => updateElement(selectedEl.id, { color: e.target.value })}
                    className="h-8 w-10 rounded border border-slate-200 cursor-pointer"
                  />
                  <span className="font-mono text-slate-700">{selectedEl.color || '#1B2A47'}</span>
                </div>
              </label>
            )}

            {selectedEl.type === 'qr' && (
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-slate-600 font-medium">QR Ink</span>
                  <input
                    type="color"
                    value={selectedEl.qrDark || '#1B2A47'}
                    onChange={(e) => updateElement(selectedEl.id, { qrDark: e.target.value })}
                    className="h-8 w-full rounded border border-slate-200 cursor-pointer"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-600 font-medium">QR Fill</span>
                  <input
                    type="color"
                    value={selectedEl.qrLight || '#FFFFFF'}
                    onChange={(e) => updateElement(selectedEl.id, { qrLight: e.target.value })}
                    className="h-8 w-full rounded border border-slate-200 cursor-pointer"
                  />
                </label>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200">
              <label className="space-y-1">
                <span className="text-slate-500">X</span>
                <input
                  type="number"
                  value={Math.round(selectedEl.x)}
                  onChange={(e) => updateElement(selectedEl.id, { x: Number(e.target.value) })}
                  className="w-full px-2 py-1 border border-slate-200 rounded font-mono tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-500">Y</span>
                <input
                  type="number"
                  value={Math.round(selectedEl.y)}
                  onChange={(e) => updateElement(selectedEl.id, { y: Number(e.target.value) })}
                  className="w-full px-2 py-1 border border-slate-200 rounded font-mono tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-500">Width</span>
                <input
                  type="number"
                  value={Math.round(selectedEl.w)}
                  onChange={(e) => updateElement(selectedEl.id, { w: Number(e.target.value) })}
                  className="w-full px-2 py-1 border border-slate-200 rounded font-mono tabular-nums"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-500">Height</span>
                <input
                  type="number"
                  value={Math.round(selectedEl.h)}
                  onChange={(e) => updateElement(selectedEl.id, { h: Number(e.target.value) })}
                  className="w-full px-2 py-1 border border-slate-200 rounded font-mono tabular-nums"
                />
              </label>
            </div>
          </div>
        )}
      </aside>
    </div>
  );
};
