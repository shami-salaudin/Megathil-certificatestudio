import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignJustify,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowUp,
  Circle,
  Copy,
  Download,
  Eye,
  EyeOff,
  FilePlus2,
  ImagePlus,
  Lock,
  Minus,
  Plus,
  QrCode,
  Redo2,
  Save,
  ShieldCheck,
  Square,
  Trash2,
  Type,
  Undo2,
  Unlock,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  addTemplateAsset,
  buildTemplateMegathil,
  buildTemplateNavy,
  buildTemplateRoyal,
  createBlankTemplate,
  decorSVG,
  normalizeImportedTemplate,
} from '../lib/megathilTemplates';
import {
  boxOfElement,
  exportSinglePdf,
  getElementHandles,
  getQrInfo,
  inlineTemplateAssets,
  renderCertificateCanvas,
  type HandleId,
  type SnapGuides,
  type TextMetric,
} from '../lib/renderer';
import type { CertElement, CertTemplate, SignedCertificate, StudentRow } from '../types/cert';

interface StudioWorkspaceProps {
  templates: CertTemplate[];
  activeTemplateId: string;
  builtinTemplateIds: string[];
  onSelectTemplate: (id: string) => void;
  onUpdateTemplate: (tpl: CertTemplate) => void;
  onImportTemplate: (tpl: CertTemplate) => void;
  onDeleteTemplate: (id: string) => Promise<void> | void;
  onSaveTemplateToServer: (tpl: CertTemplate) => Promise<void>;
  previewRow: StudentRow;
  previewRecord?: SignedCertificate | null;
  baseUrl: string;
}

type ZoomMode = 'fit' | 75 | 100 | 150;
type PresetId = 'upload' | 'blank-landscape' | 'blank-portrait' | 'gold' | 'navy' | 'megathil';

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

const STARTER_PRESETS: { id: PresetId; title: string; subtitle: string }[] = [
  {
    id: 'upload',
    title: 'Upload Your Background',
    subtitle: 'Drop a Canva, Figma, or Photoshop PNG/JPG',
  },
  {
    id: 'blank-landscape',
    title: 'Blank Landscape (A4)',
    subtitle: '297 × 210 mm clean white canvas',
  },
  {
    id: 'blank-portrait',
    title: 'Blank Portrait (A4)',
    subtitle: '210 × 297 mm vertical layout',
  },
  {
    id: 'gold',
    title: 'Classic Gold Frame',
    subtitle: 'Double gold border with serif layout',
  },
  {
    id: 'navy',
    title: 'Modern Navy Accent',
    subtitle: 'Clean geometric band with crisp contrast',
  },
  {
    id: 'megathil',
    title: 'Megathil Standard',
    subtitle: 'Ready institutional certificate layout',
  },
];

const SNAP_THRESHOLD = 14;
const MIN_QR_SIZE = 140;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });
}

function loadImageMeta(dataUrl: string): Promise<{ w: number; h: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ w: img.naturalWidth || img.width, h: img.naturalHeight || img.height });
    img.onerror = () => reject(new Error('Invalid image file'));
    img.src = dataUrl;
  });
}

function elementIcon(el: CertElement) {
  if (el.type === 'text') return <Type className="w-3 h-3 shrink-0" />;
  if (el.type === 'qr') return <QrCode className="w-3 h-3 shrink-0" />;
  if (el.type === 'image') return <ImagePlus className="w-3 h-3 shrink-0" />;
  if (el.type === 'shape') {
    return el.kind === 'ellipse' ? (
      <Circle className="w-3 h-3 shrink-0" />
    ) : (
      <Square className="w-3 h-3 shrink-0" />
    );
  }
  return <Minus className="w-3 h-3 shrink-0" />;
}

export const StudioWorkspace: React.FC<StudioWorkspaceProps> = ({
  templates,
  activeTemplateId,
  builtinTemplateIds,
  onSelectTemplate,
  onUpdateTemplate,
  onImportTemplate,
  onDeleteTemplate,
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
  const [zoom, setZoom] = useState<ZoomMode>('fit');
  const [cursorStyle, setCursorStyle] = useState<string>('default');
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [guides, setGuides] = useState<SnapGuides | null>(null);
  const [qrPreviewMode, setQrPreviewMode] = useState<'short' | 'embedded'>('short');
  const [confirmDeleteTpl, setConfirmDeleteTpl] = useState<string | null>(null);

  // New Template modal state
  const [showNewModal, setShowNewModal] = useState(false);
  const [selectedPreset, setSelectedPreset] = useState<PresetId>('upload');
  const [newTplName, setNewTplName] = useState('');
  const [uploadBgFile, setUploadBgFile] = useState<{
    name: string;
    dataUrl: string;
    w: number;
    h: number;
  } | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);

  // Undo/Redo history per active template session
  const [past, setPast] = useState<CertTemplate[]>([]);
  const [future, setFuture] = useState<CertTemplate[]>([]);
  const lastTplIdRef = useRef<string>(activeTemplate.id);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const metricsRef = useRef<Record<string, TextMetric>>({});
  const interactionRef = useRef<
    | {
        mode: 'move';
        id: string;
        startX: number;
        startY: number;
        origX: number;
        origY: number;
        origTpl: CertTemplate;
        moved: boolean;
      }
    | {
        mode: 'resize';
        id: string;
        handle: HandleId;
        startX: number;
        startY: number;
        origEl: CertElement;
        origH: number;
        origTpl: CertTemplate;
        moved: boolean;
      }
    | null
  >(null);

  // Reset history & selection when switching templates
  useEffect(() => {
    if (lastTplIdRef.current !== activeTemplate.id) {
      lastTplIdRef.current = activeTemplate.id;
      setPast([]);
      setFuture([]);
      setGuides(null);
      setConfirmDeleteTpl(null);
      setSelectedId(activeTemplate.els.find((e) => e.type === 'text')?.id || null);
    }
  }, [activeTemplate.id, activeTemplate.els]);

  const selectedEl = activeTemplate.els.find((e) => e.id === selectedId) || null;
  const isBuiltin = builtinTemplateIds.includes(activeTemplate.id);

  // Default QR preview strictly uses the short clean ?id= URL for crisp large modules
  const shortPreviewUrl = useMemo(() => {
    const cleanBase = (baseUrl || 'https://verify-megathil.netlify.app/').replace(/[?#].*$/, '').replace(/\/+$/, '');
    const id = previewRecord?.id || previewRow['Certificate ID'] || 'MGT-2026-0001-PREVIEW';
    return `${cleanBase}/?id=${encodeURIComponent(id)}`;
  }, [baseUrl, previewRecord?.id, previewRow]);

  const embeddedPreviewUrl = useMemo(() => {
    if (previewRecord?.verifyUrl?.includes('#p=')) return previewRecord.verifyUrl;
    const cleanBase = (baseUrl || 'https://verify-megathil.netlify.app/').replace(/[?#].*$/, '').replace(/\/+$/, '');
    const mockPayload = 'eyJ2IjoxLCJpZCI6Ik1HVC0yMDI2LTAwMDEtUFJFVklFVyIsInQiOiJtZWdhdGhpbC1kZWZhdWx0IiwiaXNzIjoiMTIuMTIuMjAyNiIsImsiOiJrZXktMSIsImQiOnsiRGVwYXJ0bWVudCI6IkIuRS4gQ29tcHV0ZXIgU2NpZW5jZSIsIlN0dWRlbnQgTmFtZSI6IkFhcmF2IEthcnRoaWsifX0';
    const mockSig = 'c2lnbmF0dXJlX3ByZXZpZXdfZXhhbXBsZV82NF9ieXRlc19lZDI1NTE5X2NyeXB0b2dyYXBoaWNfdmVyaWZpY2F0aW9u';
    return `${cleanBase}/#p=${mockPayload}.${mockSig}`;
  }, [baseUrl, previewRecord?.verifyUrl]);

  const qrPreviewUrl = qrPreviewMode === 'embedded' ? embeddedPreviewUrl : shortPreviewUrl;
  const qrInfo = useMemo(() => getQrInfo(qrPreviewUrl), [qrPreviewUrl]);

  // Always render preview at >= 1x native resolution so zooming into the QR never blurs
  const renderScale = zoom === 150 ? 1.5 : 1;

  const commitTemplate = useCallback(
    (next: CertTemplate, recordUndo = true) => {
      if (recordUndo) {
        setPast((p) => [...p.slice(-39), JSON.parse(JSON.stringify(activeTemplate))]);
        setFuture([]);
      }
      onUpdateTemplate(next);
    },
    [activeTemplate, onUpdateTemplate]
  );

  const handleUndo = useCallback(() => {
    if (!past.length) return;
    const prev = past[past.length - 1];
    setPast((p) => p.slice(0, -1));
    setFuture((f) => [JSON.parse(JSON.stringify(activeTemplate)), ...f.slice(0, 39)]);
    onUpdateTemplate(prev);
  }, [past, activeTemplate, onUpdateTemplate]);

  const handleRedo = useCallback(() => {
    if (!future.length) return;
    const next = future[0];
    setFuture((f) => f.slice(1));
    setPast((p) => [...p.slice(-39), JSON.parse(JSON.stringify(activeTemplate))]);
    onUpdateTemplate(next);
  }, [future, activeTemplate, onUpdateTemplate]);

  // Draw canvas
  useEffect(() => {
    let cancelled = false;
    const cv = canvasRef.current;
    if (!cv) return;
    const draw = async () => {
      if (cancelled) return;
      const m = await renderCertificateCanvas(cv, activeTemplate, previewRow, qrPreviewUrl, {
        scale: renderScale,
        selectedId,
        guides,
        showHandles: true,
      });
      if (!cancelled) metricsRef.current = m;
    };
    draw().catch(() => {});
    document.fonts?.ready.then(() => draw()).catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [activeTemplate, previewRow, qrPreviewUrl, selectedId, guides, renderScale]);

  const updateElement = useCallback(
    (id: string, patch: Partial<CertElement>, recordUndo = false) => {
      commitTemplate(
        {
          ...activeTemplate,
          els: activeTemplate.els.map((el) => (el.id === id ? { ...el, ...patch } : el)),
        },
        recordUndo
      );
    },
    [activeTemplate, commitTemplate]
  );

  const deleteLayer = useCallback(
    (id: string) => {
      commitTemplate(
        {
          ...activeTemplate,
          els: activeTemplate.els.filter((e) => e.id !== id),
        },
        true
      );
      if (selectedId === id) setSelectedId(null);
    },
    [activeTemplate, commitTemplate, selectedId]
  );

  const duplicateLayer = useCallback(
    (id: string) => {
      const target = activeTemplate.els.find((e) => e.id === id);
      if (!target) return;
      const newId = `el-${Date.now()}`;
      const copy: CertElement = {
        ...JSON.parse(JSON.stringify(target)),
        id: newId,
        label: `${target.label || target.type} (Copy)`,
        x: Math.min(activeTemplate.W - 40, target.x + 36),
        y: Math.min(activeTemplate.H - 40, target.y + 36),
        locked: false,
      };
      commitTemplate({ ...activeTemplate, els: [...activeTemplate.els, copy] }, true);
      setSelectedId(newId);
    },
    [activeTemplate, commitTemplate]
  );

  // Keyboard shortcuts: Undo/Redo, Arrow nudge, Delete, Duplicate
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      const isEditingText =
        tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target as HTMLElement | null)?.isContentEditable;
      if (isEditingText || showNewModal) return;

      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (mod && e.key.toLowerCase() === 'd' && selectedEl) {
        e.preventDefault();
        duplicateLayer(selectedEl.id);
        return;
      }
      if (!selectedEl || selectedEl.locked) return;

      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        deleteLayer(selectedEl.id);
        return;
      }
      const step = e.shiftKey ? 10 : 1;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        updateElement(selectedEl.id, { x: selectedEl.x - step }, true);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        updateElement(selectedEl.id, { x: selectedEl.x + step }, true);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        updateElement(selectedEl.id, { y: selectedEl.y - step }, true);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        updateElement(selectedEl.id, { y: selectedEl.y + step }, true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedEl, showNewModal, handleUndo, handleRedo, deleteLayer, duplicateLayer, updateElement]);

  const toDesignPoint = (clientX: number, clientY: number) => {
    const cv = canvasRef.current!;
    const rect = cv.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) * activeTemplate.W) / rect.width,
      y: ((clientY - rect.top) * activeTemplate.H) / rect.height,
      handleRadius: (20 * activeTemplate.W) / Math.max(1, rect.width),
    };
  };

  const findHandleHit = (pt: { x: number; y: number; handleRadius: number }) => {
    if (!selectedEl || selectedEl.hidden || selectedEl.locked) return null;
    const box = boxOfElement(selectedEl, metricsRef.current);
    const handles = getElementHandles(box, selectedEl);
    for (const h of handles) {
      if (Math.hypot(pt.x - h.x, pt.y - h.y) <= pt.handleRadius) {
        return h;
      }
    }
    return null;
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const cv = canvasRef.current;
    if (!cv) return;
    const pt = toDesignPoint(e.clientX, e.clientY);

    // 1. Check resize handles on selected element first
    const handleHit = findHandleHit(pt);
    if (handleHit && selectedEl) {
      const box = boxOfElement(selectedEl, metricsRef.current);
      interactionRef.current = {
        mode: 'resize',
        id: selectedEl.id,
        handle: handleHit.id,
        startX: pt.x,
        startY: pt.y,
        origEl: JSON.parse(JSON.stringify(selectedEl)),
        origH: box.h,
        origTpl: JSON.parse(JSON.stringify(activeTemplate)),
        moved: false,
      };
      cv.setPointerCapture(e.pointerId);
      return;
    }

    // 2. Check element bounding boxes top-to-bottom
    const candidates = [...activeTemplate.els].reverse().filter((el) => !el.hidden);
    const hit = candidates.find((el) => {
      const box = boxOfElement(el, metricsRef.current);
      const rad = -((box.rot || 0) * Math.PI) / 180;
      const dx = pt.x - box.cx;
      const dy = pt.y - box.cy;
      const lx = dx * Math.cos(rad) - dy * Math.sin(rad);
      const ly = dx * Math.sin(rad) + dy * Math.cos(rad);
      return Math.abs(lx) <= box.w / 2 + 8 && Math.abs(ly) <= box.h / 2 + 8;
    });

    if (hit) {
      setSelectedId(hit.id);
      if (!hit.locked) {
        interactionRef.current = {
          mode: 'move',
          id: hit.id,
          startX: pt.x,
          startY: pt.y,
          origX: hit.x,
          origY: hit.y,
          origTpl: JSON.parse(JSON.stringify(activeTemplate)),
          moved: false,
        };
        cv.setPointerCapture(e.pointerId);
      }
    } else {
      setSelectedId(null);
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const cv = canvasRef.current;
    if (!cv) return;
    const pt = toDesignPoint(e.clientX, e.clientY);
    const inter = interactionRef.current;

    // Update hover cursor when not dragging
    if (!inter) {
      const handleHit = findHandleHit(pt);
      if (handleHit) {
        setCursorStyle(handleHit.cursor);
        return;
      }
      const candidates = [...activeTemplate.els].reverse().filter((el) => !el.hidden);
      const over = candidates.find((el) => {
        const box = boxOfElement(el, metricsRef.current);
        return (
          pt.x >= box.cx - box.w / 2 - 4 &&
          pt.x <= box.cx + box.w / 2 + 4 &&
          pt.y >= box.cy - box.h / 2 - 4 &&
          pt.y <= box.cy + box.h / 2 + 4
        );
      });
      setCursorStyle(over ? (over.locked ? 'not-allowed' : 'move') : 'default');
      return;
    }

    if (inter.mode === 'move') {
      let nextX = Math.round(inter.origX + (pt.x - inter.startX));
      let nextY = Math.round(inter.origY + (pt.y - inter.startY));
      inter.moved = true;

      const gx: number[] = [];
      const gy: number[] = [];

      if (!e.altKey) {
        const snapTargetsX: number[] = [activeTemplate.W / 2];
        const snapTargetsY: number[] = [activeTemplate.H / 2];
        activeTemplate.els.forEach((other) => {
          if (other.id === inter.id || other.hidden) return;
          const ob = boxOfElement(other, metricsRef.current);
          snapTargetsX.push(ob.cx);
          snapTargetsY.push(ob.cy);
        });

        for (const tx of snapTargetsX) {
          if (Math.abs(nextX - tx) <= SNAP_THRESHOLD) {
            nextX = Math.round(tx);
            gx.push(tx);
            break;
          }
        }
        for (const ty of snapTargetsY) {
          if (Math.abs(nextY - ty) <= SNAP_THRESHOLD) {
            nextY = Math.round(ty);
            gy.push(ty);
            break;
          }
        }
      }
      setGuides(gx.length || gy.length ? { x: gx, y: gy } : null);
      onUpdateTemplate({
        ...activeTemplate,
        els: activeTemplate.els.map((el) =>
          el.id === inter.id ? { ...el, x: nextX, y: nextY } : el
        ),
      });
    } else if (inter.mode === 'resize') {
      inter.moved = true;
      const dx = pt.x - inter.startX;
      const dy = pt.y - inter.startY;
      const orig = inter.origEl;
      const signX = inter.handle.includes('e') ? 1 : inter.handle.includes('w') ? -1 : 0;
      const signY = inter.handle.includes('s') ? 1 : inter.handle.includes('n') ? -1 : 0;

      let patch: Partial<CertElement> = {};

      if (orig.type === 'qr') {
        const delta = Math.abs(dx) > Math.abs(dy) ? dx * signX : dy * signY;
        const nextSize = Math.max(MIN_QR_SIZE, Math.min(720, Math.round(orig.w + delta * 1.4)));
        patch = { w: nextSize, h: nextSize };
      } else if (orig.type === 'line') {
        const nextW = Math.max(40, Math.round(orig.w + dx * signX * 2));
        patch = { w: nextW };
      } else if (orig.type === 'text') {
        if (inter.handle === 'e' || inter.handle === 'w') {
          const nextW = Math.max(120, Math.round(orig.w + dx * signX * 2));
          patch = { w: nextW };
        } else {
          const scale = Math.max(0.3, (orig.w + dx * signX * 2) / Math.max(80, orig.w));
          patch = {
            w: Math.max(120, Math.round(orig.w * scale)),
            size: Math.max(12, Math.min(200, Math.round((orig.size || 40) * scale))),
          };
        }
      } else if (orig.type === 'image') {
        const ratio = (orig.h || inter.origH || orig.w) / Math.max(1, orig.w);
        const delta = dx * signX;
        const nextW = Math.max(36, Math.round(orig.w + delta * 2));
        patch = { w: nextW, h: Math.max(24, Math.round(nextW * ratio)) };
      } else if (orig.type === 'shape') {
        const nextW = Math.max(24, Math.round(orig.w + dx * signX * 2));
        const nextH = Math.max(24, Math.round((orig.h || 100) + dy * signY * 2));
        patch = { w: nextW, h: nextH };
      }

      onUpdateTemplate({
        ...activeTemplate,
        els: activeTemplate.els.map((el) => (el.id === inter.id ? { ...el, ...patch } : el)),
      });
    }
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const inter = interactionRef.current;
    if (inter) {
      if (inter.moved) {
        setPast((p) => [...p.slice(-39), inter.origTpl]);
        setFuture([]);
      }
      if (canvasRef.current) {
        try {
          canvasRef.current.releasePointerCapture(e.pointerId);
        } catch {
          // ignore
        }
      }
    }
    interactionRef.current = null;
    setGuides(null);
  };

  // Drag & drop image files directly onto canvas stage
  const handleStageDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingFile(false);
    const file = e.dataTransfer.files?.[0];
    if (!file || !file.type.startsWith('image/')) return;
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const meta = await loadImageMeta(dataUrl);
      const copy: CertTemplate = JSON.parse(JSON.stringify(activeTemplate));
      const key = addTemplateAsset(copy, dataUrl);
      const pt = canvasRef.current
        ? toDesignPoint(e.clientX, e.clientY)
        : { x: activeTemplate.W / 2, y: activeTemplate.H / 2 };
      const w = Math.min(460, Math.round(activeTemplate.W * 0.22));
      const h = Math.round((w * meta.h) / Math.max(1, meta.w));
      const id = `img-${Date.now()}`;
      copy.els.push({
        id,
        type: 'image',
        label: file.name.slice(0, 22),
        src: key,
        x: Math.round(Math.max(80, Math.min(activeTemplate.W - 80, pt.x))),
        y: Math.round(Math.max(80, Math.min(activeTemplate.H - 80, pt.y))),
        w,
        h,
        fit: 'contain',
      });
      commitTemplate(copy, true);
      setSelectedId(id);
    } catch {
      // ignore non-image drop
    }
  };

  // Add elements
  const addTextElement = () => {
    const id = `e-${Date.now()}`;
    const el: CertElement = {
      id,
      type: 'text',
      label: 'Custom Text',
      x: Math.round(activeTemplate.W / 2),
      y: Math.round(activeTemplate.H * 0.62),
      w: Math.round(activeTemplate.W * 0.55),
      size: 40,
      font: 'Lora',
      weight: '400',
      color: '#1b2a47',
      align: 'center',
      lh: 1.3,
      va: 'middle',
      text: 'New Certificate Text',
    };
    commitTemplate({ ...activeTemplate, els: [...activeTemplate.els, el] }, true);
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
      x: Math.round(activeTemplate.W / 2),
      y: Math.round(activeTemplate.H * 0.83),
      w: 220,
      h: 220,
      color: '#000000',
      qbg: '#ffffff',
      qstyle: 'square',
    };
    commitTemplate({ ...activeTemplate, els: [...activeTemplate.els, el] }, true);
    setSelectedId(id);
  };

  const addShapeElement = (kind: 'rect' | 'ellipse') => {
    const id = `shp-${Date.now()}`;
    const el: CertElement = {
      id,
      type: 'shape',
      label: kind === 'rect' ? 'Rectangle' : 'Circle',
      kind,
      x: Math.round(activeTemplate.W / 2),
      y: Math.round(activeTemplate.H / 2),
      w: kind === 'rect' ? 420 : 240,
      h: kind === 'rect' ? 120 : 240,
      fill: '#1b2a47',
      fillOn: true,
      radius: kind === 'rect' ? 12 : 0,
      sw: 0,
      stroke: '#b8892b',
      opacity: 1,
    };
    commitTemplate({ ...activeTemplate, els: [...activeTemplate.els, el] }, true);
    setSelectedId(id);
  };

  const addLineElement = () => {
    const id = `ln-${Date.now()}`;
    const el: CertElement = {
      id,
      type: 'line',
      label: 'Divider Line',
      x: Math.round(activeTemplate.W / 2),
      y: Math.round(activeTemplate.H * 0.7),
      w: 560,
      th: 3,
      color: '#b8892b',
      dash: 'solid',
    };
    commitTemplate({ ...activeTemplate, els: [...activeTemplate.els, el] }, true);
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
      x: Math.round(activeTemplate.W / 2),
      y: Math.round(activeTemplate.H * 0.36),
      w,
      h: Math.round((w * d.h) / d.w),
      tint: '#b8892b',
    });
    commitTemplate(copy, true);
    setSelectedId(id);
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const meta = await loadImageMeta(dataUrl);
      const w = 320;
      const h = Math.round((w * meta.h) / Math.max(1, meta.w));
      const copy: CertTemplate = JSON.parse(JSON.stringify(activeTemplate));
      const key = addTemplateAsset(copy, dataUrl);
      const id = `img-${Date.now()}`;
      copy.els.push({
        id,
        type: 'image',
        label: file.name.slice(0, 22),
        src: key,
        x: Math.round(activeTemplate.W / 2),
        y: Math.round(activeTemplate.H / 2),
        w,
        h,
        fit: 'contain',
      });
      commitTemplate(copy, true);
      setSelectedId(id);
    } catch {
      // ignore invalid file
    }
  };

  const handleCanvasBgUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const copy: CertTemplate = JSON.parse(JSON.stringify(activeTemplate));
      copy.bg = addTemplateAsset(copy, dataUrl);
      copy.bgOp = copy.bgOp == null ? 1 : copy.bgOp;
      commitTemplate(copy, true);
    } catch {
      // ignore
    }
  };

  const moveLayer = (id: string, dir: -1 | 1) => {
    const idx = activeTemplate.els.findIndex((e) => e.id === id);
    if (idx < 0) return;
    const next = idx + dir;
    if (next < 0 || next >= activeTemplate.els.length) return;
    const copy = [...activeTemplate.els];
    const [item] = copy.splice(idx, 1);
    copy.splice(next, 0, item);
    commitTemplate({ ...activeTemplate, els: copy }, true);
  };

  const toggleOrientation = () => {
    const W = activeTemplate.H;
    const H = activeTemplate.W;
    const mmW = activeTemplate.mmH;
    const mmH = activeTemplate.mmW;
    const sx = W / activeTemplate.W;
    const sy = H / activeTemplate.H;
    commitTemplate(
      {
        ...activeTemplate,
        W,
        H,
        mmW,
        mmH,
        els: activeTemplate.els.map((el) => ({
          ...el,
          x: Math.round(el.x * sx),
          y: Math.round(el.y * sy),
        })),
      },
      true
    );
  };

  const handleModalBgPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setModalError(null);
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const meta = await loadImageMeta(dataUrl);
      setUploadBgFile({ name: file.name, dataUrl, w: meta.w, h: meta.h });
      setSelectedPreset('upload');
      if (!newTplName.trim()) {
        setNewTplName(file.name.replace(/\.[^.]+$/, '').slice(0, 36));
      }
    } catch {
      setModalError('Please choose a valid PNG, JPG, or WebP image.');
    }
  };

  const handleCreateTemplate = () => {
    setModalError(null);
    const id = `tpl-${Date.now()}`;
    const trimmedName = newTplName.trim();
    let created: CertTemplate;

    if (selectedPreset === 'upload') {
      if (!uploadBgFile) {
        setModalError('Upload a certificate background image first, or choose a starter template.');
        return;
      }
      const isPortrait = uploadBgFile.h > uploadBgFile.w;
      const W = isPortrait ? 1414 : 2000;
      const H = Math.round((W * uploadBgFile.h) / Math.max(1, uploadBgFile.w));
      created = createBlankTemplate(id);
      created.name = trimmedName || 'Custom Upload Design';
      created.W = W;
      created.H = H;
      created.mmW = isPortrait ? 210 : 297;
      created.mmH = isPortrait ? Math.round((210 * H) / W) : Math.round((297 * H) / W);
      created.bg = addTemplateAsset(created, uploadBgFile.dataUrl);
      created.bgOp = 1;
      created.els = [
        {
          id: `name-${Date.now()}`,
          type: 'text',
          label: 'Student Name',
          text: '{{Student Name}}',
          x: Math.round(W / 2),
          y: Math.round(H * 0.48),
          w: Math.round(W * 0.7),
          size: isPortrait ? 58 : 74,
          font: 'Playfair Display',
          weight: '700',
          color: '#1b2a47',
          align: 'center',
          lh: 1.2,
          va: 'middle',
        },
        {
          id: `qr-${Date.now() + 1}`,
          type: 'qr',
          label: 'Verification QR',
          x: Math.round(W / 2),
          y: Math.round(H * 0.84),
          w: isPortrait ? 180 : 210,
          h: isPortrait ? 180 : 210,
          color: '#000000',
          qbg: '#ffffff',
          qstyle: 'square',
        },
      ];
    } else if (selectedPreset === 'blank-landscape') {
      created = createBlankTemplate(id);
      created.name = trimmedName || 'Blank Landscape Design';
      created.els = [
        {
          id: `title-${Date.now()}`,
          type: 'text',
          label: 'Title',
          text: 'Certificate of Completion',
          x: 1000,
          y: 340,
          w: 1500,
          size: 76,
          font: 'Cinzel',
          weight: '700',
          color: '#1b2a47',
          align: 'center',
          va: 'middle',
        },
        {
          id: `name-${Date.now() + 1}`,
          type: 'text',
          label: 'Student Name',
          text: '{{Student Name}}',
          x: 1000,
          y: 660,
          w: 1400,
          size: 68,
          font: 'Playfair Display',
          weight: '700',
          color: '#0f172a',
          align: 'center',
          va: 'middle',
        },
        {
          id: `qr-${Date.now() + 2}`,
          type: 'qr',
          label: 'Verification QR',
          x: 1000,
          y: 1120,
          w: 210,
          h: 210,
          color: '#000000',
          qbg: '#ffffff',
          qstyle: 'square',
        },
      ];
    } else if (selectedPreset === 'blank-portrait') {
      created = createBlankTemplate(id);
      created.name = trimmedName || 'Blank Portrait Design';
      created.W = 1414;
      created.H = 2000;
      created.mmW = 210;
      created.mmH = 297;
      created.els = [
        {
          id: `title-${Date.now()}`,
          type: 'text',
          label: 'Title',
          text: 'Certificate of Merit',
          x: 707,
          y: 440,
          w: 1120,
          size: 68,
          font: 'Cinzel',
          weight: '700',
          color: '#1b2a47',
          align: 'center',
          va: 'middle',
        },
        {
          id: `name-${Date.now() + 1}`,
          type: 'text',
          label: 'Student Name',
          text: '{{Student Name}}',
          x: 707,
          y: 940,
          w: 1100,
          size: 64,
          font: 'Playfair Display',
          weight: '700',
          color: '#0f172a',
          align: 'center',
          va: 'middle',
        },
        {
          id: `qr-${Date.now() + 2}`,
          type: 'qr',
          label: 'Verification QR',
          x: 707,
          y: 1620,
          w: 210,
          h: 210,
          color: '#000000',
          qbg: '#ffffff',
          qstyle: 'square',
        },
      ];
    } else if (selectedPreset === 'gold') {
      created = { ...JSON.parse(JSON.stringify(buildTemplateRoyal())), id, name: trimmedName || 'Classic Gold Certificate' };
    } else if (selectedPreset === 'navy') {
      created = { ...JSON.parse(JSON.stringify(buildTemplateNavy())), id, name: trimmedName || 'Modern Navy Certificate' };
    } else {
      created = { ...JSON.parse(JSON.stringify(buildTemplateMegathil())), id, name: trimmedName || 'Megathil Custom Certificate' };
    }

    onImportTemplate(created);
    setShowNewModal(false);
    setNewTplName('');
    setUploadBgFile(null);
    setModalError(null);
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
      setSaveState('Saved');
      setTimeout(() => setSaveState(null), 2200);
    } catch {
      setSaveState('Could not save');
    }
  };

  const canvasDisplayStyle: React.CSSProperties | undefined =
    zoom === 'fit'
      ? { width: '100%', height: 'auto' }
      : {
          width: `${Math.round((activeTemplate.W * zoom) / 200)}px`,
          maxWidth: 'none',
          height: 'auto',
        };

  // Compute physical printed size of selected QR in mm
  const selectedQrMm =
    selectedEl && selectedEl.type === 'qr'
      ? Math.round((selectedEl.w * activeTemplate.mmW) / Math.max(1, activeTemplate.W))
      : 0;

  return (
    <>
      <div className="grid grid-cols-1 lg:grid-cols-[268px_1fr_308px] gap-5 items-start">
        {/* Left Sidebar: Templates, Elements & Layers */}
        <aside className="bg-white border border-slate-200 rounded-xl p-4 space-y-5">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Templates</h2>
              <button
                type="button"
                onClick={duplicateTemplate}
                title="Duplicate current template"
                className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setModalError(null);
                setShowNewModal(true);
              }}
              className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 rounded-lg bg-slate-950 text-white text-xs font-semibold hover:bg-slate-800 transition-colors"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              New Template
            </button>

            <div className="space-y-1.5 max-h-48 overflow-y-auto pr-0.5">
              {templates.map((tpl) => {
                const active = tpl.id === activeTemplate.id;
                const custom = !builtinTemplateIds.includes(tpl.id);
                return (
                  <div
                    key={tpl.id}
                    className={`flex items-center gap-1 rounded-lg border transition-colors ${
                      active
                        ? 'bg-indigo-50 border-indigo-200 text-indigo-950'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectTemplate(tpl.id)}
                      className={`flex-1 min-w-0 text-left px-3 py-2 text-xs truncate ${
                        active ? 'font-semibold' : ''
                      }`}
                    >
                      {tpl.name}
                    </button>
                    {custom && (
                      confirmDeleteTpl === tpl.id ? (
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteTemplate(tpl.id);
                            setConfirmDeleteTpl(null);
                          }}
                          className="px-2 py-1 mr-1 rounded bg-red-600 text-white text-[10px] font-semibold"
                        >
                          Delete
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteTpl(tpl.id)}
                          title="Delete custom template"
                          className="p-1.5 mr-1 rounded text-slate-400 hover:text-red-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )
                    )}
                  </div>
                );
              })}
            </div>

            <div className="flex items-center gap-1.5 pt-1 text-[11px] text-slate-500">
              <button
                type="button"
                onClick={exportTemplateJson}
                className="flex-1 inline-flex items-center justify-center gap-1 py-1 px-2 rounded border border-slate-200 hover:bg-slate-50 text-slate-600"
              >
                <Download className="w-3 h-3" />
                Export JSON
              </button>
              <label className="flex-1 inline-flex items-center justify-center gap-1 py-1 px-2 rounded border border-slate-200 hover:bg-slate-50 text-slate-600 cursor-pointer">
                <Upload className="w-3 h-3" />
                Import JSON
                <input type="file" accept=".json" className="hidden" onChange={importTemplateJson} />
              </label>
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
                <span>Image</span>
                <input type="file" accept="image/*" className="hidden" onChange={handleImageUpload} />
              </label>
              <button
                type="button"
                onClick={() => addShapeElement('rect')}
                className="flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-lg border border-slate-200 text-xs text-slate-700 hover:bg-slate-50"
              >
                <Square className="w-3.5 h-3.5" />
                <span>Box</span>
              </button>
              <button
                type="button"
                onClick={() => addShapeElement('ellipse')}
                className="flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-lg border border-slate-200 text-xs text-slate-700 hover:bg-slate-50"
              >
                <Circle className="w-3.5 h-3.5" />
                <span>Circle</span>
              </button>
              <button
                type="button"
                onClick={addLineElement}
                className="flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-lg border border-slate-200 text-xs text-slate-700 hover:bg-slate-50"
              >
                <Minus className="w-3.5 h-3.5" />
                <span>Line</span>
              </button>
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
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-sm font-semibold text-slate-900">Layers</h3>
              <span className="text-[11px] text-slate-500 tabular-nums">{activeTemplate.els.length}</span>
            </div>
            <div className="max-h-60 overflow-y-auto space-y-1 pr-1">
              {[...activeTemplate.els].reverse().map((el) => {
                const isSel = el.id === selectedId;
                return (
                  <div
                    key={el.id}
                    onClick={() => setSelectedId(el.id)}
                    className={`flex items-center justify-between gap-1 px-2 py-1.5 rounded-md text-xs cursor-pointer ${
                      isSel ? 'bg-indigo-50 text-indigo-900 font-medium' : 'hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <span className="flex items-center gap-1.5 truncate flex-1">
                      {elementIcon(el)}
                      <span className="truncate">
                        {el.label || (el.text ? el.text.replace(/[*^~{}]/g, '').slice(0, 20) : el.type)}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={(ev) => {
                        ev.stopPropagation();
                        updateElement(el.id, { locked: !el.locked }, true);
                      }}
                      className={`p-1 ${el.locked ? 'text-amber-600' : 'text-slate-400 hover:text-slate-700'}`}
                      title={el.locked ? 'Unlock layer' : 'Lock layer'}
                    >
                      {el.locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                    </button>
                    <button
                      type="button"
                      onClick={(ev) => {
                        ev.stopPropagation();
                        updateElement(el.id, { hidden: !el.hidden }, true);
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
        <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleUndo}
                disabled={!past.length}
                title="Undo (Ctrl+Z)"
                className="p-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-35"
              >
                <Undo2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleRedo}
                disabled={!future.length}
                title="Redo (Ctrl+Shift+Z)"
                className="p-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-35"
              >
                <Redo2 className="w-3.5 h-3.5" />
              </button>
              <div className="h-5 w-px bg-slate-200 mx-1" />
              <div className="inline-flex items-center rounded-lg border border-slate-200 p-0.5 bg-slate-50 text-[11px]">
                {(['fit', 75, 100, 150] as ZoomMode[]).map((z) => (
                  <button
                    key={String(z)}
                    type="button"
                    onClick={() => setZoom(z)}
                    className={`px-2 py-1 rounded font-medium tabular-nums ${
                      zoom === z ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {z === 'fit' ? 'Fit' : `${z}%`}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setZoom((z) => (z === 'fit' ? 100 : z === 75 ? 100 : z === 100 ? 150 : 150))}
                title="Zoom in"
                className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => (z === 150 ? 100 : z === 100 ? 75 : 'fit'))}
                title="Zoom out"
                className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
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
                    shortPreviewUrl,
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

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDraggingFile(true);
            }}
            onDragLeave={() => setIsDraggingFile(false)}
            onDrop={handleStageDrop}
            className={`relative bg-slate-100 border rounded-lg p-4 overflow-auto transition-colors ${
              isDraggingFile ? 'border-indigo-500 bg-indigo-50/40' : 'border-slate-200'
            }`}
            style={{ maxHeight: '72vh' }}
          >
            {isDraggingFile && (
              <div className="absolute inset-0 z-10 flex items-center justify-center bg-indigo-50/80 border-2 border-dashed border-indigo-400 rounded-lg pointer-events-none">
                <span className="text-sm font-semibold text-indigo-900">Drop image onto certificate</span>
              </div>
            )}
            <div className="flex justify-center min-w-fit">
              <canvas
                ref={canvasRef}
                onPointerDown={handleCanvasPointerDown}
                onPointerMove={handleCanvasPointerMove}
                onPointerUp={handleCanvasPointerUp}
                onPointerLeave={() => {
                  if (!interactionRef.current) setCursorStyle('default');
                }}
                style={{ ...canvasDisplayStyle, cursor: cursorStyle }}
                className="block rounded shadow-sm bg-white touch-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span>
              Drag elements or corner handles · Drop PNG/JPG files onto canvas · Arrow keys nudge
            </span>
            <span className="font-mono tabular-nums">
              {activeTemplate.mmW}×{activeTemplate.mmH} mm · {activeTemplate.W}×{activeTemplate.H}px
            </span>
          </div>
        </section>

        {/* Right Inspector */}
        <aside className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-200 gap-2">
            <h2 className="text-sm font-semibold text-slate-900 truncate">
              {selectedEl ? selectedEl.label || selectedEl.type : 'Canvas Settings'}
            </h2>
            {selectedEl && (
              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  onClick={() => updateElement(selectedEl.id, { x: Math.round(activeTemplate.W / 2) }, true)}
                  title="Center horizontally"
                  className="p-1.5 rounded text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                >
                  <AlignCenterHorizontal className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => updateElement(selectedEl.id, { y: Math.round(activeTemplate.H / 2) }, true)}
                  title="Center vertically"
                  className="p-1.5 rounded text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                >
                  <AlignCenterVertical className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => duplicateLayer(selectedEl.id)}
                  title="Duplicate (Ctrl+D)"
                  className="p-1.5 rounded text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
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
            <div className="space-y-4 text-xs">
              <label className="block space-y-1">
                <span className="text-slate-600 font-medium">Template Name</span>
                <input
                  type="text"
                  value={activeTemplate.name}
                  onChange={(e) => onUpdateTemplate({ ...activeTemplate, name: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md"
                />
              </label>

              <div className="space-y-1.5">
                <span className="text-slate-600 font-medium">Orientation</span>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (activeTemplate.W < activeTemplate.H) toggleOrientation();
                    }}
                    className={`py-1.5 rounded-md border font-medium ${
                      activeTemplate.W >= activeTemplate.H
                        ? 'bg-indigo-50 border-indigo-200 text-indigo-900'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    Landscape
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (activeTemplate.W >= activeTemplate.H) toggleOrientation();
                    }}
                    className={`py-1.5 rounded-md border font-medium ${
                      activeTemplate.W < activeTemplate.H
                        ? 'bg-indigo-50 border-indigo-200 text-indigo-900'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    Portrait
                  </button>
                </div>
              </div>

              <div className="space-y-2 pt-3 border-t border-slate-200">
                <span className="text-slate-600 font-medium block">Background Image</span>
                <div className="flex items-center gap-2">
                  <label className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-md border border-slate-200 hover:bg-slate-50 cursor-pointer font-medium text-slate-700">
                    <Upload className="w-3.5 h-3.5" />
                    {activeTemplate.bg ? 'Swap Image' : 'Upload Image'}
                    <input type="file" accept="image/*" className="hidden" onChange={handleCanvasBgUpload} />
                  </label>
                  {activeTemplate.bg && (
                    <button
                      type="button"
                      onClick={() => commitTemplate({ ...activeTemplate, bg: null }, true)}
                      className="py-2 px-2.5 rounded-md border border-slate-200 text-red-600 hover:bg-red-50"
                      title="Remove background image"
                    >
                      Remove
                    </button>
                  )}
                </div>
                {activeTemplate.bg && (
                  <label className="block space-y-1">
                    <div className="flex justify-between text-slate-500">
                      <span>Background Opacity</span>
                      <span className="tabular-nums">{Math.round((activeTemplate.bgOp ?? 1) * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={10}
                      max={100}
                      value={Math.round((activeTemplate.bgOp ?? 1) * 100)}
                      onChange={(e) =>
                        onUpdateTemplate({ ...activeTemplate, bgOp: Number(e.target.value) / 100 })
                      }
                      className="w-full"
                    />
                  </label>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2 pt-3 border-t border-slate-200">
                <label className="block space-y-1">
                  <span className="text-slate-600 font-medium">Paper Color</span>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={activeTemplate.bgColor}
                      onChange={(e) => onUpdateTemplate({ ...activeTemplate, bgColor: e.target.value })}
                      className="h-8 w-10 rounded border border-slate-200 cursor-pointer"
                    />
                    <span className="font-mono text-[11px] text-slate-600">{activeTemplate.bgColor}</span>
                  </div>
                </label>
                <label className="block space-y-1">
                  <span className="text-slate-600 font-medium">Gradient To</span>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={activeTemplate.bg2 || activeTemplate.bgColor}
                      onChange={(e) => onUpdateTemplate({ ...activeTemplate, bg2: e.target.value })}
                      className="h-8 w-10 rounded border border-slate-200 cursor-pointer"
                    />
                    {activeTemplate.bg2 && (
                      <button
                        type="button"
                        onClick={() => onUpdateTemplate({ ...activeTemplate, bg2: '' })}
                        className="text-[11px] text-slate-500 hover:text-slate-900"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </label>
              </div>

              <div className="space-y-2.5 pt-3 border-t border-slate-200">
                <span className="text-slate-600 font-medium block">Border Frame</span>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['none', 'single', 'double'] as const).map((style) => (
                    <button
                      key={style}
                      type="button"
                      onClick={() =>
                        commitTemplate(
                          { ...activeTemplate, border: { ...activeTemplate.border, style } },
                          true
                        )
                      }
                      className={`py-1.5 rounded-md border capitalize font-medium ${
                        activeTemplate.border.style === style
                          ? 'bg-indigo-50 border-indigo-200 text-indigo-900'
                          : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {style}
                    </button>
                  ))}
                </div>
                {activeTemplate.border.style !== 'none' && (
                  <div className="grid grid-cols-2 gap-2">
                    <label className="space-y-1">
                      <span className="text-slate-500">Color</span>
                      <input
                        type="color"
                        value={activeTemplate.border.color}
                        onChange={(e) =>
                          onUpdateTemplate({
                            ...activeTemplate,
                            border: { ...activeTemplate.border, color: e.target.value },
                          })
                        }
                        className="h-8 w-full rounded border border-slate-200 cursor-pointer"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-slate-500">Width</span>
                      <input
                        type="number"
                        min={2}
                        max={60}
                        value={Math.round(activeTemplate.border.w)}
                        onChange={(e) =>
                          onUpdateTemplate({
                            ...activeTemplate,
                            border: { ...activeTemplate.border, w: Number(e.target.value) || 8 },
                          })
                        }
                        className="w-full px-2 py-1.5 border border-slate-200 rounded tabular-nums"
                      />
                    </label>
                    <label className="space-y-1 col-span-2">
                      <div className="flex justify-between text-slate-500">
                        <span>Inset Margin</span>
                        <span className="tabular-nums">{Math.round(activeTemplate.border.inset)}px</span>
                      </div>
                      <input
                        type="range"
                        min={20}
                        max={160}
                        value={Math.round(activeTemplate.border.inset)}
                        onChange={(e) =>
                          onUpdateTemplate({
                            ...activeTemplate,
                            border: { ...activeTemplate.border, inset: Number(e.target.value) },
                          })
                        }
                        className="w-full"
                      />
                    </label>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-3.5 text-xs">
              {/* Dedicated QR Inspector */}
              {selectedEl.type === 'qr' && (
                <div className="space-y-3">
                  <div
                    className={`rounded-lg border p-3 space-y-1.5 ${
                      qrInfo.size <= 37
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                        : 'bg-amber-50 border-amber-200 text-amber-950'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-semibold">
                      <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {qrInfo.size <= 37 ? 'Ultra-clean & easy to scan' : 'Dense QR matrix'}
                      </span>
                    </div>
                    <div className="font-mono text-[11px] tabular-nums">
                      {qrInfo.size}×{qrInfo.size} dots · Version {qrInfo.version} · EC {qrInfo.ecLevel}
                    </div>
                    <p className="text-[11px] leading-relaxed opacity-90">
                      Uses a short Certificate ID URL so black-and-white squares stay large and fast to scan, while the verification portal checks the full 256-bit Ed25519 signature.
                    </p>
                  </div>

                  <div className="space-y-1">
                    <span className="text-slate-600 font-medium block">Preview QR Density</span>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setQrPreviewMode('short')}
                        className={`py-1.5 px-2 rounded border text-[11px] font-medium ${
                          qrPreviewMode === 'short'
                            ? 'bg-indigo-50 border-indigo-200 text-indigo-900'
                            : 'border-slate-200 text-slate-600'
                        }`}
                      >
                        Short ID (Crisp)
                      </button>
                      <button
                        type="button"
                        onClick={() => setQrPreviewMode('embedded')}
                        className={`py-1.5 px-2 rounded border text-[11px] font-medium ${
                          qrPreviewMode === 'embedded'
                            ? 'bg-indigo-50 border-indigo-200 text-indigo-900'
                            : 'border-slate-200 text-slate-600'
                        }`}
                      >
                        Embedded (Compare)
                      </button>
                    </div>
                  </div>

                  <label className="block space-y-1">
                    <div className="flex justify-between text-slate-600 font-medium">
                      <span>QR Size</span>
                      <span className="font-mono tabular-nums">
                        {Math.round(selectedEl.w)}px ({selectedQrMm} mm)
                      </span>
                    </div>
                    <input
                      type="range"
                      min={MIN_QR_SIZE}
                      max={440}
                      value={Math.round(selectedEl.w)}
                      onChange={(e) => {
                        const sz = Number(e.target.value);
                        updateElement(selectedEl.id, { w: sz, h: sz });
                      }}
                      className="w-full"
                    />
                  </label>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="space-y-1">
                      <span className="text-slate-600 font-medium">Dot Color</span>
                      <input
                        type="color"
                        value={selectedEl.color || '#000000'}
                        onChange={(e) => updateElement(selectedEl.id, { color: e.target.value })}
                        className="h-8 w-full rounded border border-slate-200 cursor-pointer"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-slate-600 font-medium">Quiet Zone</span>
                      <input
                        type="color"
                        value={selectedEl.qbg || '#ffffff'}
                        onChange={(e) => updateElement(selectedEl.id, { qbg: e.target.value })}
                        className="h-8 w-full rounded border border-slate-200 cursor-pointer"
                      />
                    </label>
                  </div>

                  <div className="space-y-1">
                    <span className="text-slate-600 font-medium block">Module Style</span>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => updateElement(selectedEl.id, { qstyle: 'square' }, true)}
                        className={`py-1.5 rounded border font-medium ${
                          (selectedEl.qstyle || 'square') === 'square'
                            ? 'bg-indigo-50 border-indigo-200 text-indigo-900'
                            : 'border-slate-200 text-slate-600'
                        }`}
                      >
                        Sharp Squares
                      </button>
                      <button
                        type="button"
                        onClick={() => updateElement(selectedEl.id, { qstyle: 'round' }, true)}
                        className={`py-1.5 rounded border font-medium ${
                          selectedEl.qstyle === 'round'
                            ? 'bg-indigo-50 border-indigo-200 text-indigo-900'
                            : 'border-slate-200 text-slate-600'
                        }`}
                      >
                        Rounded
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Text Inspector */}
              {selectedEl.type === 'text' && (
                <>
                  <label className="block space-y-1">
                    <span className="text-slate-600 font-medium">Text &amp; Placeholders</span>
                    <textarea
                      rows={3}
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
                          updateElement(
                            selectedEl.id,
                            {
                              text: `${selectedEl.text || ''}${selectedEl.text ? ' ' : ''}${ph}`,
                            },
                            true
                          )
                        }
                        className="px-2 py-1 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 font-mono text-[10.5px] text-slate-700"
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
                        onChange={(e) => updateElement(selectedEl.id, { font: e.target.value }, true)}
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
                        max={200}
                        value={selectedEl.size || 40}
                        onChange={(e) =>
                          updateElement(selectedEl.id, { size: Number(e.target.value) || 40 })
                        }
                        className="w-full px-2 py-1.5 border border-slate-200 rounded-md tabular-nums"
                      />
                    </label>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-md">
                      {(['left', 'center', 'right', 'justify'] as const).map((al) => (
                        <button
                          key={al}
                          type="button"
                          onClick={() => updateElement(selectedEl.id, { align: al }, true)}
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
                          updateElement(
                            selectedEl.id,
                            { weight: selectedEl.weight === '700' ? '400' : '700' },
                            true
                          )
                        }
                        className={`px-2 py-1 rounded border font-bold ${
                          selectedEl.weight === '700'
                            ? 'bg-indigo-50 border-indigo-200 text-indigo-900'
                            : 'border-slate-200 text-slate-600'
                        }`}
                      >
                        B
                      </button>
                      <button
                        type="button"
                        onClick={() => updateElement(selectedEl.id, { italic: !selectedEl.italic }, true)}
                        className={`px-2 py-1 rounded border italic ${
                          selectedEl.italic
                            ? 'bg-indigo-50 border-indigo-200 text-indigo-900'
                            : 'border-slate-200 text-slate-600'
                        }`}
                      >
                        I
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateElement(selectedEl.id, { underline: !selectedEl.underline }, true)
                        }
                        className={`px-2 py-1 rounded border underline ${
                          selectedEl.underline
                            ? 'bg-indigo-50 border-indigo-200 text-indigo-900'
                            : 'border-slate-200 text-slate-600'
                        }`}
                      >
                        U
                      </button>
                      <button
                        type="button"
                        onClick={() => updateElement(selectedEl.id, { upper: !selectedEl.upper }, true)}
                        className={`px-1.5 py-1 rounded border text-[10px] font-semibold ${
                          selectedEl.upper
                            ? 'bg-indigo-50 border-indigo-200 text-indigo-900'
                            : 'border-slate-200 text-slate-600'
                        }`}
                      >
                        AA
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="space-y-1">
                      <span className="text-slate-600 font-medium">Text Color</span>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="color"
                          value={selectedEl.color || '#111111'}
                          onChange={(e) => updateElement(selectedEl.id, { color: e.target.value })}
                          className="h-8 w-10 rounded border border-slate-200 cursor-pointer"
                        />
                        <span className="font-mono text-[11px] text-slate-600">
                          {selectedEl.color || '#111111'}
                        </span>
                      </div>
                    </label>
                    <label className="space-y-1">
                      <span className="text-slate-600 font-medium">Line Height</span>
                      <input
                        type="number"
                        step="0.05"
                        min={0.9}
                        max={2.4}
                        value={selectedEl.lh || 1.25}
                        onChange={(e) =>
                          updateElement(selectedEl.id, { lh: Number(e.target.value) || 1.25 })
                        }
                        className="w-full px-2 py-1.5 border border-slate-200 rounded tabular-nums"
                      />
                    </label>
                  </div>

                  <label className="block space-y-1">
                    <div className="flex justify-between text-slate-500">
                      <span>Letter Spacing</span>
                      <span className="tabular-nums">{selectedEl.ls || 0}px</span>
                    </div>
                    <input
                      type="range"
                      min={-2}
                      max={18}
                      step={0.5}
                      value={selectedEl.ls || 0}
                      onChange={(e) => updateElement(selectedEl.id, { ls: Number(e.target.value) })}
                      className="w-full"
                    />
                  </label>
                </>
              )}

              {/* Shape Inspector */}
              {selectedEl.type === 'shape' && (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-1.5">
                    {(['rect', 'ellipse'] as const).map((k) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => updateElement(selectedEl.id, { kind: k }, true)}
                        className={`py-1.5 rounded border capitalize font-medium ${
                          (selectedEl.kind || 'rect') === k
                            ? 'bg-indigo-50 border-indigo-200 text-indigo-900'
                            : 'border-slate-200 text-slate-600'
                        }`}
                      >
                        {k === 'rect' ? 'Rectangle' : 'Circle'}
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="space-y-1">
                      <span className="text-slate-600 font-medium">Fill Color</span>
                      <input
                        type="color"
                        value={selectedEl.fill || '#1b2a47'}
                        onChange={(e) =>
                          updateElement(selectedEl.id, { fill: e.target.value, fillOn: true })
                        }
                        className="h-8 w-full rounded border border-slate-200 cursor-pointer"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-slate-600 font-medium">Border Color</span>
                      <input
                        type="color"
                        value={selectedEl.stroke || '#b8892b'}
                        onChange={(e) => updateElement(selectedEl.id, { stroke: e.target.value })}
                        className="h-8 w-full rounded border border-slate-200 cursor-pointer"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-slate-500">Border Width</span>
                      <input
                        type="number"
                        min={0}
                        max={40}
                        value={selectedEl.sw || 0}
                        onChange={(e) => updateElement(selectedEl.id, { sw: Number(e.target.value) })}
                        className="w-full px-2 py-1 border border-slate-200 rounded tabular-nums"
                      />
                    </label>
                    {selectedEl.kind !== 'ellipse' && (
                      <label className="space-y-1">
                        <span className="text-slate-500">Corner Radius</span>
                        <input
                          type="number"
                          min={0}
                          max={200}
                          value={selectedEl.radius || 0}
                          onChange={(e) =>
                            updateElement(selectedEl.id, { radius: Number(e.target.value) })
                          }
                          className="w-full px-2 py-1 border border-slate-200 rounded tabular-nums"
                        />
                      </label>
                    )}
                  </div>
                </div>
              )}

              {/* Line Inspector */}
              {selectedEl.type === 'line' && (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-2">
                    <label className="space-y-1">
                      <span className="text-slate-600 font-medium">Color</span>
                      <input
                        type="color"
                        value={selectedEl.color || '#b8892b'}
                        onChange={(e) => updateElement(selectedEl.id, { color: e.target.value })}
                        className="h-8 w-full rounded border border-slate-200 cursor-pointer"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-slate-600 font-medium">Thickness</span>
                      <input
                        type="number"
                        min={1}
                        max={30}
                        value={selectedEl.th || 3}
                        onChange={(e) =>
                          updateElement(selectedEl.id, { th: Number(e.target.value) || 2 })
                        }
                        className="w-full px-2 py-1.5 border border-slate-200 rounded tabular-nums"
                      />
                    </label>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['solid', 'dashed', 'dotted'] as const).map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => updateElement(selectedEl.id, { dash: d }, true)}
                        className={`py-1.5 rounded border capitalize font-medium ${
                          (selectedEl.dash || 'solid') === d
                            ? 'bg-indigo-50 border-indigo-200 text-indigo-900'
                            : 'border-slate-200 text-slate-600'
                        }`}
                      >
                        {d}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Image Inspector */}
              {selectedEl.type === 'image' && (
                <div className="space-y-3">
                  {selectedEl.tint && (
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
                  <label className="block space-y-1">
                    <span className="text-slate-600 font-medium">Fit Mode</span>
                    <select
                      value={selectedEl.fit || 'contain'}
                      onChange={(e) =>
                        updateElement(
                          selectedEl.id,
                          { fit: e.target.value as CertElement['fit'] },
                          true
                        )
                      }
                      className="w-full px-2 py-1.5 border border-slate-200 rounded bg-white"
                    >
                      <option value="contain">Contain (Full logo)</option>
                      <option value="cover">Cover (Crop to fill)</option>
                      <option value="stretch">Stretch</option>
                    </select>
                  </label>
                </div>
              )}

              {/* Opacity slider */}
              <label className="block space-y-1 pt-2 border-t border-slate-200">
                <div className="flex justify-between text-slate-500">
                  <span>Opacity</span>
                  <span className="tabular-nums">{Math.round((selectedEl.opacity ?? 1) * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={100}
                  value={Math.round((selectedEl.opacity ?? 1) * 100)}
                  onChange={(e) =>
                    updateElement(selectedEl.id, { opacity: Number(e.target.value) / 100 })
                  }
                  className="w-full"
                />
              </label>

              {/* Position & Size coordinates */}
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
                    min={selectedEl.type === 'qr' ? MIN_QR_SIZE : 20}
                    value={Math.round(selectedEl.w)}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (selectedEl.type === 'qr') {
                        const sz = Math.max(MIN_QR_SIZE, v);
                        updateElement(selectedEl.id, { w: sz, h: sz });
                      } else {
                        updateElement(selectedEl.id, { w: v });
                      }
                    }}
                    className="w-full px-2 py-1 border border-slate-200 rounded font-mono tabular-nums"
                  />
                </label>
                {selectedEl.h != null && selectedEl.type !== 'qr' && (
                  <label className="space-y-1">
                    <span className="text-slate-500">Height</span>
                    <input
                      type="number"
                      min={16}
                      value={Math.round(selectedEl.h)}
                      onChange={(e) => updateElement(selectedEl.id, { h: Number(e.target.value) })}
                      className="w-full px-2 py-1 border border-slate-200 rounded font-mono tabular-nums"
                    />
                  </label>
                )}
                {selectedEl.type !== 'qr' && (
                  <label className="space-y-1">
                    <span className="text-slate-500">Rotate (°)</span>
                    <input
                      type="number"
                      value={Math.round(selectedEl.rot || 0)}
                      onChange={(e) => updateElement(selectedEl.id, { rot: Number(e.target.value) })}
                      className="w-full px-2 py-1 border border-slate-200 rounded font-mono tabular-nums"
                    />
                  </label>
                )}
              </div>

              {!isBuiltin && (
                <div className="pt-2 border-t border-slate-200 text-[11px] text-slate-500">
                  Tip: Click empty space on the canvas to change background image, paper color, or border frame.
                </div>
              )}
            </div>
          )}
        </aside>
      </div>

      {/* New Template Modal */}
      {showNewModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
          onClick={() => setShowNewModal(false)}
        >
          <div
            className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl p-6 space-y-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-slate-950 font-display">Create New Template</h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Upload a finished Canva/Figma background image or pick a starter layout—no JSON required.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowNewModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-slate-700">Template Name</span>
              <input
                type="text"
                value={newTplName}
                onChange={(e) => setNewTplName(e.target.value)}
                placeholder="e.g. Annual Hackathon 2026"
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:border-indigo-500"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
              {STARTER_PRESETS.map((preset) => {
                const active = selectedPreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setSelectedPreset(preset.id);
                      setModalError(null);
                    }}
                    className={`text-left rounded-xl border p-3 transition-colors space-y-2 ${
                      active
                        ? 'border-indigo-500 bg-indigo-50/60'
                        : 'border-slate-200 hover:border-slate-300 bg-white'
                    }`}
                  >
                    <div
                      className={`h-20 rounded-md border flex items-center justify-center overflow-hidden ${
                        preset.id === 'gold'
                          ? 'bg-amber-50/50 border-amber-300'
                          : preset.id === 'navy'
                            ? 'bg-slate-900 border-slate-800'
                            : preset.id === 'megathil'
                              ? 'bg-indigo-50 border-indigo-200'
                              : 'bg-slate-50 border-dashed border-slate-300'
                      }`}
                    >
                      {preset.id === 'upload' && (
                        uploadBgFile ? (
                          <img
                            src={uploadBgFile.dataUrl}
                            alt="Uploaded background preview"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <Upload className="w-5 h-5 text-slate-400" />
                        )
                      )}
                      {preset.id === 'blank-landscape' && (
                        <div className="w-16 h-11 bg-white border border-slate-200 rounded-sm" />
                      )}
                      {preset.id === 'blank-portrait' && (
                        <div className="w-10 h-14 bg-white border border-slate-200 rounded-sm" />
                      )}
                      {preset.id === 'gold' && (
                        <div className="w-16 h-11 bg-white border-2 border-amber-500 rounded-sm p-1 flex flex-col justify-center items-center gap-1">
                          <div className="w-8 h-0.5 bg-amber-500" />
                          <div className="w-11 h-1 bg-slate-800" />
                          <div className="w-6 h-0.5 bg-amber-400" />
                        </div>
                      )}
                      {preset.id === 'navy' && (
                        <div className="w-16 h-11 bg-white rounded-sm overflow-hidden flex">
                          <div className="w-3 bg-slate-900" />
                          <div className="flex-1 p-1.5 flex flex-col justify-center gap-1">
                            <div className="w-9 h-1 bg-slate-900" />
                            <div className="w-6 h-0.5 bg-amber-500" />
                          </div>
                        </div>
                      )}
                      {preset.id === 'megathil' && (
                        <div className="w-16 h-11 bg-white border border-indigo-300 rounded-sm p-1 flex flex-col justify-between items-center">
                          <div className="w-10 h-0.5 bg-indigo-500" />
                          <div className="w-12 h-1 bg-slate-800" />
                          <div className="w-3 h-3 border border-slate-700" />
                        </div>
                      )}
                    </div>
                    <div>
                      <div className="text-xs font-semibold text-slate-900">{preset.title}</div>
                      <div className="text-[11px] text-slate-500 leading-snug">{preset.subtitle}</div>
                    </div>
                  </button>
                );
              })}
            </div>

            {selectedPreset === 'upload' && (
              <label className="flex items-center justify-center gap-2 py-3 px-4 rounded-lg border border-dashed border-slate-300 hover:border-indigo-400 bg-slate-50 cursor-pointer text-xs font-medium text-slate-700">
                <ImagePlus className="w-4 h-4 text-slate-500" />
                {uploadBgFile
                  ? `Selected: ${uploadBgFile.name} (${uploadBgFile.w}×${uploadBgFile.h}px)`
                  : 'Choose PNG, JPG, or WebP background image'}
                <input type="file" accept="image/*" className="hidden" onChange={handleModalBgPick} />
              </label>
            )}

            {modalError && (
              <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                {modalError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setShowNewModal(false)}
                className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleCreateTemplate}
                className="px-4 py-2 rounded-lg bg-slate-950 text-white text-xs font-semibold hover:bg-slate-800"
              >
                Create Design
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
