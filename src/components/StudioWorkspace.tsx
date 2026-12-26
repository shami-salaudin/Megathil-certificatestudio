import React, { useEffect, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignJustify,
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
  Save,
  Trash2,
  Type,
  Upload,
} from 'lucide-react';
import {
  addTemplateAsset,
  decorSVG,
  normalizeImportedTemplate,
} from '../lib/megathilTemplates';
import {
  boxOfElement,
  exportSinglePdf,
  inlineTemplateAssets,
  renderCertificateCanvas,
  type TextMetric,
} from '../lib/renderer';
import type { CertElement, CertTemplate, SignedCertificate, StudentRow } from '../types/cert';

interface StudioWorkspaceProps {
  templates: CertTemplate[];
  activeTemplateId: string;
  onSelectTemplate: (id: string) => void;
  onUpdateTemplate: (tpl: CertTemplate) => void;
  onImportTemplate: (tpl: CertTemplate) => void;
  onSaveTemplateToServer: (tpl: CertTemplate) => Promise<void>;
  previewRow: StudentRow;
  previewRecord?: SignedCertificate | null;
  baseUrl: string;
}

const FONT_OPTIONS = [
  'Times New Roman',
  'Playfair Display',
  'Lora',
  'Montserrat',
  'Poppins',
  'Cormorant Garamond',
  'Cinzel',
  'Great Vibes',
  'Plus Jakarta Sans',
  'DM Sans',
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
  onSaveTemplateToServer,
  previewRow,
  previewRecord,
  baseUrl,
}) => {
  const activeTemplate = templates.find((t) => t.id === activeTemplateId) || templates[0];
  const [selectedId, setSelectedId] = useState<string | null>(
    activeTemplate?.els.find((e) => e.type === 'text')?.id || null
  );
  const [saveState, setSaveState] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const metricsRef = useRef<Record<string, TextMetric>>({});
  const dragRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const selectedEl = activeTemplate.els.find((e) => e.id === selectedId) || null;
  const qrPreviewUrl =
    previewRecord?.verifyUrl ||
    `${baseUrl.replace(/\/+$/, '')}/?id=${encodeURIComponent(
      previewRow['Certificate ID'] || 'MGT-2026-0001-PREVIEW'
    )}`;

  useEffect(() => {
    let cancelled = false;
    const cv = canvasRef.current;
    if (!cv) return;
    const draw = async () => {
      if (cancelled) return;
      const m = await renderCertificateCanvas(cv, activeTemplate, previewRow, qrPreviewUrl, {
        scale: 0.65,
        selectedId,
      });
      if (!cancelled) metricsRef.current = m;
    };
    draw().catch(() => {});
    document.fonts?.ready.then(() => draw()).catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [activeTemplate, previewRow, qrPreviewUrl, selectedId]);

  const updateElement = (id: string, patch: Partial<CertElement>) => {
    onUpdateTemplate({
      ...activeTemplate,
      els: activeTemplate.els.map((el) => (el.id === id ? { ...el, ...patch } : el)),
    });
  };

  const toDesignPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const cv = canvasRef.current!;
    const rect = cv.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) * activeTemplate.W) / rect.width,
      y: ((e.clientY - rect.top) * activeTemplate.H) / rect.height,
    };
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const cv = canvasRef.current;
    if (!cv) return;
    const pt = toDesignPoint(e);
    const candidates = [...activeTemplate.els].reverse().filter((el) => !el.hidden);

    const hit = candidates.find((el) => {
      const box = boxOfElement(el, metricsRef.current);
      return (
        pt.x >= box.cx - box.w / 2 &&
        pt.x <= box.cx + box.w / 2 &&
        pt.y >= box.cy - box.h / 2 &&
        pt.y <= box.cy + box.h / 2
      );
    });

    if (hit) {
      setSelectedId(hit.id);
      if (!hit.locked) {
        dragRef.current = {
          id: hit.id,
          startX: pt.x,
          startY: pt.y,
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
    if (!drag || !canvasRef.current) return;
    const pt = toDesignPoint(e);
    updateElement(drag.id, {
      x: Math.round(drag.origX + (pt.x - drag.startX)),
      y: Math.round(drag.origY + (pt.y - drag.startY)),
    });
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
    const id = `e-${Date.now()}`;
    const el: CertElement = {
      id,
      type: 'text',
      label: 'Custom Text',
      x: 1000,
      y: 920,
      w: 1100,
      size: 36,
      font: 'Lora',
      weight: '400',
      color: '#1b2a47',
      align: 'center',
      lh: 1.3,
      va: 'middle',
      text: 'New Certificate Text',
    };
    onUpdateTemplate({ ...activeTemplate, els: [...activeTemplate.els, el] });
    setSelectedId(id);
  };

  const addQrElement = () => {
    const existing = activeTemplate.els.find((e) => e.type === 'qr');
    if (existing) {
      setSelectedId(existing.id);
      return;
    }
    const id = `qr-${Date.now()}`;
    const el: CertElement = {
      id,
      type: 'qr',
      label: 'Verification QR',
      x: 1000,
      y: 1195,
      w: 190,
      h: 190,
      color: '#000000',
      qbg: '#ffffff',
      qstyle: 'square',
    };
    onUpdateTemplate({ ...activeTemplate, els: [...activeTemplate.els, el] });
    setSelectedId(id);
  };

  const addDecorElement = (kind: 'seal' | 'divider' | 'corner' | 'stars') => {
    const d = decorSVG(kind);
    const copy: CertTemplate = JSON.parse(JSON.stringify(activeTemplate));
    const key = addTemplateAsset(copy, d.url);
    const w = kind === 'divider' ? 560 : 160;
    const id = `dec-${Date.now()}`;
    copy.els.push({
      id,
      type: 'image',
      label: kind[0].toUpperCase() + kind.slice(1),
      src: key,
      x: 1000,
      y: 500,
      w,
      h: Math.round((w * d.h) / d.w),
      tint: '#b8892b',
    });
    onUpdateTemplate(copy);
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
        const w = 320;
        const h = Math.round((w * img.height) / Math.max(1, img.width));
        const copy: CertTemplate = JSON.parse(JSON.stringify(activeTemplate));
        const key = addTemplateAsset(copy, dataUrl);
        const id = `img-${Date.now()}`;
        copy.els.push({
          id,
          type: 'image',
          label: file.name.slice(0, 22),
          src: key,
          x: 1000,
          y: 700,
          w,
          h,
          fit: 'contain',
        });
        onUpdateTemplate(copy);
        setSelectedId(id);
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const moveLayer = (id: string, dir: -1 | 1) => {
    const idx = activeTemplate.els.findIndex((e) => e.id === id);
    if (idx < 0) return;
    const next = idx + dir;
    if (next < 0 || next >= activeTemplate.els.length) return;
    const copy = [...activeTemplate.els];
    const [item] = copy.splice(idx, 1);
    copy.splice(next, 0, item);
    onUpdateTemplate({ ...activeTemplate, els: copy });
  };

  const deleteLayer = (id: string) => {
    onUpdateTemplate({
      ...activeTemplate,
      els: activeTemplate.els.filter((e) => e.id !== id),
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

  const exportTemplateJson = async () => {
    const inlined = await inlineTemplateAssets(activeTemplate);
    const blob = new Blob([JSON.stringify(inlined, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${activeTemplate.id}.certdesign.json`;
    a.click();
  };

  const importTemplateJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '')) as Record<string, unknown>;
        const normalized = normalizeImportedTemplate(parsed);
        onImportTemplate(normalized);
      } catch {
        // ignore invalid file
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleSaveCloud = async () => {
    setSaveState('Saving...');
    try {
      await onSaveTemplateToServer(activeTemplate);
      setSaveState('Saved to team workspace');
      setTimeout(() => setSaveState(null), 2200);
    } catch {
      setSaveState('Could not save');
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[270px_1fr_300px] gap-5 items-start">
      {/* Left Sidebar: Original Templates & Layers */}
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
                title="Import .certdesign.json (supports v1 & v2)"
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

        <div className="pt-4 border-t border-slate-200 space-y-2">
          <h3 className="text-sm font-semibold text-slate-900">Add Elements</h3>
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
              <span>QR</span>
            </button>
            <label className="flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-lg border border-slate-200 text-xs text-slate-700 hover:bg-slate-50 cursor-pointer">
              <ImagePlus className="w-3.5 h-3.5" />
              <span>Logo</span>
              <input type="file" accept="image/*" className="hidden" onChange={handleImageUpload} />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-1.5 text-[11px]">
            {(['seal', 'divider', 'corner', 'stars'] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => addDecorElement(k)}
                className="py-1.5 px-2 rounded border border-slate-200 text-slate-600 hover:bg-slate-50 capitalize"
              >
                + {k}
              </button>
            ))}
          </div>
        </div>

        <div className="pt-4 border-t border-slate-200">
          <h3 className="text-sm font-semibold text-slate-900 mb-2">Layers</h3>
          <div className="max-h-64 overflow-y-auto space-y-1 pr-1">
            {[...activeTemplate.els].reverse().map((el) => {
              const isSel = el.id === selectedId;
              return (
                <div
                  key={el.id}
                  onClick={() => setSelectedId(el.id)}
                  className={`flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-md text-xs cursor-pointer ${
                    isSel ? 'bg-indigo-50 text-indigo-900 font-medium' : 'hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  <span className="truncate flex-1">
                    {el.label || (el.text ? el.text.replace(/[*^~{}]/g, '').slice(0, 22) : el.type)}
                  </span>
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
          <div className="flex items-center gap-2">
            {saveState && <span className="text-xs text-emerald-700 font-medium">{saveState}</span>}
            <button
              type="button"
              onClick={handleSaveCloud}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Save className="w-3.5 h-3.5" />
              Save Design
            </button>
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
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Sample PDF
            </button>
          </div>
        </div>

        <div className="bg-slate-100 border border-slate-200 rounded-lg p-3">
          <canvas
            ref={canvasRef}
            onPointerDown={handleCanvasPointerDown}
            onPointerMove={handleCanvasPointerMove}
            onPointerUp={handleCanvasPointerUp}
            className="w-full h-auto block rounded shadow-sm bg-white cursor-move touch-none"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span>
            Previewing: <strong className="text-slate-800">{previewRow['Student Name']}</strong>
            {' · '}
            {previewRow['Department']}
          </span>
          <span className="font-mono">
            {activeTemplate.W}×{activeTemplate.H}px print canvas
          </span>
        </div>
      </section>

      {/* Right Inspector */}
      <aside className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-200">
          <h2 className="text-sm font-semibold text-slate-900">
            {selectedEl ? selectedEl.label || selectedEl.type : 'Canvas Settings'}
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
                  value={activeTemplate.bgColor}
                  onChange={(e) => onUpdateTemplate({ ...activeTemplate, bgColor: e.target.value })}
                  className="h-8 w-12 rounded border border-slate-200 cursor-pointer"
                />
                <span className="font-mono text-slate-700">{activeTemplate.bgColor}</span>
              </div>
            </label>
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
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md text-xs"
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
                      value={selectedEl.font || 'Lora'}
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
                      min={12}
                      max={180}
                      value={selectedEl.size || 40}
                      onChange={(e) =>
                        updateElement(selectedEl.id, { size: Number(e.target.value) || 40 })
                      }
                      className="w-full px-2 py-1.5 border border-slate-200 rounded-md tabular-nums"
                    />
                  </label>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
                    {(['left', 'center', 'right', 'justify'] as const).map((al) => (
                      <button
                        key={al}
                        type="button"
                        onClick={() => updateElement(selectedEl.id, { align: al })}
                        className={`p-1.5 rounded ${
                          (selectedEl.align || 'center') === al
                            ? 'bg-white text-slate-900 shadow-sm'
                            : 'text-slate-500'
                        }`}
                      >
                        {al === 'left' && <AlignLeft className="w-3.5 h-3.5" />}
                        {al === 'center' && <AlignCenter className="w-3.5 h-3.5" />}
                        {al === 'right' && <AlignRight className="w-3.5 h-3.5" />}
                        {al === 'justify' && <AlignJustify className="w-3.5 h-3.5" />}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        updateElement(selectedEl.id, {
                          weight: selectedEl.weight === '700' ? '400' : '700',
                        })
                      }
                      className={`px-2.5 py-1.5 rounded border font-bold ${
                        selectedEl.weight === '700'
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

                <label className="block space-y-1">
                  <span className="text-slate-600 font-medium">Text Color</span>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={selectedEl.color || '#111111'}
                      onChange={(e) => updateElement(selectedEl.id, { color: e.target.value })}
                      className="h-8 w-10 rounded border border-slate-200 cursor-pointer"
                    />
                    <span className="font-mono text-slate-700">{selectedEl.color || '#111111'}</span>
                  </div>
                </label>
              </>
            )}

            {selectedEl.type === 'image' && selectedEl.tint && (
              <label className="block space-y-1">
                <span className="text-slate-600 font-medium">Ornament Tint</span>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={selectedEl.tint}
                    onChange={(e) => updateElement(selectedEl.id, { tint: e.target.value })}
                    className="h-8 w-10 rounded border border-slate-200 cursor-pointer"
                  />
                  <span className="font-mono text-slate-700">{selectedEl.tint}</span>
                </div>
              </label>
            )}

            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200">
              <label className="space-y-1">
                <span className="text-slate-500">Center X</span>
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
              {selectedEl.h != null && (
                <label className="space-y-1">
                  <span className="text-slate-500">Height</span>
                  <input
                    type="number"
                    value={Math.round(selectedEl.h)}
                    onChange={(e) => updateElement(selectedEl.id, { h: Number(e.target.value) })}
                    className="w-full px-2 py-1 border border-slate-200 rounded font-mono tabular-nums"
                  />
                </label>
              )}
            </div>
          </div>
        )}
      </aside>
    </div>
  );
};
