import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Copy,
  Crop,
  Download,
  Eye,
  FlipHorizontal,
  FlipVertical,
  Loader2,
  PenLine,
  Plus,
  Redo2,
  RotateCcw,
  RotateCw,
  Shapes,
  Sliders,
  Sparkles,
  Square,
  Trash2,
  Type,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { DropZone } from '../components/DropZone';
import { GuestBanner } from '../components/GuestBanner';
import { useAuth } from '../context/AuthContext';
import type { AppRoute } from '../types';
import { downloadBlob, formatBytes, stripExtension } from '../utils/format';
import { mimeToExtension, mimeToLabel } from '../utils/imageProcessing';
import { fetchImageAsFile, SAMPLE_COASTAL_IMAGE } from '../utils/sampleAssets';

type FilterPreset =
  | 'none'
  | 'vivid'
  | 'warm'
  | 'cool'
  | 'vintage'
  | 'matte'
  | 'sepia'
  | 'grayscale'
  | 'noir';

type CropAspect = 'free' | '1:1' | '4:3' | '16:9' | '4:5' | '9:16' | '3:2';
type ExportFormat = 'image/jpeg' | 'image/png' | 'image/webp' | 'image/avif';
type FontChoice = 'sans' | 'serif' | 'mono';

interface TextOverlay {
  id: string;
  text: string;
  xNorm: number; // 0..1
  yNorm: number; // 0..1
  fontSize: number;
  color: string;
  bold: boolean;
  italic: boolean;
  fontFamily: FontChoice;
  bgEnabled: boolean;
  bgColor: string;
  opacity: number; // 0.2..1
}

interface ShapeOverlay {
  id: string;
  kind: 'rect' | 'circle' | 'arrow' | 'line' | 'blur';
  xNorm: number;
  yNorm: number;
  wNorm: number;
  hNorm: number;
  color: string;
  strokeWidth: number;
  filled: boolean;
  opacity: number; // 0.2..1
}

interface BrushStroke {
  id: string;
  points: Array<{ x: number; y: number }>;
  color: string;
  size: number;
  opacity: number;
}

interface EditorState {
  imageDataUrl: string;
  width: number;
  height: number;
  rotation: 0 | 90 | 180 | 270;
  straighten: number; // -45..45 degrees
  flipH: boolean;
  flipV: boolean;
  brightness: number; // 40..160
  contrast: number; // 40..160
  saturation: number; // 0..200
  warmth: number; // -50..50
  blur: number; // 0..12
  vignette: number; // 0..80
  filter: FilterPreset;
  cornerRadius: number; // 0..160
  borderWidth: number; // 0..120
  borderColor: string;
  texts: TextOverlay[];
  shapes: ShapeOverlay[];
  strokes: BrushStroke[];
}

interface CropRectNorm {
  x: number;
  y: number;
  w: number;
  h: number;
}

type CropHandle = 'move' | 'nw' | 'ne' | 'sw' | 'se' | null;

const FILTER_OPTIONS: Array<{ id: FilterPreset; label: string; css: string }> = [
  { id: 'none', label: 'Original', css: '' },
  { id: 'vivid', label: 'Vivid', css: 'saturate(145%) contrast(108%)' },
  { id: 'warm', label: 'Warm', css: 'sepia(25%) saturate(120%) brightness(103%)' },
  { id: 'cool', label: 'Cool', css: 'hue-rotate(15deg) saturate(110%) contrast(104%)' },
  { id: 'vintage', label: 'Vintage', css: 'sepia(38%) contrast(94%) brightness(104%) saturate(90%)' },
  { id: 'matte', label: 'Matte', css: 'contrast(88%) brightness(106%) saturate(92%)' },
  { id: 'sepia', label: 'Sepia', css: 'sepia(80%)' },
  { id: 'grayscale', label: 'Grayscale', css: 'grayscale(100%)' },
  { id: 'noir', label: 'Noir B&W', css: 'grayscale(100%) contrast(140%) brightness(95%)' },
];

const QUICK_COLORS = [
  '#ffffff',
  '#111827',
  '#2563eb',
  '#dc2626',
  '#16a34a',
  '#f59e0b',
  '#7c3aed',
];

const FONT_CSS: Record<FontChoice, string> = {
  sans: '"Plus Jakarta Sans", system-ui, sans-serif',
  serif: 'Georgia, "Times New Roman", serif',
  mono: '"JetBrains Mono", ui-monospace, monospace',
};

export function PhotoEditorPage({ navigate }: { navigate: (route: AppRoute) => void }) {
  const { recordProcessing } = useAuth();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const loadedImageRef = useRef<{ url: string; img: HTMLImageElement } | null>(null);
  const sliderSnapshotRef = useRef<EditorState | null>(null);

  const [fileName, setFileName] = useState<string>('edited-photo.jpg');
  const [originalBytes, setOriginalBytes] = useState<number>(0);
  const [initialSnapshot, setInitialSnapshot] = useState<EditorState | null>(null);
  const [state, setState] = useState<EditorState | null>(null);
  const [undoStack, setUndoStack] = useState<EditorState[]>([]);
  const [redoStack, setRedoStack] = useState<EditorState[]>([]);

  const [activeTab, setActiveTab] = useState<'adjust' | 'crop' | 'text' | 'shapes' | 'border' | 'export'>('adjust');
  const [cropAspect, setCropAspect] = useState<CropAspect>('free');
  const [cropRect, setCropRect] = useState<CropRectNorm>({ x: 0.08, y: 0.08, w: 0.84, h: 0.84 });
  const [resizeW, setResizeW] = useState<string>('');
  const [resizeH, setResizeH] = useState<string>('');
  const [lockAspect, setLockAspect] = useState<boolean>(true);

  const [selectedOverlayId, setSelectedOverlayId] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const dragOffsetRef = useRef<{ dx: number; dy: number }>({ dx: 0, dy: 0 });

  // Interactive crop drag state
  const cropDragRef = useRef<{
    handle: CropHandle;
    startX: number;
    startY: number;
    startRect: CropRectNorm;
  } | null>(null);

  // Brush drawing mode in Draw & Shapes tab
  const [brushActive, setBrushActive] = useState<boolean>(false);
  const [brushColor, setBrushColor] = useState<string>('#dc2626');
  const [brushSize, setBrushSize] = useState<number>(8);
  const [brushOpacity, setBrushOpacity] = useState<number>(1);
  const [activeStroke, setActiveStroke] = useState<BrushStroke | null>(null);

  // Stage viewing controls
  const [zoomPct, setZoomPct] = useState<number>(100);
  const [compareOriginal, setCompareOriginal] = useState<boolean>(false);

  const [exportFormat, setExportFormat] = useState<ExportFormat>('image/jpeg');
  const [exportQuality, setExportQuality] = useState<number>(85);
  const [estimatedSize, setEstimatedSize] = useState<number | null>(null);
  const [exporting, setExporting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const textInputRef = useRef<HTMLInputElement>(null);
  const dragSnapshotRef = useRef<EditorState | null>(null);

  const commitState = useCallback((next: EditorState, pushHistory = true) => {
    setState((prev) => {
      if (prev && pushHistory) {
        setUndoStack((u) => [...u.slice(-29), prev]);
        setRedoStack([]);
      }
      return next;
    });
  }, []);

  const beginSliderEdit = () => {
    if (state && !sliderSnapshotRef.current) {
      sliderSnapshotRef.current = state;
    }
  };

  const endSliderEdit = () => {
    if (sliderSnapshotRef.current) {
      const snap = sliderSnapshotRef.current;
      sliderSnapshotRef.current = null;
      setUndoStack((u) => [...u.slice(-29), snap]);
      setRedoStack([]);
    }
  };

  const handleUndo = useCallback(() => {
    if (undoStack.length === 0 || !state) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((u) => u.slice(0, -1));
    setRedoStack((r) => [...r, state]);
    setState(prev);
  }, [undoStack, state]);

  const handleRedo = useCallback(() => {
    if (redoStack.length === 0 || !state) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    setUndoStack((u) => [...u, state]);
    setState(next);
  }, [redoStack, state]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!state) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [state, handleUndo, handleRedo]);

  const handleReset = () => {
    if (!initialSnapshot) return;
    commitState(initialSnapshot, true);
    setResizeW(String(initialSnapshot.width));
    setResizeH(String(initialSnapshot.height));
    setSelectedOverlayId(null);
    setBrushActive(false);
  };

  const handleAutoEnhance = () => {
    if (!state) return;
    commitState({
      ...state,
      brightness: 105,
      contrast: 114,
      saturation: 118,
      warmth: 6,
      filter: state.filter === 'none' ? 'vivid' : state.filter,
    });
  };

  const loadFile = (file: File) => {
    setErrorMsg(null);
    const reader = new FileReader();
    reader.onerror = () => setErrorMsg('Could not read the selected image file.');
    reader.onload = () => {
      const dataUrl = reader.result as string;
      const img = new Image();
      img.onerror = () => setErrorMsg('This image format could not be decoded by your browser.');
      img.onload = () => {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        const fresh: EditorState = {
          imageDataUrl: dataUrl,
          width: w,
          height: h,
          rotation: 0,
          straighten: 0,
          flipH: false,
          flipV: false,
          brightness: 100,
          contrast: 100,
          saturation: 100,
          warmth: 0,
          blur: 0,
          vignette: 0,
          filter: 'none',
          cornerRadius: 0,
          borderWidth: 0,
          borderColor: '#ffffff',
          texts: [],
          shapes: [],
          strokes: [],
        };
        loadedImageRef.current = { url: dataUrl, img };
        setFileName(file.name);
        setOriginalBytes(file.size);
        setInitialSnapshot(fresh);
        setState(fresh);
        setUndoStack([]);
        setRedoStack([]);
        setResizeW(String(w));
        setResizeH(String(h));
        setCropRect({ x: 0.08, y: 0.08, w: 0.84, h: 0.84 });
        setSelectedOverlayId(null);
        setBrushActive(false);
        setZoomPct(100);
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  const handleLoadSample = async () => {
    setErrorMsg(null);
    try {
      const file = await fetchImageAsFile(SAMPLE_COASTAL_IMAGE, 'coastal-pavilion.jpg');
      loadFile(file);
    } catch {
      setErrorMsg('Failed to load the sample photo. Please drop a local image file instead.');
    }
  };

  const drawRoundedRectPath = (
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number
  ) => {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  };

  const renderToCanvas = useCallback(
    (
      targetCanvas: HTMLCanvasElement,
      s: EditorState,
      img: HTMLImageElement,
      previewStroke?: BrushStroke | null
    ) => {
      const rotated = s.rotation === 90 || s.rotation === 270;
      const innerW = rotated ? s.height : s.width;
      const innerH = rotated ? s.width : s.height;
      const pad = s.borderWidth;
      const totalW = innerW + pad * 2;
      const totalH = innerH + pad * 2;

      targetCanvas.width = totalW;
      targetCanvas.height = totalH;
      const ctx = targetCanvas.getContext('2d');
      if (!ctx) return;

      ctx.clearRect(0, 0, totalW, totalH);

      ctx.save();
      if (s.cornerRadius > 0) {
        drawRoundedRectPath(ctx, 0, 0, totalW, totalH, s.cornerRadius + pad * 0.4);
        ctx.clip();
      }

      if (pad > 0) {
        ctx.fillStyle = s.borderColor;
        ctx.fillRect(0, 0, totalW, totalH);
      }

      ctx.save();
      if (s.cornerRadius > 0) {
        drawRoundedRectPath(ctx, pad, pad, innerW, innerH, s.cornerRadius);
      } else {
        ctx.beginPath();
        ctx.rect(pad, pad, innerW, innerH);
      }
      ctx.clip();

      const presetCss = FILTER_OPTIONS.find((f) => f.id === s.filter)?.css || '';
      const blurCss = s.blur > 0 ? `blur(${s.blur}px)` : '';
      ctx.filter = `brightness(${s.brightness}%) contrast(${s.contrast}%) saturate(${s.saturation}%) ${presetCss} ${blurCss}`.trim();

      const rad = ((s.rotation + s.straighten) * Math.PI) / 180;
      const straightScale =
        s.straighten !== 0
          ? 1 + Math.abs(Math.sin((s.straighten * Math.PI) / 180)) * 0.45
          : 1;

      ctx.translate(totalW / 2, totalH / 2);
      ctx.rotate(rad);
      ctx.scale((s.flipH ? -1 : 1) * straightScale, (s.flipV ? -1 : 1) * straightScale);
      ctx.drawImage(img, -s.width / 2, -s.height / 2, s.width, s.height);
      ctx.restore();

      // Warmth temperature tint overlay
      if (s.warmth !== 0) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(pad, pad, innerW, innerH);
        ctx.clip();
        ctx.fillStyle =
          s.warmth > 0
            ? `rgba(255, 145, 35, ${Math.min(0.28, s.warmth / 170)})`
            : `rgba(45, 140, 255, ${Math.min(0.28, Math.abs(s.warmth) / 170)})`;
        ctx.fillRect(pad, pad, innerW, innerH);
        ctx.restore();
      }

      // Vignette radial overlay
      if (s.vignette > 0) {
        ctx.save();
        const cx = pad + innerW / 2;
        const cy = pad + innerH / 2;
        const maxR = Math.hypot(innerW / 2, innerH / 2);
        const grad = ctx.createRadialGradient(cx, cy, maxR * 0.35, cx, cy, maxR);
        grad.addColorStop(0, 'rgba(0,0,0,0)');
        grad.addColorStop(1, `rgba(0,0,0,${Math.min(0.88, s.vignette / 90)})`);
        ctx.fillStyle = grad;
        ctx.fillRect(pad, pad, innerW, innerH);
        ctx.restore();
      }

      // Draw shapes & privacy blur regions
      const hasBlurShape = s.shapes.some((sh) => sh.kind === 'blur');
      let blurSourceCanvas: HTMLCanvasElement | null = null;
      if (hasBlurShape) {
        blurSourceCanvas = document.createElement('canvas');
        blurSourceCanvas.width = totalW;
        blurSourceCanvas.height = totalH;
        const bCtx = blurSourceCanvas.getContext('2d');
        bCtx?.drawImage(targetCanvas, 0, 0);
      }

      s.shapes.forEach((shape) => {
        const sx = pad + shape.xNorm * innerW;
        const sy = pad + shape.yNorm * innerH;
        const sw = shape.wNorm * innerW;
        const sh = shape.hNorm * innerH;

        if (shape.kind === 'blur' && blurSourceCanvas) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(sx, sy, sw, sh);
          ctx.clip();
          ctx.filter = `blur(${Math.max(12, Math.round(innerW / 45))}px)`;
          ctx.drawImage(blurSourceCanvas, 0, 0);
          ctx.filter = 'none';
          ctx.fillStyle = 'rgba(255,255,255,0.08)';
          ctx.fillRect(sx, sy, sw, sh);
          ctx.restore();
          return;
        }

        ctx.save();
        ctx.globalAlpha = shape.opacity;
        ctx.strokeStyle = shape.color;
        ctx.fillStyle = shape.color;
        ctx.lineWidth = Math.max(2, shape.strokeWidth * (innerW / 900));
        if (shape.kind === 'rect') {
          if (shape.filled) ctx.fillRect(sx, sy, sw, sh);
          else ctx.strokeRect(sx, sy, sw, sh);
        } else if (shape.kind === 'circle') {
          ctx.beginPath();
          ctx.ellipse(sx + sw / 2, sy + sh / 2, Math.abs(sw / 2), Math.abs(sh / 2), 0, 0, Math.PI * 2);
          if (shape.filled) ctx.fill();
          else ctx.stroke();
        } else if (shape.kind === 'line' || shape.kind === 'arrow') {
          const ex = sx + sw;
          const ey = sy + sh;
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(ex, ey);
          ctx.stroke();
          if (shape.kind === 'arrow') {
            const angle = Math.atan2(ey - sy, ex - sx);
            const headLen = Math.max(12, ctx.lineWidth * 4);
            ctx.beginPath();
            ctx.moveTo(ex, ey);
            ctx.lineTo(ex - headLen * Math.cos(angle - Math.PI / 6), ey - headLen * Math.sin(angle - Math.PI / 6));
            ctx.moveTo(ex, ey);
            ctx.lineTo(ex - headLen * Math.cos(angle + Math.PI / 6), ey - headLen * Math.sin(angle + Math.PI / 6));
            ctx.stroke();
          }
        }
        ctx.restore();
      });

      // Draw freehand strokes
      const allStrokes = previewStroke ? [...s.strokes, previewStroke] : s.strokes;
      allStrokes.forEach((stroke) => {
        if (stroke.points.length < 2) return;
        ctx.save();
        ctx.globalAlpha = stroke.opacity;
        ctx.strokeStyle = stroke.color;
        ctx.lineWidth = Math.max(2, stroke.size * (innerW / 900));
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        stroke.points.forEach((pt, idx) => {
          const px = pad + pt.x * innerW;
          const py = pad + pt.y * innerH;
          if (idx === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.stroke();
        ctx.restore();
      });

      // Draw text overlays
      s.texts.forEach((t) => {
        const tx = pad + t.xNorm * innerW;
        const ty = pad + t.yNorm * innerH;
        const scaledSize = Math.max(14, Math.round(t.fontSize * (innerW / 900)));
        ctx.save();
        ctx.globalAlpha = t.opacity;
        ctx.font = `${t.italic ? 'italic ' : ''}${t.bold ? '700' : '500'} ${scaledSize}px ${FONT_CSS[t.fontFamily]}`;
        ctx.textBaseline = 'middle';
        ctx.textAlign = 'center';

        if (t.bgEnabled) {
          const metrics = ctx.measureText(t.text || ' ');
          const boxW = metrics.width + scaledSize * 0.7;
          const boxH = scaledSize * 1.45;
          ctx.fillStyle = t.bgColor;
          drawRoundedRectPath(ctx, tx - boxW / 2, ty - boxH / 2, boxW, boxH, scaledSize * 0.22);
          ctx.fill();
        } else {
          ctx.shadowColor = 'rgba(0,0,0,0.32)';
          ctx.shadowBlur = 4;
        }

        ctx.fillStyle = t.color;
        ctx.fillText(t.text, tx, ty);
        ctx.restore();
      });

      ctx.restore();
    },
    []
  );

  // Re-render live preview canvas
  useEffect(() => {
    if (!state || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const baseState = compareOriginal && initialSnapshot ? initialSnapshot : state;
    // During Crop tab, render unframed so drag/resize crop handles align pixel-for-pixel with applyCrop
    const displayState =
      activeTab === 'crop' && !compareOriginal
        ? { ...baseState, borderWidth: 0, cornerRadius: 0 }
        : baseState;

    if (loadedImageRef.current && loadedImageRef.current.url === displayState.imageDataUrl) {
      renderToCanvas(canvas, displayState, loadedImageRef.current.img, compareOriginal ? null : activeStroke);
    } else {
      const img = new Image();
      img.onload = () => {
        loadedImageRef.current = { url: displayState.imageDataUrl, img };
        renderToCanvas(canvas, displayState, img, compareOriginal ? null : activeStroke);
      };
      img.src = displayState.imageDataUrl;
    }
  }, [state, initialSnapshot, compareOriginal, activeTab, activeStroke, renderToCanvas]);

  // Estimate export file size when Export tab is active
  useEffect(() => {
    if (activeTab !== 'export' || !canvasRef.current || !state) return;
    const timer = setTimeout(() => {
      canvasRef.current?.toBlob(
        (blob) => {
          if (blob) setEstimatedSize(blob.size);
        },
        exportFormat,
        exportQuality / 100
      );
    }, 120);
    return () => clearTimeout(timer);
  }, [activeTab, exportFormat, exportQuality, state]);

  const applyCrop = () => {
    if (!state || !canvasRef.current) return;
    const srcCanvas = document.createElement('canvas');
    const img = loadedImageRef.current?.img;
    if (!img) return;
    renderToCanvas(
      srcCanvas,
      { ...state, borderWidth: 0, cornerRadius: 0, texts: [], shapes: [], strokes: [] },
      img
    );

    const sx = Math.round(cropRect.x * srcCanvas.width);
    const sy = Math.round(cropRect.y * srcCanvas.height);
    const sw = Math.max(20, Math.round(cropRect.w * srcCanvas.width));
    const sh = Math.max(20, Math.round(cropRect.h * srcCanvas.height));

    const outCanvas = document.createElement('canvas');
    outCanvas.width = sw;
    outCanvas.height = sh;
    const outCtx = outCanvas.getContext('2d');
    if (!outCtx) return;
    outCtx.drawImage(srcCanvas, sx, sy, sw, sh, 0, 0, sw, sh);

    const nextDataUrl = outCanvas.toDataURL('image/png');
    const nextState: EditorState = {
      ...state,
      imageDataUrl: nextDataUrl,
      width: sw,
      height: sh,
      rotation: 0,
      straighten: 0,
      flipH: false,
      flipV: false,
      brightness: 100,
      contrast: 100,
      saturation: 100,
      warmth: 0,
      blur: 0,
      vignette: 0,
      filter: 'none',
    };
    commitState(nextState, true);
    setResizeW(String(sw));
    setResizeH(String(sh));
    setCropRect({ x: 0.08, y: 0.08, w: 0.84, h: 0.84 });
    setActiveTab('adjust');
  };

  const applyResize = (customW?: number, customH?: number) => {
    if (!state) return;
    const w = Math.max(16, Math.min(8000, Math.round(customW ?? (Number(resizeW) || state.width))));
    const h = Math.max(16, Math.min(8000, Math.round(customH ?? (Number(resizeH) || state.height))));
    setResizeW(String(w));
    setResizeH(String(h));
    commitState({ ...state, width: w, height: h }, true);
  };

  const handleAspectPreset = (aspect: CropAspect) => {
    setCropAspect(aspect);
    if (!state) return;
    if (aspect === 'free') {
      setCropRect({ x: 0.08, y: 0.08, w: 0.84, h: 0.84 });
      return;
    }
    const [rw, rh] = aspect.split(':').map(Number);
    const targetRatio = rw / rh;
    const rotated = state.rotation === 90 || state.rotation === 270;
    const curW = rotated ? state.height : state.width;
    const curH = rotated ? state.width : state.height;
    const canvasRatio = curW / curH;
    let w = 0.84;
    let h = (w * canvasRatio) / targetRatio;
    if (h > 0.86) {
      h = 0.86;
      w = (h * targetRatio) / canvasRatio;
    }
    setCropRect({
      x: Math.max(0, (1 - w) / 2),
      y: Math.max(0, (1 - h) / 2),
      w: Math.min(1, w),
      h: Math.min(1, h),
    });
  };

  const addTextOverlay = (preset: 'headline' | 'caption' | 'watermark' = 'headline') => {
    if (!state) return;
    const id = `txt_${Date.now()}`;
    const nextText: TextOverlay =
      preset === 'watermark'
        ? {
            id,
            text: '© FolioPress',
            xNorm: 0.8,
            yNorm: 0.88,
            fontSize: 24,
            color: '#ffffff',
            bold: true,
            italic: false,
            fontFamily: 'sans',
            bgEnabled: false,
            bgColor: '#111827',
            opacity: 0.65,
          }
        : preset === 'caption'
          ? {
              id,
              text: 'Photo caption',
              xNorm: 0.5,
              yNorm: 0.84,
              fontSize: 28,
              color: '#ffffff',
              bold: false,
              italic: false,
              fontFamily: 'sans',
              bgEnabled: true,
              bgColor: '#111827',
              opacity: 0.9,
            }
          : {
              id,
              text: 'Your Headline',
              xNorm: 0.5,
              yNorm: 0.45,
              fontSize: 48,
              color: '#ffffff',
              bold: true,
              italic: false,
              fontFamily: 'sans',
              bgEnabled: false,
              bgColor: '#111827',
              opacity: 1,
            };
    commitState({ ...state, texts: [...state.texts, nextText] }, true);
    setSelectedOverlayId(id);
    setBrushActive(false);
    setTimeout(() => textInputRef.current?.focus(), 40);
  };

  const addShapeOverlay = (kind: ShapeOverlay['kind']) => {
    if (!state) return;
    const id = `shp_${Date.now()}`;
    const nextShape: ShapeOverlay = {
      id,
      kind,
      xNorm: 0.35,
      yNorm: 0.35,
      wNorm: 0.25,
      hNorm: kind === 'line' || kind === 'arrow' ? 0.12 : 0.22,
      color: '#2563eb',
      strokeWidth: 6,
      filled: false,
      opacity: 1,
    };
    commitState({ ...state, shapes: [...state.shapes, nextShape] }, true);
    setSelectedOverlayId(id);
    setBrushActive(false);
  };

  const duplicateSelectedOverlay = () => {
    if (!state || !selectedOverlayId) return;
    const txt = state.texts.find((t) => t.id === selectedOverlayId);
    if (txt) {
      const id = `txt_${Date.now()}`;
      commitState({
        ...state,
        texts: [
          ...state.texts,
          { ...txt, id, xNorm: Math.min(0.92, txt.xNorm + 0.05), yNorm: Math.min(0.92, txt.yNorm + 0.05) },
        ],
      });
      setSelectedOverlayId(id);
      return;
    }
    const shp = state.shapes.find((s) => s.id === selectedOverlayId);
    if (shp) {
      const id = `shp_${Date.now()}`;
      commitState({
        ...state,
        shapes: [
          ...state.shapes,
          { ...shp, id, xNorm: Math.min(0.85, shp.xNorm + 0.05), yNorm: Math.min(0.85, shp.yNorm + 0.05) },
        ],
      });
      setSelectedOverlayId(id);
    }
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!state || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));

    if (activeTab === 'shapes' && brushActive) {
      setActiveStroke({
        id: `stk_${Date.now()}`,
        points: [{ x: nx, y: ny }],
        color: brushColor,
        size: brushSize,
        opacity: brushOpacity,
      });
      return;
    }

    for (let i = state.texts.length - 1; i >= 0; i--) {
      const t = state.texts[i];
      if (Math.abs(nx - t.xNorm) < 0.16 && Math.abs(ny - t.yNorm) < 0.09) {
        dragSnapshotRef.current = state;
        setSelectedOverlayId(t.id);
        setDraggingId(t.id);
        setActiveTab('text');
        dragOffsetRef.current = { dx: nx - t.xNorm, dy: ny - t.yNorm };
        return;
      }
    }

    for (let i = state.shapes.length - 1; i >= 0; i--) {
      const sh = state.shapes[i];
      const cx = sh.xNorm + sh.wNorm / 2;
      const cy = sh.yNorm + sh.hNorm / 2;
      if (
        Math.abs(nx - cx) < Math.max(0.12, Math.abs(sh.wNorm / 2)) &&
        Math.abs(ny - cy) < Math.max(0.1, Math.abs(sh.hNorm / 2))
      ) {
        dragSnapshotRef.current = state;
        setSelectedOverlayId(sh.id);
        setDraggingId(sh.id);
        setActiveTab('shapes');
        dragOffsetRef.current = { dx: nx - sh.xNorm, dy: ny - sh.yNorm };
        return;
      }
    }

    setSelectedOverlayId(null);
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const rawNx = (e.clientX - rect.left) / rect.width;
    const rawNy = (e.clientY - rect.top) / rect.height;

    if (activeStroke) {
      const cx = Math.max(0, Math.min(1, rawNx));
      const cy = Math.max(0, Math.min(1, rawNy));
      setActiveStroke((prev) => (prev ? { ...prev, points: [...prev.points, { x: cx, y: cy }] } : null));
      return;
    }

    if (!draggingId || !state) return;
    const nx = Math.max(0.02, Math.min(0.98, rawNx - dragOffsetRef.current.dx));
    const ny = Math.max(0.02, Math.min(0.98, rawNy - dragOffsetRef.current.dy));

    setState((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        texts: prev.texts.map((t) => (t.id === draggingId ? { ...t, xNorm: nx, yNorm: ny } : t)),
        shapes: prev.shapes.map((s) => (s.id === draggingId ? { ...s, xNorm: nx, yNorm: ny } : s)),
      };
    });
  };

  const handleCanvasPointerUp = () => {
    if (activeStroke && state) {
      if (activeStroke.points.length > 1) {
        commitState({ ...state, strokes: [...state.strokes, activeStroke] }, true);
      }
      setActiveStroke(null);
    }
    if (draggingId) {
      if (dragSnapshotRef.current) {
        const snap = dragSnapshotRef.current;
        dragSnapshotRef.current = null;
        setUndoStack((u) => [...u.slice(-29), snap]);
        setRedoStack([]);
      }
      setDraggingId(null);
    }
  };

  // Interactive crop box pointer handlers
  const startCropDrag = (e: React.PointerEvent, handle: CropHandle) => {
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    cropDragRef.current = {
      handle,
      startX: e.clientX,
      startY: e.clientY,
      startRect: { ...cropRect },
    };
  };

  const moveCropDrag = (e: React.PointerEvent) => {
    const drag = cropDragRef.current;
    if (!drag || !canvasRef.current || !state) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const dx = (e.clientX - drag.startX) / Math.max(1, rect.width);
    const dy = (e.clientY - drag.startY) / Math.max(1, rect.height);
    const s = drag.startRect;

    if (drag.handle === 'move') {
      setCropRect({
        x: Math.max(0, Math.min(1 - s.w, s.x + dx)),
        y: Math.max(0, Math.min(1 - s.h, s.y + dy)),
        w: s.w,
        h: s.h,
      });
      return;
    }

    const minSize = 0.08;
    let next = { ...s };
    if (drag.handle === 'se') {
      next.w = Math.max(minSize, Math.min(1 - s.x, s.w + dx));
      next.h = Math.max(minSize, Math.min(1 - s.y, s.h + dy));
    } else if (drag.handle === 'nw') {
      const nx = Math.max(0, Math.min(s.x + s.w - minSize, s.x + dx));
      const ny = Math.max(0, Math.min(s.y + s.h - minSize, s.y + dy));
      next = { x: nx, y: ny, w: s.x + s.w - nx, h: s.y + s.h - ny };
    } else if (drag.handle === 'ne') {
      const ny = Math.max(0, Math.min(s.y + s.h - minSize, s.y + dy));
      next = {
        x: s.x,
        y: ny,
        w: Math.max(minSize, Math.min(1 - s.x, s.w + dx)),
        h: s.y + s.h - ny,
      };
    } else if (drag.handle === 'sw') {
      const nx = Math.max(0, Math.min(s.x + s.w - minSize, s.x + dx));
      next = {
        x: nx,
        y: s.y,
        w: s.x + s.w - nx,
        h: Math.max(minSize, Math.min(1 - s.y, s.h + dy)),
      };
    }

    if (cropAspect !== 'free') {
      const [rw, rh] = cropAspect.split(':').map(Number);
      const targetRatio = rw / rh;
      const rot = state.rotation === 90 || state.rotation === 270;
      const curW = rot ? state.height : state.width;
      const curH = rot ? state.width : state.height;
      const canvasRatio = curW / curH;
      const desiredH = (next.w * canvasRatio) / targetRatio;
      if (next.y + desiredH <= 1 && desiredH >= minSize) {
        next.h = desiredH;
      } else {
        const clampedH = Math.min(1 - next.y, Math.max(minSize, desiredH));
        next.h = clampedH;
        next.w = Math.min(1 - next.x, (clampedH * targetRatio) / canvasRatio);
      }
    }

    setCropRect(next);
  };

  const endCropDrag = () => {
    cropDragRef.current = null;
  };

  const handleExport = async () => {
    if (!canvasRef.current || !state) return;
    setExporting(true);
    setErrorMsg(null);
    try {
      const blob = await new Promise<Blob>((resolve, reject) => {
        canvasRef.current?.toBlob(
          (b) => (b ? resolve(b) : reject(new Error('Export failed'))),
          exportFormat,
          exportQuality / 100
        );
      });
      const actualMime = blob.type || exportFormat;
      const ext = mimeToExtension(actualMime);
      const outName = `${stripExtension(fileName)}-edited.${ext}`;
      downloadBlob(blob, outName);

      await recordProcessing({
        tool: 'photo-editor',
        actionSummary: `Edited & exported ${mimeToLabel(actualMime)} (${state.width}×${state.height}px)`,
        fileName: outName,
        fileCount: 1,
        originalBytes: originalBytes || blob.size,
        outputBytes: blob.size,
        outputFormat: mimeToLabel(actualMime),
      });
    } catch {
      setErrorMsg('Could not export the edited image. Try selecting JPG or PNG format.');
    } finally {
      setExporting(false);
    }
  };

  const selectedText = state?.texts.find((t) => t.id === selectedOverlayId) || null;
  const selectedShape = state?.shapes.find((s) => s.id === selectedOverlayId) || null;
  const rotated = state ? state.rotation === 90 || state.rotation === 270 : false;
  const displayW = state ? (rotated ? state.height : state.width) : 0;
  const displayH = state ? (rotated ? state.width : state.height) : 0;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-5">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
            Photo Editor
          </h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Quick filters, drag-to-crop, text, drawing, blur privacy, frames, and local export.
          </p>
        </div>

        {state && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleAutoEnhance}
              className="h-9 px-3 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/40 text-xs font-medium text-blue-700 dark:text-blue-300 inline-flex items-center gap-1.5 hover:bg-blue-100/70 dark:hover:bg-blue-950/60"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Auto Enhance</span>
            </button>
            <button
              type="button"
              onClick={handleUndo}
              disabled={undoStack.length === 0}
              title="Undo (Ctrl+Z)"
              className="h-9 px-3 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-xs font-medium text-zinc-700 dark:text-zinc-200 inline-flex items-center gap-1.5 disabled:opacity-40"
            >
              <Undo2 className="w-3.5 h-3.5" />
              <span>Undo</span>
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={redoStack.length === 0}
              title="Redo (Ctrl+Y)"
              className="h-9 px-3 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-xs font-medium text-zinc-700 dark:text-zinc-200 inline-flex items-center gap-1.5 disabled:opacity-40"
            >
              <Redo2 className="w-3.5 h-3.5" />
              <span>Redo</span>
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="h-9 px-3 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-xs font-medium text-zinc-700 dark:text-zinc-200 inline-flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('export')}
              className="h-9 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download</span>
            </button>
          </div>
        )}
      </div>

      <GuestBanner navigate={navigate} />

      {errorMsg && (
        <div className="rounded-lg border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 px-4 py-2.5 text-sm text-red-700 dark:text-red-300 flex items-center justify-between gap-3">
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg(null)} className="text-xs underline">
            Dismiss
          </button>
        </div>
      )}

      {!state ? (
        <DropZone
          accept="image/jpeg,image/png,image/webp,image/avif"
          multiple={false}
          title="Drop a photo here to start editing"
          subtitle="Supports JPG, PNG, WebP, and AVIF — instant live preview inside your browser"
          onFiles={(files) => files[0] && loadFile(files[0])}
          secondaryAction={
            <button
              type="button"
              onClick={handleLoadSample}
              className="h-10 px-4 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800"
            >
              Load Sample Photo
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Controls Panel */}
          <aside className="lg:col-span-4 min-w-0 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden">
            <div className="grid grid-cols-3 sm:grid-cols-6 lg:grid-cols-3 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60">
              {[
                { id: 'adjust', label: 'Adjust', icon: Sliders },
                { id: 'crop', label: 'Crop & Size', icon: Crop },
                { id: 'text', label: 'Text', icon: Type },
                { id: 'shapes', label: 'Draw & Mark', icon: Shapes },
                { id: 'border', label: 'Frame', icon: Square },
                { id: 'export', label: 'Export', icon: Download },
              ].map((t) => {
                const Icon = t.icon;
                const active = activeTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(t.id as typeof activeTab);
                      if (t.id !== 'shapes') setBrushActive(false);
                    }}
                    className={`min-h-[44px] py-2.5 px-2 text-xs font-medium flex flex-col items-center justify-center gap-1 border-b-2 transition-colors ${
                      active
                        ? 'border-blue-600 text-blue-600 dark:text-blue-400 bg-white dark:bg-zinc-900'
                        : 'border-transparent text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span className="truncate max-w-full">{t.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="p-4 sm:p-5 space-y-5">
              {activeTab === 'adjust' && (
                <>
                  <div className="space-y-2.5">
                    <span className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                      Rotate & Flip
                    </span>
                    <div className="grid grid-cols-4 gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          commitState({
                            ...state,
                            rotation: ((state.rotation + 270) % 360) as 0 | 90 | 180 | 270,
                          })
                        }
                        title="Rotate Left 90°"
                        className="h-9 rounded-lg border border-zinc-200 dark:border-zinc-800 flex items-center justify-center hover:bg-zinc-50 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300"
                      >
                        <RotateCcw className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          commitState({
                            ...state,
                            rotation: ((state.rotation + 90) % 360) as 0 | 90 | 180 | 270,
                          })
                        }
                        title="Rotate Right 90°"
                        className="h-9 rounded-lg border border-zinc-200 dark:border-zinc-800 flex items-center justify-center hover:bg-zinc-50 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-300"
                      >
                        <RotateCw className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => commitState({ ...state, flipH: !state.flipH })}
                        title="Flip Horizontal"
                        className={`h-9 rounded-lg border flex items-center justify-center ${
                          state.flipH
                            ? 'border-blue-600 bg-blue-50 text-blue-600 dark:bg-blue-950/40 dark:text-blue-400'
                            : 'border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300'
                        }`}
                      >
                        <FlipHorizontal className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => commitState({ ...state, flipV: !state.flipV })}
                        title="Flip Vertical"
                        className={`h-9 rounded-lg border flex items-center justify-center ${
                          state.flipV
                            ? 'border-blue-600 bg-blue-50 text-blue-600 dark:bg-blue-950/40 dark:text-blue-400'
                            : 'border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300'
                        }`}
                      >
                        <FlipVertical className="w-4 h-4" />
                      </button>
                    </div>
                    <div>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="text-zinc-600 dark:text-zinc-400">Straighten Angle</span>
                        <div className="flex items-center gap-2">
                          <span className="font-mono tabular-nums">{state.straighten}°</span>
                          {state.straighten !== 0 && (
                            <button
                              type="button"
                              onClick={() => commitState({ ...state, straighten: 0 })}
                              className="text-blue-600 dark:text-blue-400 hover:underline"
                            >
                              0°
                            </button>
                          )}
                        </div>
                      </div>
                      <input
                        type="range"
                        min={-45}
                        max={45}
                        value={state.straighten}
                        onPointerDown={beginSliderEdit}
                        onPointerUp={endSliderEdit}
                        onPointerCancel={endSliderEdit}
                        onBlur={endSliderEdit}
                        onChange={(e) => setState({ ...state, straighten: Number(e.target.value) })}
                        className="w-full accent-blue-600"
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <span className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                      Quick Filters
                    </span>
                    <div className="grid grid-cols-3 gap-1.5">
                      {FILTER_OPTIONS.map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => commitState({ ...state, filter: f.id })}
                          className={`py-2 px-2 rounded-lg border text-xs font-medium transition-colors truncate ${
                            state.filter === f.id
                              ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/40 dark:text-blue-300'
                              : 'border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-3 pt-2 border-t border-zinc-200 dark:border-zinc-800">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                        Tone & Color
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          commitState({
                            ...state,
                            brightness: 100,
                            contrast: 100,
                            saturation: 100,
                            warmth: 0,
                            blur: 0,
                            vignette: 0,
                          })
                        }
                        className="text-xs text-blue-600 dark:text-blue-400 hover:underline"
                      >
                        Reset Sliders
                      </button>
                    </div>

                    {[
                      { key: 'brightness' as const, label: 'Brightness', min: 40, max: 160, unit: '%' },
                      { key: 'contrast' as const, label: 'Contrast', min: 40, max: 160, unit: '%' },
                      { key: 'saturation' as const, label: 'Saturation', min: 0, max: 200, unit: '%' },
                      { key: 'warmth' as const, label: 'Warmth', min: -50, max: 50, unit: '' },
                      { key: 'blur' as const, label: 'Blur', min: 0, max: 12, unit: 'px' },
                      { key: 'vignette' as const, label: 'Vignette', min: 0, max: 80, unit: '%' },
                    ].map((item) => (
                      <div key={item.key}>
                        <div className="flex justify-between text-xs mb-1">
                          <span className="font-medium text-zinc-700 dark:text-zinc-300">{item.label}</span>
                          <span className="font-mono tabular-nums">
                            {state[item.key]}
                            {item.unit}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={item.min}
                          max={item.max}
                          value={state[item.key]}
                          onPointerDown={beginSliderEdit}
                          onPointerUp={endSliderEdit}
                          onPointerCancel={endSliderEdit}
                          onBlur={endSliderEdit}
                          onChange={(e) =>
                            setState({ ...state, [item.key]: Number(e.target.value) })
                          }
                          className="w-full accent-blue-600"
                        />
                      </div>
                    ))}
                  </div>
                </>
              )}

              {activeTab === 'crop' && (
                <div className="space-y-5">
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                        Drag Box on Photo to Crop
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setCropAspect('free');
                          setCropRect({ x: 0.08, y: 0.08, w: 0.84, h: 0.84 });
                        }}
                        className="text-xs text-blue-600 dark:text-blue-400 hover:underline"
                      >
                        Reset Box
                      </button>
                    </div>
                    <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-3 gap-1.5">
                      {(['free', '1:1', '4:3', '16:9', '4:5', '9:16', '3:2'] as CropAspect[]).map((asp) => (
                        <button
                          key={asp}
                          type="button"
                          onClick={() => handleAspectPreset(asp)}
                          className={`py-2 rounded-lg border text-xs font-medium ${
                            cropAspect === asp
                              ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/40 dark:text-blue-300'
                              : 'border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800'
                          }`}
                        >
                          {asp === 'free' ? 'Free' : asp}
                        </button>
                      ))}
                    </div>
                    <div className="rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 px-3 py-2 text-xs flex items-center justify-between">
                      <span className="text-zinc-500 dark:text-zinc-400">Crop Selection</span>
                      <span className="font-mono tabular-nums font-medium text-zinc-900 dark:text-zinc-100">
                        {Math.round(cropRect.w * displayW)} × {Math.round(cropRect.h * displayH)} px
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={applyCrop}
                      className="w-full h-10 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold"
                    >
                      Apply Crop
                    </button>
                  </div>

                  <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                        Resize Dimensions
                      </span>
                      <label className="flex items-center gap-1.5 text-xs text-zinc-600 dark:text-zinc-400 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={lockAspect}
                          onChange={(e) => setLockAspect(e.target.checked)}
                          className="accent-blue-600"
                        />
                        Lock ratio
                      </label>
                    </div>
                    <div className="grid grid-cols-4 gap-1.5">
                      {[0.25, 0.5, 0.75, 1.5].map((scale) => (
                        <button
                          key={scale}
                          type="button"
                          onClick={() =>
                            applyResize(Math.round(state.width * scale), Math.round(state.height * scale))
                          }
                          className="h-8 rounded-lg border border-zinc-200 dark:border-zinc-800 text-xs font-mono hover:bg-zinc-50 dark:hover:bg-zinc-800"
                        >
                          {Math.round(scale * 100)}%
                        </button>
                      ))}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-[11px] text-zinc-500">Width (px)</label>
                        <input
                          type="number"
                          value={resizeW}
                          onChange={(e) => {
                            const val = e.target.value;
                            setResizeW(val);
                            if (lockAspect && Number(val) > 0) {
                              const ratio = state.height / state.width;
                              setResizeH(String(Math.round(Number(val) * ratio)));
                            }
                          }}
                          className="w-full min-w-0 h-9 px-2.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-mono tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] text-zinc-500">Height (px)</label>
                        <input
                          type="number"
                          value={resizeH}
                          onChange={(e) => {
                            const val = e.target.value;
                            setResizeH(val);
                            if (lockAspect && Number(val) > 0) {
                              const ratio = state.width / state.height;
                              setResizeW(String(Math.round(Number(val) * ratio)));
                            }
                          }}
                          className="w-full min-w-0 h-9 px-2.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-mono tabular-nums"
                        />
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => applyResize()}
                      className="w-full h-9 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800"
                    >
                      Apply Custom Size
                    </button>
                  </div>
                </div>
              )}

              {activeTab === 'text' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() => addTextOverlay('headline')}
                      className="h-9 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center justify-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Headline</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => addTextOverlay('caption')}
                      className="h-9 rounded-lg border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-xs font-medium"
                    >
                      + Caption
                    </button>
                    <button
                      type="button"
                      onClick={() => addTextOverlay('watermark')}
                      className="h-9 rounded-lg border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-xs font-medium"
                    >
                      + Watermark
                    </button>
                  </div>

                  {state.texts.length === 0 ? (
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      Click a button above to add text, then drag it anywhere on the photo.
                    </p>
                  ) : (
                    <div className="space-y-1.5 max-h-36 overflow-y-auto">
                      {state.texts.map((t) => (
                        <div
                          key={t.id}
                          onClick={() => setSelectedOverlayId(t.id)}
                          className={`p-2 rounded-lg border cursor-pointer flex items-center justify-between gap-2 ${
                            selectedOverlayId === t.id
                              ? 'border-blue-600 bg-blue-50/50 dark:bg-blue-950/30'
                              : 'border-zinc-200 dark:border-zinc-800'
                          }`}
                        >
                          <span className="text-xs font-medium truncate">{t.text || '(Empty)'}</span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              commitState({ ...state, texts: state.texts.filter((x) => x.id !== t.id) });
                              if (selectedOverlayId === t.id) setSelectedOverlayId(null);
                            }}
                            className="text-zinc-400 hover:text-red-500 p-0.5"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {selectedText && (
                    <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800 space-y-3">
                      <input
                        ref={textInputRef}
                        type="text"
                        value={selectedText.text}
                        placeholder="Type your text"
                        onChange={(e) =>
                          setState({
                            ...state,
                            texts: state.texts.map((t) =>
                              t.id === selectedText.id ? { ...t, text: e.target.value } : t
                            ),
                          })
                        }
                        className="w-full h-9 px-3 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm"
                      />

                      <div className="flex flex-wrap items-center gap-1.5">
                        {QUICK_COLORS.map((c) => (
                          <button
                            key={c}
                            type="button"
                            onClick={() =>
                              commitState({
                                ...state,
                                texts: state.texts.map((t) =>
                                  t.id === selectedText.id ? { ...t, color: c } : t
                                ),
                              })
                            }
                            style={{ backgroundColor: c }}
                            className={`w-6 h-6 rounded-full border ${
                              selectedText.color.toLowerCase() === c
                                ? 'ring-2 ring-blue-600 ring-offset-1 border-white'
                                : 'border-zinc-300 dark:border-zinc-700'
                            }`}
                          />
                        ))}
                        <input
                          type="color"
                          value={selectedText.color}
                          onChange={(e) =>
                            setState({
                              ...state,
                              texts: state.texts.map((t) =>
                                t.id === selectedText.id ? { ...t, color: e.target.value } : t
                              ),
                            })
                          }
                          className="w-7 h-7 rounded cursor-pointer border border-zinc-300 dark:border-zinc-700"
                        />
                      </div>

                      <div className="grid grid-cols-3 gap-1.5">
                        {(['sans', 'serif', 'mono'] as FontChoice[]).map((ff) => (
                          <button
                            key={ff}
                            type="button"
                            onClick={() =>
                              commitState({
                                ...state,
                                texts: state.texts.map((t) =>
                                  t.id === selectedText.id ? { ...t, fontFamily: ff } : t
                                ),
                              })
                            }
                            className={`h-8 rounded-lg border text-xs capitalize ${
                              selectedText.fontFamily === ff
                                ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300'
                                : 'border-zinc-200 dark:border-zinc-800'
                            }`}
                          >
                            {ff}
                          </button>
                        ))}
                      </div>

                      <div className="flex items-center gap-2">
                        <div className="flex-1">
                          <div className="flex justify-between text-[11px] mb-0.5 text-zinc-500">
                            <span>Size</span>
                            <span className="font-mono">{selectedText.fontSize}px</span>
                          </div>
                          <input
                            type="range"
                            min={14}
                            max={130}
                            value={selectedText.fontSize}
                            onChange={(e) =>
                              setState({
                                ...state,
                                texts: state.texts.map((t) =>
                                  t.id === selectedText.id ? { ...t, fontSize: Number(e.target.value) } : t
                                ),
                              })
                            }
                            className="w-full accent-blue-600"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            commitState({
                              ...state,
                              texts: state.texts.map((t) =>
                                t.id === selectedText.id ? { ...t, bold: !t.bold } : t
                              ),
                            })
                          }
                          className={`px-2.5 h-9 rounded-lg border text-xs font-bold ${
                            selectedText.bold
                              ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300'
                              : 'border-zinc-300 dark:border-zinc-700'
                          }`}
                        >
                          B
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            commitState({
                              ...state,
                              texts: state.texts.map((t) =>
                                t.id === selectedText.id ? { ...t, italic: !t.italic } : t
                              ),
                            })
                          }
                          className={`px-2.5 h-9 rounded-lg border text-xs italic font-serif ${
                            selectedText.italic
                              ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300'
                              : 'border-zinc-300 dark:border-zinc-700'
                          }`}
                        >
                          I
                        </button>
                      </div>

                      <div className="flex items-center justify-between text-xs">
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={selectedText.bgEnabled}
                            onChange={(e) =>
                              commitState({
                                ...state,
                                texts: state.texts.map((t) =>
                                  t.id === selectedText.id ? { ...t, bgEnabled: e.target.checked } : t
                                ),
                              })
                            }
                            className="accent-blue-600"
                          />
                          <span>Background box</span>
                        </label>
                        {selectedText.bgEnabled && (
                          <input
                            type="color"
                            value={selectedText.bgColor}
                            onChange={(e) =>
                              setState({
                                ...state,
                                texts: state.texts.map((t) =>
                                  t.id === selectedText.id ? { ...t, bgColor: e.target.value } : t
                                ),
                              })
                            }
                            className="w-7 h-7 rounded border border-zinc-300 dark:border-zinc-700"
                          />
                        )}
                      </div>

                      <div>
                        <div className="flex justify-between text-[11px] mb-0.5 text-zinc-500">
                          <span>Opacity</span>
                          <span className="font-mono">{Math.round(selectedText.opacity * 100)}%</span>
                        </div>
                        <input
                          type="range"
                          min={0.2}
                          max={1}
                          step={0.05}
                          value={selectedText.opacity}
                          onChange={(e) =>
                            setState({
                              ...state,
                              texts: state.texts.map((t) =>
                                t.id === selectedText.id ? { ...t, opacity: Number(e.target.value) } : t
                              ),
                            })
                          }
                          className="w-full accent-blue-600"
                        />
                      </div>

                      <button
                        type="button"
                        onClick={duplicateSelectedOverlay}
                        className="w-full h-8 rounded-lg border border-zinc-200 dark:border-zinc-800 text-xs font-medium inline-flex items-center justify-center gap-1.5 hover:bg-zinc-50 dark:hover:bg-zinc-800"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>Duplicate Text</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'shapes' && (
                <div className="space-y-4">
                  {/* Freehand Brush Toggle */}
                  <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 p-3 space-y-2.5 bg-zinc-50/70 dark:bg-zinc-950/50">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setBrushActive((b) => !b)}
                        className={`flex-1 h-9 px-3 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors ${
                          brushActive
                            ? 'bg-blue-600 text-white'
                            : 'border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200'
                        }`}
                      >
                        <PenLine className="w-3.5 h-3.5" />
                        <span>{brushActive ? 'Drawing Active (Drag Photo)' : 'Freehand Draw'}</span>
                      </button>
                      {state.strokes.length > 0 && (
                        <button
                          type="button"
                          onClick={() => commitState({ ...state, strokes: [] })}
                          className="h-9 px-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 text-xs text-zinc-500 hover:text-red-500"
                          title="Clear all brush strokes"
                        >
                          Clear
                        </button>
                      )}
                    </div>

                    {brushActive && (
                      <div className="space-y-2 pt-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {QUICK_COLORS.map((c) => (
                            <button
                              key={c}
                              type="button"
                              onClick={() => setBrushColor(c)}
                              style={{ backgroundColor: c }}
                              className={`w-5 h-5 rounded-full border ${
                                brushColor === c ? 'ring-2 ring-blue-600' : 'border-zinc-300'
                              }`}
                            />
                          ))}
                          <input
                            type="color"
                            value={brushColor}
                            onChange={(e) => setBrushColor(e.target.value)}
                            className="w-6 h-6 rounded border border-zinc-300"
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <div className="flex justify-between text-[11px] text-zinc-500">
                              <span>Brush Size</span>
                              <span className="font-mono">{brushSize}px</span>
                            </div>
                            <input
                              type="range"
                              min={2}
                              max={36}
                              value={brushSize}
                              onChange={(e) => setBrushSize(Number(e.target.value))}
                              className="w-full accent-blue-600"
                            />
                          </div>
                          <div>
                            <div className="flex justify-between text-[11px] text-zinc-500">
                              <span>Opacity</span>
                              <span className="font-mono">{Math.round(brushOpacity * 100)}%</span>
                            </div>
                            <input
                              type="range"
                              min={0.2}
                              max={1}
                              step={0.05}
                              value={brushOpacity}
                              onChange={(e) => setBrushOpacity(Number(e.target.value))}
                              className="w-full accent-blue-600"
                            />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Shapes & Privacy Blur */}
                  <div className="space-y-2">
                    <span className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                      Add Shape or Privacy Blur
                    </span>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(
                        [
                          { id: 'rect', label: '+ Rectangle' },
                          { id: 'circle', label: '+ Circle' },
                          { id: 'arrow', label: '+ Arrow' },
                          { id: 'line', label: '+ Line' },
                          { id: 'blur', label: '+ Blur / Hide Area' },
                        ] as Array<{ id: ShapeOverlay['kind']; label: string }>
                      ).map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => addShapeOverlay(item.id)}
                          className={`h-9 px-2 rounded-lg border border-zinc-200 dark:border-zinc-800 text-xs font-medium hover:bg-zinc-50 dark:hover:bg-zinc-800 ${
                            item.id === 'blur' ? 'col-span-2 text-blue-600 dark:text-blue-400' : ''
                          }`}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {state.shapes.map((s) => (
                    <div
                      key={s.id}
                      onClick={() => {
                        setSelectedOverlayId(s.id);
                        setBrushActive(false);
                      }}
                      className={`p-2 rounded-lg border cursor-pointer flex items-center justify-between ${
                        selectedOverlayId === s.id
                          ? 'border-blue-600 bg-blue-50/50 dark:bg-blue-950/30'
                          : 'border-zinc-200 dark:border-zinc-800'
                      }`}
                    >
                      <span className="text-xs font-medium capitalize">
                        {s.kind === 'blur' ? 'Privacy Blur Box' : s.kind}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          commitState({ ...state, shapes: state.shapes.filter((x) => x.id !== s.id) });
                          if (selectedOverlayId === s.id) setSelectedOverlayId(null);
                        }}
                        className="text-zinc-400 hover:text-red-500 p-0.5"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}

                  {selectedShape && (
                    <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800 space-y-3">
                      {selectedShape.kind !== 'blur' && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {QUICK_COLORS.map((c) => (
                            <button
                              key={c}
                              type="button"
                              onClick={() =>
                                commitState({
                                  ...state,
                                  shapes: state.shapes.map((s) =>
                                    s.id === selectedShape.id ? { ...s, color: c } : s
                                  ),
                                })
                              }
                              style={{ backgroundColor: c }}
                              className={`w-6 h-6 rounded-full border ${
                                selectedShape.color === c ? 'ring-2 ring-blue-600' : 'border-zinc-300'
                              }`}
                            />
                          ))}
                          <input
                            type="color"
                            value={selectedShape.color}
                            onChange={(e) =>
                              setState({
                                ...state,
                                shapes: state.shapes.map((s) =>
                                  s.id === selectedShape.id ? { ...s, color: e.target.value } : s
                                ),
                              })
                            }
                            className="w-7 h-7 rounded border border-zinc-300 dark:border-zinc-700"
                          />
                        </div>
                      )}

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <div className="flex justify-between text-[11px] text-zinc-500">
                            <span>Width</span>
                            <span className="font-mono">{Math.round(selectedShape.wNorm * 100)}%</span>
                          </div>
                          <input
                            type="range"
                            min={0.05}
                            max={0.85}
                            step={0.01}
                            value={selectedShape.wNorm}
                            onChange={(e) =>
                              setState({
                                ...state,
                                shapes: state.shapes.map((s) =>
                                  s.id === selectedShape.id ? { ...s, wNorm: Number(e.target.value) } : s
                                ),
                              })
                            }
                            className="w-full accent-blue-600"
                          />
                        </div>
                        <div>
                          <div className="flex justify-between text-[11px] text-zinc-500">
                            <span>Height</span>
                            <span className="font-mono">{Math.round(selectedShape.hNorm * 100)}%</span>
                          </div>
                          <input
                            type="range"
                            min={0.04}
                            max={0.85}
                            step={0.01}
                            value={selectedShape.hNorm}
                            onChange={(e) =>
                              setState({
                                ...state,
                                shapes: state.shapes.map((s) =>
                                  s.id === selectedShape.id ? { ...s, hNorm: Number(e.target.value) } : s
                                ),
                              })
                            }
                            className="w-full accent-blue-600"
                          />
                        </div>
                      </div>

                      {selectedShape.kind !== 'blur' && (
                        <>
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <div className="flex justify-between text-[11px] text-zinc-500">
                                <span>Stroke</span>
                                <span className="font-mono">{selectedShape.strokeWidth}px</span>
                              </div>
                              <input
                                type="range"
                                min={2}
                                max={24}
                                value={selectedShape.strokeWidth}
                                onChange={(e) =>
                                  setState({
                                    ...state,
                                    shapes: state.shapes.map((s) =>
                                      s.id === selectedShape.id
                                        ? { ...s, strokeWidth: Number(e.target.value) }
                                        : s
                                    ),
                                  })
                                }
                                className="w-full accent-blue-600"
                              />
                            </div>
                            <div>
                              <div className="flex justify-between text-[11px] text-zinc-500">
                                <span>Opacity</span>
                                <span className="font-mono">{Math.round(selectedShape.opacity * 100)}%</span>
                              </div>
                              <input
                                type="range"
                                min={0.2}
                                max={1}
                                step={0.05}
                                value={selectedShape.opacity}
                                onChange={(e) =>
                                  setState({
                                    ...state,
                                    shapes: state.shapes.map((s) =>
                                      s.id === selectedShape.id ? { ...s, opacity: Number(e.target.value) } : s
                                    ),
                                  })
                                }
                                className="w-full accent-blue-600"
                              />
                            </div>
                          </div>

                          {(selectedShape.kind === 'rect' || selectedShape.kind === 'circle') && (
                            <label className="flex items-center gap-2 text-xs cursor-pointer">
                              <input
                                type="checkbox"
                                checked={selectedShape.filled}
                                onChange={(e) =>
                                  commitState({
                                    ...state,
                                    shapes: state.shapes.map((s) =>
                                      s.id === selectedShape.id ? { ...s, filled: e.target.checked } : s
                                    ),
                                  })
                                }
                                className="accent-blue-600"
                              />
                              <span>Fill shape</span>
                            </label>
                          )}
                        </>
                      )}

                      <button
                        type="button"
                        onClick={duplicateSelectedOverlay}
                        className="w-full h-8 rounded-lg border border-zinc-200 dark:border-zinc-800 text-xs font-medium inline-flex items-center justify-center gap-1.5 hover:bg-zinc-50 dark:hover:bg-zinc-800"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>Duplicate Shape</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'border' && (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <span className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                      Quick Frame Presets
                    </span>
                    <div className="grid grid-cols-2 gap-1.5">
                      {[
                        { label: 'No Frame', w: 0, r: 0, c: '#ffffff' },
                        { label: 'Soft Rounded', w: 0, r: 48, c: '#ffffff' },
                        { label: 'Clean White', w: 28, r: 0, c: '#ffffff' },
                        { label: 'Gallery Black', w: 36, r: 0, c: '#111827' },
                      ].map((p) => (
                        <button
                          key={p.label}
                          type="button"
                          onClick={() =>
                            commitState({
                              ...state,
                              borderWidth: p.w,
                              cornerRadius: p.r,
                              borderColor: p.c,
                            })
                          }
                          className="h-9 rounded-lg border border-zinc-200 dark:border-zinc-800 text-xs font-medium hover:bg-zinc-50 dark:hover:bg-zinc-800"
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="font-medium">Corner Radius</span>
                      <span className="font-mono tabular-nums">{state.cornerRadius}px</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={160}
                      value={state.cornerRadius}
                      onPointerDown={beginSliderEdit}
                      onPointerUp={endSliderEdit}
                      onPointerCancel={endSliderEdit}
                      onBlur={endSliderEdit}
                      onChange={(e) => setState({ ...state, cornerRadius: Number(e.target.value) })}
                      className="w-full accent-blue-600"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="font-medium">Border Width</span>
                      <span className="font-mono tabular-nums">{state.borderWidth}px</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={120}
                      value={state.borderWidth}
                      onPointerDown={beginSliderEdit}
                      onPointerUp={endSliderEdit}
                      onPointerCancel={endSliderEdit}
                      onBlur={endSliderEdit}
                      onChange={(e) => setState({ ...state, borderWidth: Number(e.target.value) })}
                      className="w-full accent-blue-600"
                    />
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium">Border Color</span>
                    <input
                      type="color"
                      value={state.borderColor}
                      onChange={(e) => setState({ ...state, borderColor: e.target.value })}
                      className="w-10 h-9 rounded border border-zinc-300 dark:border-zinc-700"
                    />
                  </div>
                </div>
              )}

              {activeTab === 'export' && (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <span className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                      Output Format
                    </span>
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          { id: 'image/jpeg', label: 'JPG', hint: 'Standard photo' },
                          { id: 'image/png', label: 'PNG', hint: 'Rounded / crisp' },
                          { id: 'image/webp', label: 'WebP', hint: 'Compact web' },
                          { id: 'image/avif', label: 'AVIF', hint: 'Smallest file' },
                        ] as Array<{ id: ExportFormat; label: string; hint: string }>
                      ).map((fmt) => (
                        <button
                          key={fmt.id}
                          type="button"
                          onClick={() => setExportFormat(fmt.id)}
                          className={`py-2 px-2.5 rounded-lg border text-left transition-colors ${
                            exportFormat === fmt.id
                              ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/40 dark:text-blue-300'
                              : 'border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300'
                          }`}
                        >
                          <div className="text-xs font-semibold">{fmt.label}</div>
                          <div className="text-[11px] opacity-75">{fmt.hint}</div>
                        </button>
                      ))}
                    </div>
                  </div>

                  {exportFormat !== 'image/png' && (
                    <div className="space-y-2">
                      <div className="flex justify-between text-xs">
                        <span>Quality</span>
                        <span className="font-mono tabular-nums">{exportQuality}%</span>
                      </div>
                      <input
                        type="range"
                        min={15}
                        max={100}
                        value={exportQuality}
                        onChange={(e) => setExportQuality(Number(e.target.value))}
                        className="w-full accent-blue-600"
                      />
                      <div className="grid grid-cols-3 gap-1.5">
                        {[
                          { label: 'Web (65%)', val: 65 },
                          { label: 'Balanced (85%)', val: 85 },
                          { label: 'High (96%)', val: 96 },
                        ].map((q) => (
                          <button
                            key={q.val}
                            type="button"
                            onClick={() => setExportQuality(q.val)}
                            className={`h-7 rounded border text-[11px] font-medium ${
                              exportQuality === q.val
                                ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300'
                                : 'border-zinc-200 dark:border-zinc-800'
                            }`}
                          >
                            {q.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {estimatedSize !== null && (
                    <div className="rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 p-3 text-xs space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="text-zinc-500 dark:text-zinc-400">Estimated Export Size</span>
                        <span className="font-mono tabular-nums font-semibold text-zinc-900 dark:text-zinc-100">
                          {formatBytes(estimatedSize).kb} ({formatBytes(estimatedSize).mb})
                        </span>
                      </div>
                      {originalBytes > 0 && (
                        <div className="flex items-center justify-between text-[11px] text-zinc-500">
                          <span>Original Size</span>
                          <span className="font-mono tabular-nums">{formatBytes(originalBytes).kb}</span>
                        </div>
                      )}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={handleExport}
                    disabled={exporting}
                    className="w-full h-11 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
                  >
                    {exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                    <span>Download Edited Photo</span>
                  </button>
                </div>
              )}
            </div>
          </aside>

          {/* Right Live Canvas */}
          <div className="lg:col-span-8 min-w-0 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden">
            <div className="px-4 sm:px-5 py-2.5 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-medium text-zinc-900 dark:text-zinc-100 truncate max-w-[140px] sm:max-w-[220px]">
                  {fileName}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums shrink-0">
                  {displayW}×{displayH}px
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 p-0.5">
                  <button
                    type="button"
                    onClick={() => setZoomPct((z) => Math.max(50, z - 25))}
                    title="Zoom Out"
                    className="p-1.5 rounded hover:bg-white dark:hover:bg-zinc-800"
                  >
                    <ZoomOut className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setZoomPct(100)}
                    className="px-2 font-mono tabular-nums text-[11px]"
                  >
                    {zoomPct}%
                  </button>
                  <button
                    type="button"
                    onClick={() => setZoomPct((z) => Math.min(200, z + 25))}
                    title="Zoom In"
                    className="p-1.5 rounded hover:bg-white dark:hover:bg-zinc-800"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </button>
                </div>

                <button
                  type="button"
                  onPointerDown={() => setCompareOriginal(true)}
                  onPointerUp={() => setCompareOriginal(false)}
                  onPointerLeave={() => setCompareOriginal(false)}
                  className={`h-8 px-2.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1 select-none ${
                    compareOriginal
                      ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300'
                      : 'border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-800'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>{compareOriginal ? 'Original' : 'Hold Compare'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setState(null)}
                  className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline shrink-0"
                >
                  Replace
                </button>
              </div>
            </div>

            <div className="checker-bg p-3 sm:p-6 min-h-[280px] sm:min-h-[460px] overflow-auto">
              <div
                className="relative mx-auto w-fit max-w-full"
                style={{
                  width: zoomPct === 100 ? undefined : `${Math.round(5.6 * zoomPct)}px`,
                  maxWidth: zoomPct <= 100 ? '100%' : 'none',
                }}
              >
                <canvas
                  ref={canvasRef}
                  onPointerDown={handleCanvasPointerDown}
                  onPointerMove={handleCanvasPointerMove}
                  onPointerUp={handleCanvasPointerUp}
                  onPointerLeave={handleCanvasPointerUp}
                  className={`block w-full max-w-full h-auto rounded shadow-sm touch-none ${
                    zoomPct === 100 ? 'max-h-[580px] w-auto' : ''
                  } ${brushActive ? 'cursor-crosshair' : 'cursor-grab'}`}
                />

                {/* Interactive Draggable & Resizable Crop Overlay */}
                {activeTab === 'crop' && (
                  <>
                    <div
                      className="absolute inset-0 pointer-events-none"
                      style={{
                        background: 'rgba(0,0,0,0.48)',
                        clipPath: `polygon(
                          0% 0%, 0% 100%, ${cropRect.x * 100}% 100%,
                          ${cropRect.x * 100}% ${cropRect.y * 100}%,
                          ${(cropRect.x + cropRect.w) * 100}% ${cropRect.y * 100}%,
                          ${(cropRect.x + cropRect.w) * 100}% ${(cropRect.y + cropRect.h) * 100}%,
                          ${cropRect.x * 100}% ${(cropRect.y + cropRect.h) * 100}%,
                          ${cropRect.x * 100}% 100%, 100% 100%, 100% 0%
                        )`,
                      }}
                    />
                    <div
                      onPointerDown={(e) => startCropDrag(e, 'move')}
                      onPointerMove={moveCropDrag}
                      onPointerUp={endCropDrag}
                      className="absolute border-2 border-white shadow-sm cursor-move touch-none"
                      style={{
                        left: `${cropRect.x * 100}%`,
                        top: `${cropRect.y * 100}%`,
                        width: `${cropRect.w * 100}%`,
                        height: `${cropRect.h * 100}%`,
                      }}
                    >
                      {/* Rule of thirds visual guides */}
                      <div className="absolute inset-0 grid grid-cols-3 grid-rows-3 pointer-events-none">
                        {Array.from({ length: 9 }).map((_, idx) => (
                          <div key={idx} className="border border-white/25" />
                        ))}
                      </div>

                      {(
                        [
                          { id: 'nw', cls: '-top-2 -left-2 cursor-nwse-resize' },
                          { id: 'ne', cls: '-top-2 -right-2 cursor-nesw-resize' },
                          { id: 'sw', cls: '-bottom-2 -left-2 cursor-nesw-resize' },
                          { id: 'se', cls: '-bottom-2 -right-2 cursor-nwse-resize' },
                        ] as Array<{ id: CropHandle; cls: string }>
                      ).map((corner) => (
                        <div
                          key={corner.id}
                          onPointerDown={(e) => startCropDrag(e, corner.id)}
                          onPointerMove={moveCropDrag}
                          onPointerUp={endCropDrag}
                          className={`absolute w-4 h-4 rounded-full bg-white border-2 border-blue-600 shadow ${corner.cls}`}
                        />
                      ))}
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
