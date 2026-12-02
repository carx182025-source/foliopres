import React, { useCallback, useEffect, useRef, useState } from 'react';
import JSZip from 'jszip';
import {
  ArrowDown,
  ArrowUp,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Eraser,
  FilePlus,
  FilePlus2,
  Highlighter,
  ImagePlus,
  Loader2,
  MousePointer,
  PenLine,
  PenTool,
  Redo2,
  RotateCw,
  Scissors,
  Shapes,
  Stamp,
  StickyNote,
  Trash2,
  Type,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { DropZone } from '../components/DropZone';
import { GuestBanner } from '../components/GuestBanner';
import { useAuth } from '../context/AuthContext';
import type { AppRoute } from '../types';
import { downloadBlob, stripExtension } from '../utils/format';
import {
  compileEditedPdf,
  type PageNumberConfig,
  type PdfAnnotation,
  type PdfFontFamily,
  type PdfPageItem,
  type PdfSourceDoc,
  type WatermarkConfig,
} from '../utils/pdfEditorExport';
import { getPdfPageCount, renderPdfPageToCanvas } from '../utils/pdfSetup';
import { createSamplePdfFile } from '../utils/sampleAssets';

type ActiveTool =
  | 'select'
  | 'text'
  | 'highlight'
  | 'whiteout'
  | 'draw'
  | 'shape'
  | 'note'
  | 'stamp';

interface HistorySnapshot {
  pages: PdfPageItem[];
  annotations: PdfAnnotation[];
}

const COLOR_SWATCHES = ['#111827', '#2563eb', '#dc2626', '#16a34a', '#d97706', '#7c3aed'];
const NOTE_COLORS = ['#fef08a', '#bbf7d0', '#bfdbfe', '#fbcfe8'];
const STAMP_PRESETS = [
  { label: 'APPROVED', color: '#16a34a' },
  { label: 'CONFIDENTIAL', color: '#dc2626' },
  { label: 'DRAFT', color: '#d97706' },
  { label: 'PAID', color: '#2563eb' },
  { label: 'REVIEWED', color: '#7c3aed' },
];

const SAVED_SIG_STORAGE_KEY = 'foliopress_saved_signatures_v1';

export function PdfEditorPage({ navigate }: { navigate: (route: AppRoute) => void }) {
  const { recordProcessing } = useAuth();
  const [sources, setSources] = useState<PdfSourceDoc[]>([]);
  const [pages, setPages] = useState<PdfPageItem[]>([]);
  const [activePageId, setActivePageId] = useState<string | null>(null);
  const [annotations, setAnnotations] = useState<PdfAnnotation[]>([]);
  const [selectedAnnId, setSelectedAnnId] = useState<string | null>(null);
  const [inlineEditId, setInlineEditId] = useState<string | null>(null);

  const [undoStack, setUndoStack] = useState<HistorySnapshot[]>([]);
  const [redoStack, setRedoStack] = useState<HistorySnapshot[]>([]);

  const [tool, setTool] = useState<ActiveTool>('select');
  const [activeColor, setActiveColor] = useState<string>('#2563eb');
  const [highlightColor, setHighlightColor] = useState<string>('#fde047');
  const [whiteoutMode, setWhiteoutMode] = useState<'whiteout' | 'redact'>('whiteout');
  const [shapeKind, setShapeKind] = useState<'rect' | 'circle' | 'line' | 'arrow'>('rect');
  const [shapeFilled, setShapeFilled] = useState<boolean>(false);
  const [strokeWidth, setStrokeWidth] = useState<number>(3);
  const [textSize, setTextSize] = useState<number>(15);
  const [textFont, setTextFont] = useState<PdfFontFamily>('helvetica');
  const [textBgFill, setTextBgFill] = useState<boolean>(false);
  const [stampPreset, setStampPreset] = useState(STAMP_PRESETS[0]);
  const [noteColor, setNoteColor] = useState<string>('#fef08a');

  const [inspectorTab, setInspectorTab] = useState<'tools' | 'doc'>('tools');
  const [zoomPct, setZoomPct] = useState<number>(100);

  const [pageNumbers, setPageNumbers] = useState<PageNumberConfig>({
    enabled: false,
    position: 'bottom-center',
    format: 'page-of-total',
  });

  const [watermark, setWatermark] = useState<WatermarkConfig>({
    enabled: false,
    text: 'CONFIDENTIAL',
    color: '#dc2626',
    opacity: 0.2,
    fontSize: 44,
  });

  const [thumbnails, setThumbnails] = useState<Record<string, string>>({});
  const [stageUrl, setStageUrl] = useState<string | null>(null);
  const [stageRatio, setStageRatio] = useState<number>(595 / 842);
  const [renderingStage, setRenderingStage] = useState<boolean>(false);
  const [exporting, setExporting] = useState<boolean>(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Split modal
  const [splitModalOpen, setSplitModalOpen] = useState<boolean>(false);
  const [splitRange, setSplitRange] = useState<string>('1-1');

  // Signature modal + saved reusable signatures
  const [sigModalOpen, setSigModalOpen] = useState<boolean>(false);
  const [sigTab, setSigTab] = useState<'draw' | 'type'>('draw');
  const [typedSig, setTypedSig] = useState<string>('Alex Morgan');
  const [sigColor, setSigColor] = useState<string>('#111827');
  const [savedSigs, setSavedSigs] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(SAVED_SIG_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });
  const [sigError, setSigError] = useState<string | null>(null);
  const sigCanvasRef = useRef<HTMLCanvasElement>(null);
  const isDrawingSigRef = useRef<boolean>(false);
  const hasSigInkRef = useRef<boolean>(false);

  // Stage interaction refs
  const stageContainerRef = useRef<HTMLDivElement>(null);
  const mergeInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const [drawingPoints, setDrawingPoints] = useState<Array<{ x: number; y: number }>>([]);
  const [draggingAnnId, setDraggingAnnId] = useState<string | null>(null);
  const [resizingAnnId, setResizingAnnId] = useState<string | null>(null);
  const dragDeltaRef = useRef<{ dx: number; dy: number }>({ dx: 0, dy: 0 });
  const stageSnapshotRef = useRef<HistorySnapshot | null>(null);
  const stageMutatedRef = useRef<boolean>(false);
  const resizeStartRef = useRef<{ startX: number; startY: number; startW: number; startH: number }>({
    startX: 0,
    startY: 0,
    startW: 0.2,
    startH: 0.1,
  });

  const activePage = pages.find((p) => p.id === activePageId) || pages[0] || null;
  const activePageIndex = activePage ? pages.findIndex((p) => p.id === activePage.id) : -1;

  const pushHistory = useCallback(
    (snapshot?: HistorySnapshot) => {
      const snap = snapshot || { pages, annotations };
      setUndoStack((u) => [...u.slice(-24), snap]);
      setRedoStack([]);
    },
    [pages, annotations]
  );

  const handleUndo = useCallback(() => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((u) => u.slice(0, -1));
    setRedoStack((r) => [...r, { pages, annotations }]);
    setPages(prev.pages);
    setAnnotations(prev.annotations);
    setSelectedAnnId(null);
  }, [undoStack, pages, annotations]);

  const handleRedo = useCallback(() => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    setUndoStack((u) => [...u, { pages, annotations }]);
    setPages(next.pages);
    setAnnotations(next.annotations);
    setSelectedAnnId(null);
  }, [redoStack, pages, annotations]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (pages.length === 0) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedAnnId && !inlineEditId) {
        e.preventDefault();
        pushHistory();
        setAnnotations((prev) => prev.filter((a) => a.id !== selectedAnnId));
        setSelectedAnnId(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pages.length, selectedAnnId, inlineEditId, handleUndo, handleRedo, pushHistory]);

  const renderBlankCanvas = (widthPt = 595, heightPt = 842, rotation: 0 | 90 | 180 | 270 = 0) => {
    const swap = rotation === 90 || rotation === 270;
    const c = document.createElement('canvas');
    c.width = swap ? heightPt : widthPt;
    c.height = swap ? widthPt : heightPt;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, c.width, c.height);
    }
    return { url: c.toDataURL('image/png'), ratio: c.width / c.height };
  };

  const renderPagePreview = useCallback(
    async (page: PdfPageItem, docList: PdfSourceDoc[], scale: number): Promise<{ url: string; ratio: number }> => {
      if (page.sourceDocId === '__blank__') {
        return renderBlankCanvas(
          Math.round((page.blankWidth || 595) * scale),
          Math.round((page.blankHeight || 842) * scale),
          page.rotation
        );
      }
      const src = docList.find((d) => d.id === page.sourceDocId);
      if (!src) throw new Error('Source PDF missing');
      const { canvas } = await renderPdfPageToCanvas(src.bytes, page.sourcePageIndex + 1, scale, false);
      if (page.rotation === 0) {
        return { url: canvas.toDataURL('image/png'), ratio: canvas.width / canvas.height };
      }
      const rotatedCanvas = document.createElement('canvas');
      const swap = page.rotation === 90 || page.rotation === 270;
      rotatedCanvas.width = swap ? canvas.height : canvas.width;
      rotatedCanvas.height = swap ? canvas.width : canvas.height;
      const ctx = rotatedCanvas.getContext('2d');
      if (ctx) {
        ctx.translate(rotatedCanvas.width / 2, rotatedCanvas.height / 2);
        ctx.rotate((page.rotation * Math.PI) / 180);
        ctx.drawImage(canvas, -canvas.width / 2, -canvas.height / 2);
      }
      return {
        url: rotatedCanvas.toDataURL('image/png'),
        ratio: rotatedCanvas.width / rotatedCanvas.height,
      };
    },
    []
  );

  const loadPdfFiles = async (files: File[], append = false) => {
    const valid = files.filter(
      (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')
    );
    if (valid.length === 0) {
      setNotice('Please select a valid PDF document.');
      return;
    }
    setNotice(null);
    if (append) pushHistory();

    const newSources: PdfSourceDoc[] = append ? [...sources] : [];
    const newPages: PdfPageItem[] = append ? [...pages] : [];

    for (const file of valid) {
      try {
        const buf = await file.arrayBuffer();
        const bytes = new Uint8Array(buf);
        const count = await getPdfPageCount(bytes);
        const srcId = `src_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        const srcDoc: PdfSourceDoc = { id: srcId, name: file.name, bytes };
        newSources.push(srcDoc);

        for (let i = 0; i < count; i++) {
          const pId = `pg_${srcId}_${i}`;
          newPages.push({
            id: pId,
            sourceDocId: srcId,
            sourcePageIndex: i,
            rotation: 0,
            selected: false,
          });
        }
      } catch {
        setNotice(`Could not open ${file.name}. Ensure it is not password-protected.`);
      }
    }

    setSources(newSources);
    setPages(newPages);
    if (!append) {
      setAnnotations([]);
      setThumbnails({});
      setUndoStack([]);
      setRedoStack([]);
      setActivePageId(newPages[0]?.id || null);
    } else if (!activePageId && newPages[0]) {
      setActivePageId(newPages[0].id);
    }

    for (const p of newPages) {
      if (!thumbnails[p.id] || !append) {
        renderPagePreview(p, newSources, 0.35)
          .then(({ url }) => setThumbnails((prev) => ({ ...prev, [p.id]: url })))
          .catch(() => {});
      }
    }
  };

  const handleLoadSample = async () => {
    try {
      const file = await createSamplePdfFile();
      await loadPdfFiles([file], false);
    } catch {
      setNotice('Could not load sample PDF.');
    }
  };

  useEffect(() => {
    if (!activePage || (sources.length === 0 && activePage.sourceDocId !== '__blank__')) {
      setStageUrl(null);
      return;
    }
    let cancelled = false;
    setRenderingStage(true);
    renderPagePreview(activePage, sources, 1.55)
      .then(({ url, ratio }) => {
        if (!cancelled) {
          setStageUrl(url);
          setStageRatio(ratio);
          setRenderingStage(false);
        }
      })
      .catch(() => {
        if (!cancelled) setRenderingStage(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activePage, activePage?.rotation, sources, renderPagePreview]);

  const addBlankPage = () => {
    pushHistory();
    const newId = `pg_blank_${Date.now()}`;
    const blankPage: PdfPageItem = {
      id: newId,
      sourceDocId: '__blank__',
      sourcePageIndex: 0,
      rotation: 0,
      selected: false,
      blankWidth: 595.28,
      blankHeight: 841.89,
    };
    const insertIdx = activePageIndex >= 0 ? activePageIndex + 1 : pages.length;
    const nextPages = [...pages];
    nextPages.splice(insertIdx, 0, blankPage);
    setPages(nextPages);
    setActivePageId(newId);
    const thumb = renderBlankCanvas(208, 294);
    setThumbnails((prev) => ({ ...prev, [newId]: thumb.url }));
  };

  const duplicatePage = (idx: number) => {
    const src = pages[idx];
    if (!src) return;
    pushHistory();
    const copyId = `pg_dup_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const copyPage: PdfPageItem = { ...src, id: copyId, selected: false };
    const copyAnns = annotations
      .filter((a) => a.pageId === src.id)
      .map((a) => ({
        ...a,
        id: `ann_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        pageId: copyId,
      }));
    const nextPages = [...pages];
    nextPages.splice(idx + 1, 0, copyPage);
    setPages(nextPages);
    setAnnotations((prev) => [...prev, ...copyAnns]);
    if (thumbnails[src.id]) {
      setThumbnails((prev) => ({ ...prev, [copyId]: thumbnails[src.id] }));
    }
    setActivePageId(copyId);
  };

  const rotatePage = (pageId: string) => {
    pushHistory();
    setPages((prev) =>
      prev.map((p) => {
        if (p.id !== pageId) return p;
        const nextRot = ((p.rotation + 90) % 360) as 0 | 90 | 180 | 270;
        const updated = { ...p, rotation: nextRot };
        renderPagePreview(updated, sources, 0.35)
          .then(({ url }) => setThumbnails((t) => ({ ...t, [p.id]: url })))
          .catch(() => {});
        return updated;
      })
    );
  };

  const movePage = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= pages.length) return;
    pushHistory();
    const copy = [...pages];
    const [item] = copy.splice(index, 1);
    copy.splice(target, 0, item);
    setPages(copy);
  };

  const deletePage = (pageId: string) => {
    if (pages.length <= 1) {
      setNotice('A PDF must contain at least 1 page.');
      return;
    }
    pushHistory();
    const next = pages.filter((p) => p.id !== pageId);
    setPages(next);
    setAnnotations((prev) => prev.filter((a) => a.pageId !== pageId));
    if (activePageId === pageId) {
      setActivePageId(next[0]?.id || null);
    }
  };

  const getNormalizedCoords = (clientX: number, clientY: number) => {
    if (!stageContainerRef.current) return { x: 0.5, y: 0.5 };
    const rect = stageContainerRef.current.getBoundingClientRect();
    return {
      x: Math.max(0.02, Math.min(0.98, (clientX - rect.left) / rect.width)),
      y: Math.max(0.02, Math.min(0.98, (clientY - rect.top) / rect.height)),
    };
  };

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!activePage) return;
    if (e.target !== e.currentTarget && tool === 'select') return;
    setInlineEditId(null);
    const { x, y } = getNormalizedCoords(e.clientX, e.clientY);

    if (tool === 'draw') {
      setDrawingPoints([{ x, y }]);
      return;
    }

    if (tool === 'text') {
      pushHistory();
      const id = `ann_${Date.now()}`;
      setAnnotations((prev) => [
        ...prev,
        {
          id,
          pageId: activePage.id,
          type: 'text',
          x: Math.min(0.75, x),
          y,
          text: 'Double-click to edit',
          fontSize: textSize,
          color: activeColor,
          bold: false,
          italic: false,
          fontFamily: textFont,
          bgColor: textBgFill ? '#ffffff' : undefined,
        },
      ]);
      setSelectedAnnId(id);
      setInlineEditId(id);
      setTool('select');
      return;
    }

    if (tool === 'highlight') {
      pushHistory();
      const id = `ann_${Date.now()}`;
      setAnnotations((prev) => [
        ...prev,
        {
          id,
          pageId: activePage.id,
          type: 'highlight',
          x: Math.min(0.7, x),
          y: Math.min(0.92, y),
          w: 0.25,
          h: 0.035,
          color: highlightColor,
        },
      ]);
      setSelectedAnnId(id);
      setTool('select');
      return;
    }

    if (tool === 'whiteout') {
      pushHistory();
      const id = `ann_${Date.now()}`;
      const isRedact = whiteoutMode === 'redact';
      setAnnotations((prev) => [
        ...prev,
        {
          id,
          pageId: activePage.id,
          type: 'shape',
          kind: 'rect',
          x: Math.min(0.72, x),
          y: Math.min(0.9, y),
          w: 0.22,
          h: 0.045,
          color: isRedact ? '#09090b' : '#ffffff',
          fillColor: isRedact ? '#09090b' : '#ffffff',
          filled: true,
          strokeWidth: 0,
          opacity: 1,
        },
      ]);
      setSelectedAnnId(id);
      setTool('select');
      return;
    }

    if (tool === 'shape') {
      pushHistory();
      const id = `ann_${Date.now()}`;
      setAnnotations((prev) => [
        ...prev,
        {
          id,
          pageId: activePage.id,
          type: 'shape',
          kind: shapeKind,
          x: Math.min(0.75, x),
          y: Math.min(0.85, y),
          w: 0.2,
          h: shapeKind === 'line' || shapeKind === 'arrow' ? 0.08 : 0.14,
          color: activeColor,
          fillColor: activeColor,
          filled: shapeFilled && (shapeKind === 'rect' || shapeKind === 'circle'),
          strokeWidth,
          opacity: 1,
        },
      ]);
      setSelectedAnnId(id);
      setTool('select');
      return;
    }

    if (tool === 'note') {
      pushHistory();
      const id = `ann_${Date.now()}`;
      setAnnotations((prev) => [
        ...prev,
        {
          id,
          pageId: activePage.id,
          type: 'note',
          x: Math.min(0.72, x),
          y: Math.min(0.85, y),
          text: 'Review note',
          color: noteColor,
        },
      ]);
      setSelectedAnnId(id);
      setInlineEditId(id);
      setTool('select');
      return;
    }

    if (tool === 'stamp') {
      pushHistory();
      const id = `ann_${Date.now()}`;
      setAnnotations((prev) => [
        ...prev,
        {
          id,
          pageId: activePage.id,
          type: 'stamp',
          x: Math.min(0.7, x),
          y: Math.min(0.88, y),
          w: 0.24,
          h: 0.065,
          label: stampPreset.label,
          color: stampPreset.color,
        },
      ]);
      setSelectedAnnId(id);
      setTool('select');
      return;
    }

    setSelectedAnnId(null);
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (tool === 'draw' && drawingPoints.length > 0) {
      const pt = getNormalizedCoords(e.clientX, e.clientY);
      setDrawingPoints((prev) => [...prev, pt]);
      return;
    }
    if (resizingAnnId) {
      stageMutatedRef.current = true;
      const pt = getNormalizedCoords(e.clientX, e.clientY);
      const dw = pt.x - resizeStartRef.current.startX;
      const dh = pt.y - resizeStartRef.current.startY;
      setAnnotations((prev) =>
        prev.map((a) => {
          if (a.id !== resizingAnnId || !('w' in a)) return a;
          return {
            ...a,
            w: Math.max(0.05, Math.min(0.92, resizeStartRef.current.startW + dw)),
            h: Math.max(0.025, Math.min(0.9, resizeStartRef.current.startH + dh)),
          };
        })
      );
      return;
    }
    if (draggingAnnId) {
      stageMutatedRef.current = true;
      const pt = getNormalizedCoords(e.clientX, e.clientY);
      const nx = Math.max(0.01, Math.min(0.95, pt.x - dragDeltaRef.current.dx));
      const ny = Math.max(0.01, Math.min(0.95, pt.y - dragDeltaRef.current.dy));
      setAnnotations((prev) =>
        prev.map((a) => {
          if (a.id !== draggingAnnId || a.type === 'freehand') return a;
          return { ...a, x: nx, y: ny };
        })
      );
    }
  };

  const handleStagePointerUp = () => {
    if (tool === 'draw' && drawingPoints.length > 1 && activePage) {
      pushHistory();
      const id = `ann_${Date.now()}`;
      setAnnotations((prev) => [
        ...prev,
        {
          id,
          pageId: activePage.id,
          type: 'freehand',
          points: drawingPoints,
          color: activeColor,
          strokeWidth,
        },
      ]);
    } else if ((draggingAnnId || resizingAnnId) && stageMutatedRef.current && stageSnapshotRef.current) {
      pushHistory(stageSnapshotRef.current);
    }
    stageSnapshotRef.current = null;
    stageMutatedRef.current = false;
    setDrawingPoints([]);
    setDraggingAnnId(null);
    setResizingAnnId(null);
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !activePage) return;
    const reader = new FileReader();
    reader.onload = () => {
      const rawUrl = reader.result as string;
      const img = new Image();
      img.onerror = () => setNotice('Could not decode the selected image file.');
      img.onload = () => {
        // Normalize any image (including WebP/AVIF) to PNG/JPEG so pdf-lib always embeds cleanly
        let safeUrl = rawUrl;
        if (!rawUrl.startsWith('data:image/png') && !rawUrl.startsWith('data:image/jpeg')) {
          const c = document.createElement('canvas');
          c.width = img.naturalWidth || img.width;
          c.height = img.naturalHeight || img.height;
          const ctx = c.getContext('2d');
          ctx?.drawImage(img, 0, 0);
          safeUrl = c.toDataURL('image/png');
        }
        pushHistory();
        const aspect = img.width / Math.max(1, img.height);
        const w = 0.28;
        const h = Math.min(0.45, (w / Math.max(0.2, aspect)) * stageRatio);
        const id = `ann_${Date.now()}`;
        setAnnotations((prev) => [
          ...prev,
          { id, pageId: activePage.id, type: 'image', x: 0.35, y: 0.35, w, h, dataUrl: safeUrl },
        ]);
        setSelectedAnnId(id);
        setTool('select');
      };
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  };

  // Signature pad drawing
  const startSigDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const y = ((e.clientY - rect.top) / rect.height) * canvas.height;
    ctx.strokeStyle = sigColor;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    isDrawingSigRef.current = true;
    hasSigInkRef.current = true;
    setSigError(null);
  };

  const moveSigDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingSigRef.current) return;
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const y = ((e.clientY - rect.top) / rect.height) * canvas.height;
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const clearSigCanvas = () => {
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx?.clearRect(0, 0, canvas.width, canvas.height);
    hasSigInkRef.current = false;
    setSigError(null);
  };

  const placeSignatureUrl = (dataUrl: string) => {
    if (!activePage) return;
    pushHistory();
    const id = `ann_${Date.now()}`;
    setAnnotations((prev) => [
      ...prev,
      {
        id,
        pageId: activePage.id,
        type: 'signature',
        x: 0.14,
        y: 0.56,
        w: 0.28,
        h: 0.09,
        dataUrl,
      },
    ]);
    setSelectedAnnId(id);
    setSigModalOpen(false);
    setSigError(null);
    setTool('select');
  };

  const insertSignature = () => {
    if (!activePage) return;
    let dataUrl = '';
    if (sigTab === 'draw') {
      if (!hasSigInkRef.current) {
        setSigError('Please draw your signature above before placing it.');
        return;
      }
      const canvas = sigCanvasRef.current;
      if (!canvas) return;
      dataUrl = canvas.toDataURL('image/png');
    } else {
      if (!typedSig.trim()) {
        setSigError('Please enter your name for the signature.');
        return;
      }
      const c = document.createElement('canvas');
      c.width = 480;
      c.height = 140;
      const ctx = c.getContext('2d');
      if (!ctx) return;
      ctx.font = 'italic 56px Georgia, "Times New Roman", serif';
      ctx.fillStyle = sigColor;
      ctx.textBaseline = 'middle';
      ctx.fillText(typedSig.trim(), 24, 72);
      dataUrl = c.toDataURL('image/png');
    }

    const updated = [dataUrl, ...savedSigs.filter((s) => s !== dataUrl)].slice(0, 4);
    setSavedSigs(updated);
    try {
      localStorage.setItem(SAVED_SIG_STORAGE_KEY, JSON.stringify(updated));
    } catch {
      // ignore storage quota
    }
    hasSigInkRef.current = false;
    placeSignatureUrl(dataUrl);
  };

  const duplicateAnnotation = (ann: PdfAnnotation) => {
    if (!activePage) return;
    pushHistory();
    const id = `ann_${Date.now()}`;
    if (ann.type === 'freehand') {
      setAnnotations((prev) => [
        ...prev,
        {
          ...ann,
          id,
          points: ann.points.map((p) => ({ x: Math.min(0.95, p.x + 0.03), y: Math.min(0.95, p.y + 0.03) })),
        },
      ]);
    } else {
      setAnnotations((prev) => [
        ...prev,
        {
          ...ann,
          id,
          x: Math.min(0.9, ann.x + 0.04),
          y: Math.min(0.9, ann.y + 0.04),
        },
      ]);
    }
    setSelectedAnnId(id);
  };

  const handleDownloadPdf = async (subset?: PdfPageItem[], customName?: string, actionLabel?: string) => {
    const targetPages = subset || pages;
    if (targetPages.length === 0) return;
    setExporting(true);
    setNotice(null);
    try {
      const outBytes = await compileEditedPdf(sources, targetPages, annotations, pageNumbers, watermark);
      const baseName = stripExtension(sources[0]?.name || 'document');
      const outName = customName || `${baseName}-edited.pdf`;
      const blob = new Blob([new Uint8Array(outBytes)], { type: 'application/pdf' });
      downloadBlob(blob, outName);

      const origBytes = sources.reduce((acc, s) => acc + s.bytes.byteLength, 0);
      await recordProcessing({
        tool: 'pdf-editor',
        actionSummary: actionLabel || `Edited PDF (${targetPages.length} pages, ${annotations.length} edits)`,
        fileName: outName,
        fileCount: 1,
        originalBytes: origBytes || blob.size,
        outputBytes: blob.size,
        outputFormat: 'PDF',
      });
    } catch {
      setNotice('Could not export this PDF. Check if any embedded file is corrupted or unsupported.');
    } finally {
      setExporting(false);
    }
  };

  const handleExtractSelected = async () => {
    const selected = pages.filter((p) => p.selected);
    if (selected.length === 0) {
      setNotice('Check one or more page boxes in the Pages list first to extract them.');
      return;
    }
    const baseName = stripExtension(sources[0]?.name || 'document');
    await handleDownloadPdf(
      selected,
      `${baseName}-extracted-${selected.length}p.pdf`,
      `Extracted ${selected.length} page(s) from PDF`
    );
  };

  const handleSplitAllZip = async () => {
    if (pages.length === 0) return;
    setExporting(true);
    setNotice(null);
    try {
      const zip = new JSZip();
      const baseName = stripExtension(sources[0]?.name || 'document');
      let totalOut = 0;
      for (let i = 0; i < pages.length; i++) {
        const single = await compileEditedPdf(
          sources,
          [pages[i]],
          annotations,
          { ...pageNumbers, enabled: false },
          watermark
        );
        totalOut += single.byteLength;
        zip.file(`${baseName}-page-${i + 1}.pdf`, single);
      }
      const zipBlob = await zip.generateAsync({ type: 'blob' });
      downloadBlob(zipBlob, `${baseName}-split-pages.zip`);
      setSplitModalOpen(false);
      const origBytes = sources.reduce((acc, s) => acc + s.bytes.byteLength, 0);
      await recordProcessing({
        tool: 'pdf-editor',
        actionSummary: `Split PDF into ${pages.length} single-page files (ZIP)`,
        fileName: `${baseName}-split-pages.zip`,
        fileCount: pages.length,
        originalBytes: origBytes || totalOut,
        outputBytes: totalOut,
        outputFormat: 'PDF / ZIP',
      });
    } catch {
      setNotice('Failed to split pages into ZIP archive.');
    } finally {
      setExporting(false);
    }
  };

  const handleSplitRange = async () => {
    const match = splitRange.trim().match(/^(\d+)\s*-\s*(\d+)$/);
    if (!match) {
      setNotice('Enter a valid range like 1-2.');
      return;
    }
    const start = Math.max(1, Number(match[1]));
    const end = Math.min(pages.length, Number(match[2]));
    if (start > end) {
      setNotice('Start page cannot exceed end page.');
      return;
    }
    const subset = pages.slice(start - 1, end);
    const baseName = stripExtension(sources[0]?.name || 'document');
    setSplitModalOpen(false);
    await handleDownloadPdf(
      subset,
      `${baseName}-pages-${start}-to-${end}.pdf`,
      `Split pages ${start}–${end} into standalone PDF`
    );
  };

  const activePageAnnots = activePage ? annotations.filter((a) => a.pageId === activePage.id) : [];
  const selectedAnn = annotations.find((a) => a.id === selectedAnnId) || null;
  const allSelected = pages.length > 0 && pages.every((p) => p.selected);

  const fontCssMap: Record<PdfFontFamily, string> = {
    helvetica: 'var(--font-sans)',
    times: 'Georgia, "Times New Roman", serif',
    courier: 'var(--font-mono)',
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-5">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
            PDF Editor
          </h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Type, whiteout, highlight, sign, stamp, watermark, merge, split, or reorder pages in your browser.
          </p>
        </div>

        {pages.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleUndo}
              disabled={undoStack.length === 0}
              title="Undo (Ctrl+Z)"
              className="h-9 px-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-xs font-medium inline-flex items-center gap-1 disabled:opacity-40"
            >
              <Undo2 className="w-3.5 h-3.5" />
              <span>Undo</span>
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={redoStack.length === 0}
              title="Redo (Ctrl+Y)"
              className="h-9 px-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-xs font-medium inline-flex items-center gap-1 disabled:opacity-40"
            >
              <Redo2 className="w-3.5 h-3.5" />
              <span>Redo</span>
            </button>

            <input
              ref={mergeInputRef}
              type="file"
              accept="application/pdf,.pdf"
              multiple
              onChange={(e) => {
                const list = Array.from(e.target.files || []);
                if (list.length > 0) void loadPdfFiles(list, true);
                e.target.value = '';
              }}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => mergeInputRef.current?.click()}
              className="h-9 px-3 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-zinc-50 dark:hover:bg-zinc-800"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              <span>Merge PDF</span>
            </button>
            <button
              type="button"
              onClick={addBlankPage}
              className="h-9 px-3 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-zinc-50 dark:hover:bg-zinc-800"
            >
              <FilePlus className="w-3.5 h-3.5" />
              <span>Blank Page</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSplitRange(`1-${Math.max(1, pages.length)}`);
                setSplitModalOpen(true);
              }}
              className="h-9 px-3 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-zinc-50 dark:hover:bg-zinc-800"
            >
              <Scissors className="w-3.5 h-3.5" />
              <span>Split</span>
            </button>
            <button
              type="button"
              onClick={handleExtractSelected}
              className="h-9 px-3 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-zinc-50 dark:hover:bg-zinc-800"
            >
              <CheckSquare className="w-3.5 h-3.5" />
              <span>Extract ({pages.filter((p) => p.selected).length})</span>
            </button>
            <button
              type="button"
              onClick={() => void handleDownloadPdf()}
              disabled={exporting}
              className="h-9 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              {exporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
              <span>Download PDF</span>
            </button>
          </div>
        )}
      </div>

      <GuestBanner navigate={navigate} />

      {notice && (
        <div className="rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-4 py-2.5 text-sm text-amber-800 dark:text-amber-300 flex items-center justify-between gap-3">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="text-xs underline">
            Dismiss
          </button>
        </div>
      )}

      {pages.length === 0 ? (
        <DropZone
          accept="application/pdf,.pdf"
          multiple={true}
          title="Drop PDF files here to edit, merge, or annotate"
          subtitle="Upload one or multiple PDFs — pages stay crisp and private inside your browser"
          onFiles={(files) => void loadPdfFiles(files, false)}
          secondaryAction={
            <button
              type="button"
              onClick={handleLoadSample}
              className="h-10 px-4 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800"
            >
              Load Sample PDF
            </button>
          }
        />
      ) : (
        <div className="space-y-4">
          {/* Primary Toolbar */}
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-2 flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'select', label: 'Select', icon: MousePointer },
                { id: 'text', label: 'Add Text', icon: Type },
                { id: 'highlight', label: 'Highlight', icon: Highlighter },
                { id: 'whiteout', label: 'Whiteout', icon: Eraser },
                { id: 'draw', label: 'Draw', icon: PenLine },
                { id: 'shape', label: 'Shape', icon: Shapes },
                { id: 'note', label: 'Note', icon: StickyNote },
                { id: 'stamp', label: 'Stamp', icon: Stamp },
              ] as Array<{ id: ActiveTool; label: string; icon: React.ComponentType<{ className?: string }> }>
            ).map((btn) => {
              const Icon = btn.icon;
              const active = tool === btn.id;
              return (
                <button
                  key={btn.id}
                  type="button"
                  onClick={() => {
                    setTool(btn.id);
                    setInspectorTab('tools');
                  }}
                  className={`min-h-[38px] px-3 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-blue-600 text-white'
                      : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{btn.label}</span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => {
                hasSigInkRef.current = false;
                setSigError(null);
                setSigModalOpen(true);
              }}
              className="min-h-[38px] px-3 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 whitespace-nowrap"
            >
              <PenTool className="w-3.5 h-3.5" />
              <span>Signature</span>
            </button>

            <input
              ref={imageInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleImageUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => imageInputRef.current?.click()}
              className="min-h-[38px] px-3 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 whitespace-nowrap"
            >
              <ImagePlus className="w-3.5 h-3.5" />
              <span>Image</span>
            </button>

            <div className="w-full sm:w-auto sm:ml-auto px-2 py-1 text-xs text-zinc-500 dark:text-zinc-400">
              {tool === 'select'
                ? 'Drag items to move · Double-click text to edit'
                : tool === 'draw'
                  ? 'Drag on the page to draw freehand'
                  : `Click anywhere on the page to place ${tool}`}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left Page Thumbnails Rail */}
            <aside className="lg:col-span-3 min-w-0 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3 space-y-3 lg:max-h-[760px] lg:overflow-y-auto">
              <div className="flex items-center justify-between gap-2 px-1">
                <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                  Pages ({pages.length})
                </span>
                <div className="flex items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() =>
                      setPages((prev) => prev.map((p) => ({ ...p, selected: !allSelected })))
                    }
                    className="text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    {allSelected ? 'Clear' : 'Select All'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSources([]);
                      setPages([]);
                      setAnnotations([]);
                      setUndoStack([]);
                      setRedoStack([]);
                    }}
                    className="text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200"
                  >
                    Close
                  </button>
                </div>
              </div>

              <div className="flex lg:block gap-2.5 overflow-x-auto pb-2 lg:pb-0 lg:space-y-2.5 lg:overflow-x-visible">
                {pages.map((p, idx) => {
                  const isActive = activePage?.id === p.id;
                  return (
                    <div
                      key={p.id}
                      className={`w-48 shrink-0 lg:w-auto rounded-lg border p-2 transition-colors ${
                        isActive
                          ? 'border-blue-600 bg-blue-50/40 dark:bg-blue-950/30'
                          : 'border-zinc-200 dark:border-zinc-800'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 mb-2">
                        <label className="flex items-center gap-1.5 text-xs font-mono tabular-nums cursor-pointer">
                          <input
                            type="checkbox"
                            checked={p.selected}
                            onChange={(e) =>
                              setPages((prev) =>
                                prev.map((x) => (x.id === p.id ? { ...x, selected: e.target.checked } : x))
                              )
                            }
                            className="accent-blue-600"
                          />
                          <span>Page {idx + 1}</span>
                        </label>
                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => movePage(idx, -1)}
                            disabled={idx === 0}
                            title="Move up"
                            className="p-1 rounded hover:bg-zinc-200/70 dark:hover:bg-zinc-800 disabled:opacity-30"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => movePage(idx, 1)}
                            disabled={idx === pages.length - 1}
                            title="Move down"
                            className="p-1 rounded hover:bg-zinc-200/70 dark:hover:bg-zinc-800 disabled:opacity-30"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => rotatePage(p.id)}
                            title="Rotate 90°"
                            className="p-1 rounded hover:bg-zinc-200/70 dark:hover:bg-zinc-800"
                          >
                            <RotateCw className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => duplicatePage(idx)}
                            title="Duplicate page"
                            className="p-1 rounded hover:bg-zinc-200/70 dark:hover:bg-zinc-800"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => deletePage(p.id)}
                            title="Delete page"
                            className="p-1 rounded text-zinc-400 hover:text-red-500"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => setActivePageId(p.id)}
                        className="w-full rounded overflow-hidden border border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-950 flex items-center justify-center min-h-[96px]"
                      >
                        {thumbnails[p.id] ? (
                          <img
                            src={thumbnails[p.id]}
                            alt={`Page ${idx + 1}`}
                            className="max-h-36 w-auto object-contain"
                          />
                        ) : (
                          <Loader2 className="w-4 h-4 animate-spin text-zinc-400" />
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            </aside>

            {/* Center Interactive Page Canvas */}
            <div className="lg:col-span-6 min-w-0 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden">
              {/* Stage Navigation & Zoom Bar */}
              <div className="px-3 sm:px-4 py-2 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={activePageIndex <= 0}
                    onClick={() => activePageIndex > 0 && setActivePageId(pages[activePageIndex - 1].id)}
                    className="p-1.5 rounded border border-zinc-200 dark:border-zinc-800 disabled:opacity-35 hover:bg-zinc-50 dark:hover:bg-zinc-800"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <span className="font-mono tabular-nums px-1.5 text-zinc-700 dark:text-zinc-300">
                    Page {activePageIndex + 1} / {pages.length}
                  </span>
                  <button
                    type="button"
                    disabled={activePageIndex < 0 || activePageIndex >= pages.length - 1}
                    onClick={() =>
                      activePageIndex < pages.length - 1 && setActivePageId(pages[activePageIndex + 1].id)
                    }
                    className="p-1.5 rounded border border-zinc-200 dark:border-zinc-800 disabled:opacity-35 hover:bg-zinc-50 dark:hover:bg-zinc-800"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <div className="inline-flex items-center rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 p-0.5">
                    <button
                      type="button"
                      onClick={() => setZoomPct((z) => Math.max(75, z - 25))}
                      title="Zoom Out"
                      className="p-1 rounded hover:bg-white dark:hover:bg-zinc-800"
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
                      onClick={() => setZoomPct((z) => Math.min(175, z + 25))}
                      title="Zoom In"
                      className="p-1 rounded hover:bg-white dark:hover:bg-zinc-800"
                    >
                      <ZoomIn className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Contextual Selected Item Strip */}
              {selectedAnn && (
                <div className="px-3 sm:px-4 py-2 border-b border-zinc-200 dark:border-zinc-800 bg-blue-50/50 dark:bg-blue-950/20 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-medium capitalize text-blue-700 dark:text-blue-300">
                    Selected {selectedAnn.type}
                  </span>
                  <div className="flex items-center gap-2">
                    {(selectedAnn.type === 'text' || selectedAnn.type === 'note') && (
                      <button
                        type="button"
                        onClick={() => setInlineEditId(selectedAnn.id)}
                        className="px-2.5 py-1 rounded bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 font-medium"
                      >
                        Edit Text
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => duplicateAnnotation(selectedAnn)}
                      className="px-2.5 py-1 rounded bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 inline-flex items-center gap-1"
                    >
                      <Copy className="w-3 h-3" />
                      <span>Duplicate</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        pushHistory();
                        setAnnotations((prev) => prev.filter((a) => a.id !== selectedAnn.id));
                        setSelectedAnnId(null);
                      }}
                      className="px-2.5 py-1 rounded bg-red-600 text-white inline-flex items-center gap-1"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Canvas Area */}
              <div className="bg-zinc-100 dark:bg-zinc-950 p-3 sm:p-6 min-h-[360px] sm:min-h-[560px] overflow-auto">
                {stageUrl ? (
                  <div
                    ref={stageContainerRef}
                    onPointerDown={handleStagePointerDown}
                    onPointerMove={handleStagePointerMove}
                    onPointerUp={handleStagePointerUp}
                    onPointerLeave={() => {
                      if (!draggingAnnId && !resizingAnnId) handleStagePointerUp();
                    }}
                    className={`relative mx-auto overflow-hidden bg-white shadow-md select-none touch-none ${
                      tool === 'select' ? 'cursor-default' : 'cursor-crosshair'
                    }`}
                    style={{
                      width: `${Math.round(540 * (zoomPct / 100))}px`,
                      maxWidth: zoomPct <= 100 ? '100%' : 'none',
                      aspectRatio: String(stageRatio),
                    }}
                  >
                    <img
                      src={stageUrl}
                      alt="Active PDF page"
                      draggable={false}
                      className="w-full h-full object-contain pointer-events-none"
                    />

                    {/* Watermark Live Preview */}
                    {watermark.enabled && watermark.text.trim() && (
                      <div
                        className="absolute inset-0 flex items-center justify-center pointer-events-none select-none overflow-hidden"
                      >
                        <span
                          style={{
                            color: watermark.color,
                            opacity: watermark.opacity,
                            fontSize: `${Math.round(watermark.fontSize * 0.85 * (zoomPct / 100))}px`,
                            transform: 'rotate(-35deg)',
                          }}
                          className="font-bold tracking-wider whitespace-nowrap"
                        >
                          {watermark.text}
                        </span>
                      </div>
                    )}

                    {/* SVG layer for freehand & vector shapes */}
                    <svg
                      viewBox="0 0 100 100"
                      preserveAspectRatio="none"
                      className="absolute inset-0 w-full h-full pointer-events-none"
                    >
                      {activePageAnnots.map((ann) => {
                        if (ann.type === 'freehand' && ann.points.length > 1) {
                          const d = ann.points
                            .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x * 100} ${pt.y * 100}`)
                            .join(' ');
                          return (
                            <path
                              key={ann.id}
                              d={d}
                              fill="none"
                              stroke={ann.color}
                              strokeWidth={ann.strokeWidth * 0.35}
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          );
                        }
                        if (ann.type === 'shape') {
                          const sw = ann.strokeWidth * 0.35;
                          const opacity = ann.opacity ?? 1;
                          if (ann.kind === 'rect') {
                            return (
                              <rect
                                key={ann.id}
                                x={ann.x * 100}
                                y={ann.y * 100}
                                width={ann.w * 100}
                                height={ann.h * 100}
                                fill={ann.filled ? ann.fillColor || ann.color : 'none'}
                                fillOpacity={opacity}
                                stroke={ann.filled ? 'none' : ann.color}
                                strokeWidth={sw}
                              />
                            );
                          }
                          if (ann.kind === 'circle') {
                            return (
                              <ellipse
                                key={ann.id}
                                cx={(ann.x + ann.w / 2) * 100}
                                cy={(ann.y + ann.h / 2) * 100}
                                rx={(ann.w / 2) * 100}
                                ry={(ann.h / 2) * 100}
                                fill={ann.filled ? ann.fillColor || ann.color : 'none'}
                                fillOpacity={opacity}
                                stroke={ann.filled ? 'none' : ann.color}
                                strokeWidth={sw}
                              />
                            );
                          }
                          const x1 = ann.x * 100;
                          const y1 = ann.y * 100;
                          const x2 = (ann.x + ann.w) * 100;
                          const y2 = (ann.y + ann.h) * 100;
                          const angle = Math.atan2(y2 - y1, x2 - x1);
                          const headLen = Math.max(2.2, ann.strokeWidth * 0.9);
                          return (
                            <g key={ann.id} stroke={ann.color} strokeWidth={sw} strokeLinecap="round">
                              <line x1={x1} y1={y1} x2={x2} y2={y2} />
                              {ann.kind === 'arrow' && (
                                <>
                                  <line
                                    x1={x2}
                                    y1={y2}
                                    x2={x2 - headLen * Math.cos(angle - Math.PI / 6)}
                                    y2={y2 - headLen * Math.sin(angle - Math.PI / 6)}
                                  />
                                  <line
                                    x1={x2}
                                    y1={y2}
                                    x2={x2 - headLen * Math.cos(angle + Math.PI / 6)}
                                    y2={y2 - headLen * Math.sin(angle + Math.PI / 6)}
                                  />
                                </>
                              )}
                            </g>
                          );
                        }
                        return null;
                      })}
                      {drawingPoints.length > 1 && (
                        <path
                          d={drawingPoints
                            .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x * 100} ${pt.y * 100}`)
                            .join(' ')}
                          fill="none"
                          stroke={activeColor}
                          strokeWidth={strokeWidth * 0.35}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      )}
                    </svg>

                    {/* Draggable & Resizable DOM Overlays */}
                    {activePageAnnots.map((ann) => {
                      const isSelected = selectedAnnId === ann.id;
                      if (ann.type === 'freehand') return null;

                      const startDrag = (e: React.PointerEvent) => {
                        e.stopPropagation();
                        setSelectedAnnId(ann.id);
                        stageSnapshotRef.current = { pages, annotations };
                        stageMutatedRef.current = false;
                        const pt = getNormalizedCoords(e.clientX, e.clientY);
                        setDraggingAnnId(ann.id);
                        dragDeltaRef.current = { dx: pt.x - ann.x, dy: pt.y - ann.y };
                      };

                      const startResize = (e: React.PointerEvent) => {
                        if (!('w' in ann)) return;
                        e.stopPropagation();
                        stageSnapshotRef.current = { pages, annotations };
                        stageMutatedRef.current = false;
                        const pt = getNormalizedCoords(e.clientX, e.clientY);
                        setResizingAnnId(ann.id);
                        resizeStartRef.current = {
                          startX: pt.x,
                          startY: pt.y,
                          startW: ann.w,
                          startH: ann.h,
                        };
                      };

                      const resizeHandle = isSelected && 'w' in ann && (
                        <div
                          onPointerDown={startResize}
                          title="Drag to resize"
                          className="absolute -bottom-1.5 -right-1.5 w-3.5 h-3.5 rounded-full bg-blue-600 border-2 border-white shadow cursor-nwse-resize"
                        />
                      );

                      if (ann.type === 'highlight') {
                        return (
                          <div
                            key={ann.id}
                            onPointerDown={startDrag}
                            style={{
                              left: `${ann.x * 100}%`,
                              top: `${ann.y * 100}%`,
                              width: `${ann.w * 100}%`,
                              height: `${ann.h * 100}%`,
                              backgroundColor: ann.color,
                              opacity: 0.38,
                            }}
                            className={`absolute cursor-move ${isSelected ? 'ring-2 ring-blue-600' : ''}`}
                          >
                            {resizeHandle}
                          </div>
                        );
                      }

                      if (ann.type === 'shape') {
                        return (
                          <div
                            key={ann.id}
                            onPointerDown={startDrag}
                            style={{
                              left: `${ann.x * 100}%`,
                              top: `${ann.y * 100}%`,
                              width: `${ann.w * 100}%`,
                              height: `${ann.h * 100}%`,
                            }}
                            className={`absolute cursor-move ${
                              isSelected ? 'ring-1 ring-blue-600 ring-dashed' : ''
                            }`}
                          >
                            {resizeHandle}
                          </div>
                        );
                      }

                      if (ann.type === 'image' || ann.type === 'signature') {
                        return (
                          <div
                            key={ann.id}
                            onPointerDown={startDrag}
                            style={{
                              left: `${ann.x * 100}%`,
                              top: `${ann.y * 100}%`,
                              width: `${ann.w * 100}%`,
                              height: `${ann.h * 100}%`,
                            }}
                            className={`absolute cursor-move ${isSelected ? 'ring-2 ring-blue-600' : ''}`}
                          >
                            <img
                              src={ann.dataUrl}
                              alt={ann.type}
                              draggable={false}
                              className="w-full h-full object-contain pointer-events-none"
                            />
                            {resizeHandle}
                          </div>
                        );
                      }

                      if (ann.type === 'stamp') {
                        return (
                          <div
                            key={ann.id}
                            onPointerDown={startDrag}
                            style={{
                              left: `${ann.x * 100}%`,
                              top: `${ann.y * 100}%`,
                              width: `${ann.w * 100}%`,
                              height: `${ann.h * 100}%`,
                              borderColor: ann.color,
                              color: ann.color,
                              backgroundColor: `${ann.color}14`,
                            }}
                            className={`absolute border-2 rounded flex items-center justify-center font-bold tracking-wider uppercase text-xs cursor-move ${
                              isSelected ? 'ring-2 ring-blue-600 ring-offset-1' : ''
                            }`}
                          >
                            <span className="truncate px-1">{ann.label}</span>
                            {resizeHandle}
                          </div>
                        );
                      }

                      if (ann.type === 'text') {
                        const isEditing = inlineEditId === ann.id;
                        return (
                          <div
                            key={ann.id}
                            onPointerDown={startDrag}
                            onDoubleClick={(e) => {
                              e.stopPropagation();
                              setSelectedAnnId(ann.id);
                              setInlineEditId(ann.id);
                            }}
                            style={{
                              left: `${ann.x * 100}%`,
                              top: `${ann.y * 100}%`,
                              color: ann.color,
                              fontSize: `${Math.max(9, ann.fontSize * 0.9 * (zoomPct / 100))}px`,
                              fontWeight: ann.bold ? 700 : 400,
                              fontStyle: ann.italic ? 'italic' : 'normal',
                              fontFamily: fontCssMap[ann.fontFamily || 'helvetica'],
                              backgroundColor: ann.bgColor || undefined,
                            }}
                            className={`absolute cursor-move whitespace-pre-wrap px-1.5 py-0.5 rounded ${
                              isSelected ? 'ring-2 ring-blue-600' : ''
                            }`}
                          >
                            {isEditing ? (
                              <input
                                autoFocus
                                type="text"
                                value={ann.text}
                                onPointerDown={(e) => e.stopPropagation()}
                                onChange={(e) =>
                                  setAnnotations((prev) =>
                                    prev.map((a) =>
                                      a.id === ann.id && a.type === 'text'
                                        ? { ...a, text: e.target.value }
                                        : a
                                    )
                                  )
                                }
                                onBlur={() => setInlineEditId(null)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === 'Escape') setInlineEditId(null);
                                }}
                                className="min-w-[120px] bg-white/95 text-zinc-900 px-1.5 py-0.5 rounded border border-blue-500 outline-none text-sm"
                              />
                            ) : (
                              ann.text
                            )}
                          </div>
                        );
                      }

                      if (ann.type === 'note') {
                        const isEditing = inlineEditId === ann.id;
                        return (
                          <div
                            key={ann.id}
                            onPointerDown={startDrag}
                            onDoubleClick={(e) => {
                              e.stopPropagation();
                              setSelectedAnnId(ann.id);
                              setInlineEditId(ann.id);
                            }}
                            style={{
                              left: `${ann.x * 100}%`,
                              top: `${ann.y * 100}%`,
                              backgroundColor: ann.color,
                            }}
                            className={`absolute w-36 p-2 rounded shadow-sm border border-amber-400/80 text-[11px] leading-tight text-zinc-900 cursor-move ${
                              isSelected ? 'ring-2 ring-blue-600' : ''
                            }`}
                          >
                            {isEditing ? (
                              <textarea
                                autoFocus
                                rows={2}
                                value={ann.text}
                                onPointerDown={(e) => e.stopPropagation()}
                                onChange={(e) =>
                                  setAnnotations((prev) =>
                                    prev.map((a) =>
                                      a.id === ann.id && a.type === 'note'
                                        ? { ...a, text: e.target.value }
                                        : a
                                    )
                                  )
                                }
                                onBlur={() => setInlineEditId(null)}
                                className="w-full bg-white/90 text-zinc-900 p-1 rounded border border-blue-500 outline-none text-[11px]"
                              />
                            ) : (
                              ann.text
                            )}
                          </div>
                        );
                      }

                      return null;
                    })}

                    {renderingStage && (
                      <div className="absolute inset-0 bg-white/60 flex items-center justify-center">
                        <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
                      </div>
                    )}
                  </div>
                ) : (
                  <Loader2 className="w-6 h-6 animate-spin text-zinc-400" />
                )}
              </div>
            </div>

            {/* Right Inspector Panel */}
            <aside className="lg:col-span-3 min-w-0 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden">
              <div className="grid grid-cols-2 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60">
                <button
                  type="button"
                  onClick={() => setInspectorTab('tools')}
                  className={`py-2.5 text-xs font-medium border-b-2 ${
                    inspectorTab === 'tools'
                      ? 'border-blue-600 text-blue-600 dark:text-blue-400 bg-white dark:bg-zinc-900'
                      : 'border-transparent text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                >
                  Tools & Item
                </button>
                <button
                  type="button"
                  onClick={() => setInspectorTab('doc')}
                  className={`py-2.5 text-xs font-medium border-b-2 ${
                    inspectorTab === 'doc'
                      ? 'border-blue-600 text-blue-600 dark:text-blue-400 bg-white dark:bg-zinc-900'
                      : 'border-transparent text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                >
                  Page # & Watermark
                </button>
              </div>

              <div className="p-4 space-y-5">
                {inspectorTab === 'tools' ? (
                  <>
                    <div className="space-y-3">
                      <span className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                        Active Color
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {COLOR_SWATCHES.map((c) => (
                          <button
                            key={c}
                            type="button"
                            onClick={() => setActiveColor(c)}
                            style={{ backgroundColor: c }}
                            className={`w-6 h-6 rounded-full border ${
                              activeColor === c
                                ? 'ring-2 ring-blue-600 ring-offset-1 border-white'
                                : 'border-zinc-300 dark:border-zinc-700'
                            }`}
                          />
                        ))}
                        <input
                          type="color"
                          value={activeColor}
                          onChange={(e) => setActiveColor(e.target.value)}
                          className="w-7 h-7 rounded border border-zinc-300 dark:border-zinc-700"
                        />
                      </div>

                      {tool === 'text' && (
                        <div className="space-y-2.5 pt-1">
                          <div className="grid grid-cols-3 gap-1.5">
                            {(['helvetica', 'times', 'courier'] as PdfFontFamily[]).map((f) => (
                              <button
                                key={f}
                                type="button"
                                onClick={() => setTextFont(f)}
                                className={`h-8 rounded border text-xs capitalize ${
                                  textFont === f
                                    ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300'
                                    : 'border-zinc-200 dark:border-zinc-800'
                                }`}
                              >
                                {f === 'helvetica' ? 'Sans' : f === 'times' ? 'Serif' : 'Mono'}
                              </button>
                            ))}
                          </div>
                          <label className="flex items-center gap-2 text-xs cursor-pointer">
                            <input
                              type="checkbox"
                              checked={textBgFill}
                              onChange={(e) => setTextBgFill(e.target.checked)}
                              className="accent-blue-600"
                            />
                            <span>White background behind text</span>
                          </label>
                        </div>
                      )}

                      {tool === 'highlight' && (
                        <div className="flex items-center justify-between text-xs pt-1">
                          <span className="text-zinc-600 dark:text-zinc-400">Highlight Tint</span>
                          <div className="flex gap-1.5">
                            {['#fde047', '#86efac', '#93c5fd', '#f9a8d4'].map((c) => (
                              <button
                                key={c}
                                type="button"
                                onClick={() => setHighlightColor(c)}
                                style={{ backgroundColor: c }}
                                className={`w-6 h-6 rounded border ${
                                  highlightColor === c ? 'border-zinc-900 ring-1 ring-zinc-900' : 'border-zinc-300'
                                }`}
                              />
                            ))}
                          </div>
                        </div>
                      )}

                      {tool === 'whiteout' && (
                        <div className="grid grid-cols-2 gap-1.5 pt-1">
                          <button
                            type="button"
                            onClick={() => setWhiteoutMode('whiteout')}
                            className={`h-8 rounded border text-xs font-medium ${
                              whiteoutMode === 'whiteout'
                                ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300'
                                : 'border-zinc-200 dark:border-zinc-800'
                            }`}
                          >
                            Whiteout
                          </button>
                          <button
                            type="button"
                            onClick={() => setWhiteoutMode('redact')}
                            className={`h-8 rounded border text-xs font-medium ${
                              whiteoutMode === 'redact'
                                ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300'
                                : 'border-zinc-200 dark:border-zinc-800'
                            }`}
                          >
                            Black Redact
                          </button>
                        </div>
                      )}

                      {tool === 'note' && (
                        <div className="flex items-center justify-between text-xs pt-1">
                          <span className="text-zinc-600 dark:text-zinc-400">Note Color</span>
                          <div className="flex gap-1.5">
                            {NOTE_COLORS.map((c) => (
                              <button
                                key={c}
                                type="button"
                                onClick={() => setNoteColor(c)}
                                style={{ backgroundColor: c }}
                                className={`w-6 h-6 rounded border ${
                                  noteColor === c ? 'border-zinc-900 ring-1 ring-zinc-900' : 'border-zinc-300'
                                }`}
                              />
                            ))}
                          </div>
                        </div>
                      )}

                      {tool === 'stamp' && (
                        <div className="space-y-1.5 pt-1">
                          <span className="text-xs text-zinc-600 dark:text-zinc-400">Choose Stamp</span>
                          <div className="grid grid-cols-2 gap-1.5">
                            {STAMP_PRESETS.map((st) => (
                              <button
                                key={st.label}
                                type="button"
                                onClick={() => setStampPreset(st)}
                                style={{ color: st.color }}
                                className={`py-1.5 px-2 rounded border text-[11px] font-bold ${
                                  stampPreset.label === st.label
                                    ? 'border-blue-600 bg-blue-50/60 dark:bg-blue-950/40'
                                    : 'border-zinc-200 dark:border-zinc-800'
                                }`}
                              >
                                {st.label}
                              </button>
                            ))}
                            <button
                              type="button"
                              onClick={() =>
                                setStampPreset({
                                  label: new Date().toLocaleDateString(),
                                  color: '#111827',
                                })
                              }
                              className="py-1.5 px-2 rounded border border-zinc-200 dark:border-zinc-800 text-[11px] font-semibold"
                            >
                              TODAY DATE
                            </button>
                          </div>
                        </div>
                      )}

                      {tool === 'shape' && (
                        <div className="space-y-2 pt-1">
                          <div className="grid grid-cols-2 gap-1.5">
                            {(['rect', 'circle', 'line', 'arrow'] as const).map((k) => (
                              <button
                                key={k}
                                type="button"
                                onClick={() => setShapeKind(k)}
                                className={`py-1.5 rounded border text-xs capitalize ${
                                  shapeKind === k
                                    ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300'
                                    : 'border-zinc-200 dark:border-zinc-800'
                                }`}
                              >
                                {k}
                              </button>
                            ))}
                          </div>
                          {(shapeKind === 'rect' || shapeKind === 'circle') && (
                            <label className="flex items-center gap-2 text-xs cursor-pointer">
                              <input
                                type="checkbox"
                                checked={shapeFilled}
                                onChange={(e) => setShapeFilled(e.target.checked)}
                                className="accent-blue-600"
                              />
                              <span>Solid fill shape</span>
                            </label>
                          )}
                        </div>
                      )}

                      {(tool === 'draw' || tool === 'shape') && (
                        <div>
                          <div className="flex justify-between text-xs mb-1">
                            <span>Stroke Width</span>
                            <span className="font-mono tabular-nums">{strokeWidth}pt</span>
                          </div>
                          <input
                            type="range"
                            min={1}
                            max={10}
                            value={strokeWidth}
                            onChange={(e) => setStrokeWidth(Number(e.target.value))}
                            className="w-full accent-blue-600"
                          />
                        </div>
                      )}
                    </div>

                    {selectedAnn && (
                      <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800 space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 capitalize">
                            Edit {selectedAnn.type}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              pushHistory();
                              setAnnotations((prev) => prev.filter((a) => a.id !== selectedAnn.id));
                              setSelectedAnnId(null);
                            }}
                            className="text-xs text-red-600 hover:underline inline-flex items-center gap-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Remove</span>
                          </button>
                        </div>

                        {(selectedAnn.type === 'text' || selectedAnn.type === 'note') && (
                          <textarea
                            rows={2}
                            value={selectedAnn.text}
                            onChange={(e) =>
                              setAnnotations((prev) =>
                                prev.map((a) =>
                                  a.id === selectedAnn.id ? { ...a, text: e.target.value } : a
                                )
                              )
                            }
                            className="w-full p-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
                          />
                        )}

                        {selectedAnn.type === 'text' && (
                          <div className="space-y-2.5">
                            <div className="grid grid-cols-3 gap-1">
                              {(['helvetica', 'times', 'courier'] as PdfFontFamily[]).map((ff) => (
                                <button
                                  key={ff}
                                  type="button"
                                  onClick={() =>
                                    setAnnotations((prev) =>
                                      prev.map((a) =>
                                        a.id === selectedAnn.id && a.type === 'text'
                                          ? { ...a, fontFamily: ff }
                                          : a
                                      )
                                    )
                                  }
                                  className={`h-7 rounded border text-[11px] ${
                                    (selectedAnn.fontFamily || 'helvetica') === ff
                                      ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300'
                                      : 'border-zinc-200 dark:border-zinc-800'
                                  }`}
                                >
                                  {ff === 'helvetica' ? 'Sans' : ff === 'times' ? 'Serif' : 'Mono'}
                                </button>
                              ))}
                            </div>

                            <div className="flex items-center gap-1.5">
                              <input
                                type="range"
                                min={10}
                                max={42}
                                value={selectedAnn.fontSize}
                                onChange={(e) => {
                                  const s = Number(e.target.value);
                                  setTextSize(s);
                                  setAnnotations((prev) =>
                                    prev.map((a) =>
                                      a.id === selectedAnn.id && a.type === 'text'
                                        ? { ...a, fontSize: s }
                                        : a
                                    )
                                  );
                                }}
                                className="flex-1 accent-blue-600"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  setAnnotations((prev) =>
                                    prev.map((a) =>
                                      a.id === selectedAnn.id && a.type === 'text'
                                        ? { ...a, bold: !a.bold }
                                        : a
                                    )
                                  )
                                }
                                className={`px-2 py-1 rounded border text-xs font-bold ${
                                  selectedAnn.bold ? 'border-blue-600 text-blue-600' : 'border-zinc-300'
                                }`}
                              >
                                B
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setAnnotations((prev) =>
                                    prev.map((a) =>
                                      a.id === selectedAnn.id && a.type === 'text'
                                        ? { ...a, italic: !a.italic }
                                        : a
                                    )
                                  )
                                }
                                className={`px-2 py-1 rounded border text-xs italic font-serif ${
                                  selectedAnn.italic ? 'border-blue-600 text-blue-600' : 'border-zinc-300'
                                }`}
                              >
                                I
                              </button>
                            </div>

                            <label className="flex items-center gap-2 text-xs cursor-pointer">
                              <input
                                type="checkbox"
                                checked={Boolean(selectedAnn.bgColor)}
                                onChange={(e) =>
                                  setAnnotations((prev) =>
                                    prev.map((a) =>
                                      a.id === selectedAnn.id && a.type === 'text'
                                        ? { ...a, bgColor: e.target.checked ? '#ffffff' : undefined }
                                        : a
                                    )
                                  )
                                }
                                className="accent-blue-600"
                              />
                              <span>White background box</span>
                            </label>
                          </div>
                        )}

                        {'w' in selectedAnn && (
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <div className="flex justify-between text-[11px] mb-0.5">
                                <span>Width</span>
                                <span className="font-mono">{Math.round(selectedAnn.w * 100)}%</span>
                              </div>
                              <input
                                type="range"
                                min={0.05}
                                max={0.9}
                                step={0.01}
                                value={selectedAnn.w}
                                onChange={(e) => {
                                  const nw = Number(e.target.value);
                                  setAnnotations((prev) =>
                                    prev.map((a) =>
                                      a.id === selectedAnn.id && 'w' in a ? { ...a, w: nw } : a
                                    )
                                  );
                                }}
                                className="w-full accent-blue-600"
                              />
                            </div>
                            <div>
                              <div className="flex justify-between text-[11px] mb-0.5">
                                <span>Height</span>
                                <span className="font-mono">{Math.round(selectedAnn.h * 100)}%</span>
                              </div>
                              <input
                                type="range"
                                min={0.025}
                                max={0.7}
                                step={0.005}
                                value={selectedAnn.h}
                                onChange={(e) => {
                                  const nh = Number(e.target.value);
                                  setAnnotations((prev) =>
                                    prev.map((a) =>
                                      a.id === selectedAnn.id && 'h' in a ? { ...a, h: nh } : a
                                    )
                                  );
                                }}
                                className="w-full accent-blue-600"
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {savedSigs.length > 0 && (
                      <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800 space-y-2">
                        <span className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                          Saved Signatures (1-Click Add)
                        </span>
                        <div className="grid grid-cols-2 gap-1.5">
                          {savedSigs.map((sigUrl, i) => (
                            <button
                              key={i}
                              type="button"
                              onClick={() => placeSignatureUrl(sigUrl)}
                              className="h-11 p-1 rounded border border-zinc-200 dark:border-zinc-800 bg-white hover:border-blue-500 flex items-center justify-center"
                            >
                              <img src={sigUrl} alt={`Saved signature ${i + 1}`} className="max-h-9 object-contain" />
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="space-y-5">
                    {/* Page Numbers */}
                    <div className="space-y-3">
                      <label className="flex items-center justify-between text-xs font-semibold text-zinc-900 dark:text-zinc-100 cursor-pointer">
                        <span>Page Numbers (All Pages)</span>
                        <input
                          type="checkbox"
                          checked={pageNumbers.enabled}
                          onChange={(e) =>
                            setPageNumbers((prev) => ({ ...prev, enabled: e.target.checked }))
                          }
                          className="accent-blue-600 w-4 h-4"
                        />
                      </label>

                      {pageNumbers.enabled && (
                        <div className="space-y-2">
                          <select
                            value={pageNumbers.position}
                            onChange={(e) =>
                              setPageNumbers((prev) => ({
                                ...prev,
                                position: e.target.value as PageNumberConfig['position'],
                              }))
                            }
                            className="w-full h-9 px-2.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
                          >
                            <option value="bottom-center">Bottom Center</option>
                            <option value="bottom-right">Bottom Right</option>
                            <option value="bottom-left">Bottom Left</option>
                            <option value="top-right">Top Right</option>
                          </select>
                          <select
                            value={pageNumbers.format}
                            onChange={(e) =>
                              setPageNumbers((prev) => ({
                                ...prev,
                                format: e.target.value as PageNumberConfig['format'],
                              }))
                            }
                            className="w-full h-9 px-2.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
                          >
                            <option value="page-of-total">Page 1 of N</option>
                            <option value="number-only">1, 2, 3...</option>
                          </select>
                        </div>
                      )}
                    </div>

                    {/* Watermark */}
                    <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800 space-y-3">
                      <label className="flex items-center justify-between text-xs font-semibold text-zinc-900 dark:text-zinc-100 cursor-pointer">
                        <span>Watermark (All Pages)</span>
                        <input
                          type="checkbox"
                          checked={watermark.enabled}
                          onChange={(e) =>
                            setWatermark((prev) => ({ ...prev, enabled: e.target.checked }))
                          }
                          className="accent-blue-600 w-4 h-4"
                        />
                      </label>

                      {watermark.enabled && (
                        <div className="space-y-2.5">
                          <input
                            type="text"
                            value={watermark.text}
                            onChange={(e) =>
                              setWatermark((prev) => ({ ...prev, text: e.target.value }))
                            }
                            placeholder="Watermark text"
                            className="w-full h-9 px-2.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
                          />
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-zinc-600 dark:text-zinc-400">Color</span>
                            <input
                              type="color"
                              value={watermark.color}
                              onChange={(e) =>
                                setWatermark((prev) => ({ ...prev, color: e.target.value }))
                              }
                              className="w-8 h-7 rounded border border-zinc-300 dark:border-zinc-700"
                            />
                          </div>
                          <div>
                            <div className="flex justify-between text-[11px] mb-0.5">
                              <span>Opacity</span>
                              <span className="font-mono">{Math.round(watermark.opacity * 100)}%</span>
                            </div>
                            <input
                              type="range"
                              min={0.05}
                              max={0.6}
                              step={0.05}
                              value={watermark.opacity}
                              onChange={(e) =>
                                setWatermark((prev) => ({ ...prev, opacity: Number(e.target.value) }))
                              }
                              className="w-full accent-blue-600"
                            />
                          </div>
                          <div>
                            <div className="flex justify-between text-[11px] mb-0.5">
                              <span>Font Size</span>
                              <span className="font-mono">{watermark.fontSize}pt</span>
                            </div>
                            <input
                              type="range"
                              min={20}
                              max={76}
                              value={watermark.fontSize}
                              onChange={(e) =>
                                setWatermark((prev) => ({ ...prev, fontSize: Number(e.target.value) }))
                              }
                              className="w-full accent-blue-600"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {activePageAnnots.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      pushHistory();
                      setAnnotations((prev) => prev.filter((a) => a.pageId !== activePage?.id));
                      setSelectedAnnId(null);
                    }}
                    className="w-full h-9 rounded-lg border border-zinc-200 dark:border-zinc-800 text-xs text-zinc-600 dark:text-zinc-400 hover:text-red-600"
                  >
                    Clear Page Edits ({activePageAnnots.length})
                  </button>
                )}
              </div>
            </aside>
          </div>
        </div>
      )}

      {/* Signature Modal */}
      {sigModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="max-w-md w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                Create Signature
              </h3>
              <button
                type="button"
                onClick={() => setSigModalOpen(false)}
                className="text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-zinc-100 dark:bg-zinc-800">
              <button
                type="button"
                onClick={() => setSigTab('draw')}
                className={`py-1.5 rounded-md text-xs font-medium ${
                  sigTab === 'draw'
                    ? 'bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 shadow-sm'
                    : 'text-zinc-600 dark:text-zinc-400'
                }`}
              >
                Draw Signature
              </button>
              <button
                type="button"
                onClick={() => setSigTab('type')}
                className={`py-1.5 rounded-md text-xs font-medium ${
                  sigTab === 'type'
                    ? 'bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 shadow-sm'
                    : 'text-zinc-600 dark:text-zinc-400'
                }`}
              >
                Type Signature
              </button>
            </div>

            <div className="flex items-center justify-between text-xs">
              <span className="text-zinc-600 dark:text-zinc-400">Ink Color</span>
              <div className="flex gap-2">
                {['#111827', '#1d4ed8', '#b91c1c'].map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setSigColor(c)}
                    style={{ backgroundColor: c }}
                    className={`w-6 h-6 rounded-full border ${
                      sigColor === c ? 'ring-2 ring-blue-500 ring-offset-1' : 'border-zinc-300'
                    }`}
                  />
                ))}
              </div>
            </div>

            {sigTab === 'draw' ? (
              <div className="space-y-2">
                <canvas
                  ref={sigCanvasRef}
                  width={420}
                  height={160}
                  onPointerDown={startSigDraw}
                  onPointerMove={moveSigDraw}
                  onPointerUp={() => {
                    isDrawingSigRef.current = false;
                  }}
                  onPointerLeave={() => {
                    isDrawingSigRef.current = false;
                  }}
                  className="w-full h-40 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white touch-none cursor-crosshair"
                />
                <button
                  type="button"
                  onClick={clearSigCanvas}
                  className="text-xs text-zinc-500 hover:underline"
                >
                  Clear Pad
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <input
                  type="text"
                  value={typedSig}
                  onChange={(e) => setTypedSig(e.target.value)}
                  placeholder="Type your full name"
                  className="w-full h-10 px-3 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm"
                />
                <div className="h-24 rounded-lg border border-zinc-200 bg-white flex items-center justify-center px-4 overflow-hidden">
                  <span
                    style={{ color: sigColor, fontFamily: 'Georgia, serif' }}
                    className="text-3xl italic truncate"
                  >
                    {typedSig || 'Signature'}
                  </span>
                </div>
              </div>
            )}

                {sigError && (
                  <p className="text-xs text-red-600 dark:text-red-400">{sigError}</p>
                )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSigModalOpen(false)}
                className="h-9 px-4 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={insertSignature}
                className="h-9 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
              >
                Place on Page
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Split PDF Modal */}
      {splitModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="max-w-md w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                Split PDF
              </h3>
              <button
                type="button"
                onClick={() => setSplitModalOpen(false)}
                className="text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <div className="p-3.5 rounded-lg border border-zinc-200 dark:border-zinc-800 space-y-2">
                <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                  Split by Page Range
                </p>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={splitRange}
                    onChange={(e) => setSplitRange(e.target.value)}
                    placeholder="e.g. 1-2"
                    className="flex-1 min-w-0 h-9 px-3 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => void handleSplitRange()}
                    className="h-9 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shrink-0"
                  >
                    Download Range
                  </button>
                </div>
              </div>

              <div className="p-3.5 rounded-lg border border-zinc-200 dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                    Split Every Page ({pages.length} files)
                  </p>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    Downloads a ZIP archive with one PDF per page
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleSplitAllZip()}
                  className="h-9 px-4 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  Export ZIP
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
