import React, { useEffect, useMemo, useRef, useState } from 'react';
import JSZip from 'jszip';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  FolderArchive,
  Loader2,
  Trash2,
} from 'lucide-react';
import { DropZone } from '../components/DropZone';
import { GuestBanner } from '../components/GuestBanner';
import { useAuth } from '../context/AuthContext';
import type { AppRoute } from '../types';
import { downloadBlob, formatBytes, formatSavings } from '../utils/format';
import {
  compressPdfBytes,
  type PdfCompressionPreset,
  type PdfCompressResult,
} from '../utils/pdfCompression';
import { getPdfPageCount, renderPdfPageToCanvas } from '../utils/pdfSetup';
import { createSamplePdfFile } from '../utils/sampleAssets';

interface PdfJob {
  id: string;
  file: File;
  sourceBytes: Uint8Array;
  pageCount: number;
  status: 'pending' | 'processing' | 'done' | 'error';
  progressText?: string;
  result?: PdfCompressResult;
  error?: string;
}

export function PdfCompressorPage({ navigate }: { navigate: (route: AppRoute) => void }) {
  const { recordProcessing } = useAuth();
  const [jobs, setJobs] = useState<PdfJob[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [preset, setPreset] = useState<PdfCompressionPreset>('medium');
  const [customDpi, setCustomDpi] = useState<number>(130);
  const [customQuality, setCustomQuality] = useState<number>(72);
  const [grayscale, setGrayscale] = useState<boolean>(false);
  const [useTargetSize, setUseTargetSize] = useState<boolean>(false);
  const [targetVal, setTargetVal] = useState<string>('500');
  const [targetUnit, setTargetUnit] = useState<'KB' | 'MB'>('KB');

  const [previewPage, setPreviewPage] = useState<number>(1);
  const [renderingPreview, setRenderingPreview] = useState<boolean>(false);
  const [isCompressing, setIsCompressing] = useState<boolean>(false);
  const [zipLoading, setZipLoading] = useState<boolean>(false);
  const [notice, setNotice] = useState<string | null>(null);

  const origCanvasRef = useRef<HTMLCanvasElement>(null);
  const compCanvasRef = useRef<HTMLCanvasElement>(null);

  const selectedJob = jobs.find((j) => j.id === selectedId) || jobs[0] || null;

  const targetBytes = useMemo(() => {
    if (preset !== 'custom' || !useTargetSize) return null;
    const n = Number(targetVal);
    if (!Number.isFinite(n) || n <= 0) return null;
    return Math.round(n * (targetUnit === 'MB' ? 1024 * 1024 : 1024));
  }, [preset, useTargetSize, targetVal, targetUnit]);

  const handleAddFiles = async (files: File[]) => {
    const valid = files.filter(
      (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')
    );
    if (valid.length === 0) {
      setNotice('Please select valid PDF files.');
      return;
    }
    setNotice(null);

    const added: PdfJob[] = [];
    for (const file of valid) {
      try {
        const buf = await file.arrayBuffer();
        const bytes = new Uint8Array(buf);
        const pageCount = await getPdfPageCount(bytes);
        added.push({
          id: `pdf_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          file,
          sourceBytes: bytes,
          pageCount,
          status: 'pending',
        });
      } catch {
        setNotice(`Could not read ${file.name}. Ensure it is an unencrypted PDF.`);
      }
    }

    if (added.length > 0) {
      setJobs((prev) => [...prev, ...added]);
      setSelectedId((prev) => prev || added[0].id);
      setPreviewPage(1);
    }
  };

  const handleLoadSample = async () => {
    try {
      const file = await createSamplePdfFile();
      await handleAddFiles([file]);
    } catch {
      setNotice('Could not load sample PDF.');
    }
  };

  const handleCompressAll = async () => {
    if (jobs.length === 0) return;
    setIsCompressing(true);
    setNotice(null);

    const nextJobs = [...jobs];
    let totalOrig = 0;
    let totalOut = 0;
    let okCount = 0;

    for (let i = 0; i < nextJobs.length; i++) {
      const job = nextJobs[i];
      nextJobs[i] = { ...job, status: 'processing', progressText: 'Preparing...', error: undefined };
      setJobs([...nextJobs]);

      try {
        const res = await compressPdfBytes(
          job.sourceBytes,
          job.file.name,
          {
            preset,
            dpi: customDpi,
            quality: customQuality,
            grayscale,
            targetBytes,
          },
          (p, total) => {
            nextJobs[i] = { ...nextJobs[i], progressText: `Page ${p} of ${total}` };
            setJobs([...nextJobs]);
          }
        );
        nextJobs[i] = { ...nextJobs[i], status: 'done', result: res, progressText: undefined };
        totalOrig += job.file.size;
        totalOut += res.blob.size;
        okCount++;
      } catch (err) {
        nextJobs[i] = {
          ...nextJobs[i],
          status: 'error',
          progressText: undefined,
          error: err instanceof Error ? err.message : 'PDF compression failed',
        };
      }
      setJobs([...nextJobs]);
    }

    setIsCompressing(false);

    if (okCount > 0) {
      const primary =
        okCount === 1
          ? nextJobs.find((j) => j.status === 'done')?.file.name || 'document.pdf'
          : `${nextJobs[0].file.name} (+${okCount - 1} more)`;
      const presetLabel =
        preset === 'low'
          ? 'Low (lossless)'
          : preset === 'medium'
            ? 'Medium'
            : preset === 'high'
              ? 'High'
              : `Custom (${customDpi} DPI, ${customQuality}%${grayscale ? ', Grayscale' : ''})`;
      await recordProcessing({
        tool: 'pdf-compressor',
        actionSummary: `Compressed ${okCount} PDF(s) using ${presetLabel}`,
        fileName: primary,
        fileCount: okCount,
        originalBytes: totalOrig,
        outputBytes: totalOut,
        outputFormat: okCount > 1 ? 'PDF / ZIP' : 'PDF',
      });
    }
  };

  // Render live original & compressed preview canvases whenever selected job, result, or previewPage changes
  useEffect(() => {
    if (!selectedJob) return;
    let cancelled = false;
    setRenderingPreview(true);

    const drawCanvas = async (
      bytes: Uint8Array,
      targetCanvas: HTMLCanvasElement | null,
      pageNum: number
    ) => {
      if (!targetCanvas) return;
      const { canvas } = await renderPdfPageToCanvas(bytes, pageNum, 1.15, false);
      if (cancelled) return;
      targetCanvas.width = canvas.width;
      targetCanvas.height = canvas.height;
      const ctx = targetCanvas.getContext('2d');
      ctx?.drawImage(canvas, 0, 0);
    };

    void (async () => {
      try {
        await drawCanvas(selectedJob.sourceBytes, origCanvasRef.current, previewPage);
        if (selectedJob.result) {
          await drawCanvas(selectedJob.result.bytes, compCanvasRef.current, previewPage);
        } else if (compCanvasRef.current) {
          const ctx = compCanvasRef.current.getContext('2d');
          ctx?.clearRect(0, 0, compCanvasRef.current.width, compCanvasRef.current.height);
        }
      } finally {
        if (!cancelled) setRenderingPreview(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [selectedJob, selectedJob?.result, previewPage]);

  const doneJobs = jobs.filter((j) => j.status === 'done' && j.result);

  const handleDownloadZip = async () => {
    if (doneJobs.length === 0) return;
    setZipLoading(true);
    try {
      const zip = new JSZip();
      doneJobs.forEach((j, idx) => {
        if (!j.result) return;
        const name =
          doneJobs.filter((x) => x.result?.outputFileName === j.result?.outputFileName).length > 1
            ? `${idx + 1}-${j.result.outputFileName}`
            : j.result.outputFileName;
        zip.file(name, j.result.blob);
      });
      const blob = await zip.generateAsync({ type: 'blob' });
      downloadBlob(blob, 'FolioPress-Compressed-PDFs.zip');
    } finally {
      setZipLoading(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
            PDF Compressor
          </h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Reduce single or multiple PDF files locally with lossless or custom DPI compression and live page preview.
          </p>
        </div>
        {doneJobs.length > 1 && (
          <button
            type="button"
            onClick={handleDownloadZip}
            disabled={zipLoading}
            className="h-10 px-4 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-sm font-medium inline-flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            {zipLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <FolderArchive className="w-4 h-4" />}
            <span>Download All ZIP ({doneJobs.length})</span>
          </button>
        )}
      </div>

      <GuestBanner navigate={navigate} />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Controls Sidebar */}
        <aside className="lg:col-span-4 min-w-0 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 sm:p-5 space-y-5">
          <div className="space-y-2.5">
            <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 block">
              Compression Level
            </span>
            <div className="space-y-2">
              {(
                [
                  {
                    id: 'low',
                    title: 'Low (Lossless)',
                    desc: 'Structural optimization preserving sharp vector text & links',
                  },
                  {
                    id: 'medium',
                    title: 'Medium',
                    desc: '120 DPI · 72% quality for everyday email & web sharing',
                  },
                  {
                    id: 'high',
                    title: 'High',
                    desc: '85 DPI · 45% quality for smallest possible file size',
                  },
                  {
                    id: 'custom',
                    title: 'Custom',
                    desc: 'Configure DPI, quality, grayscale, and KB/MB target size',
                  },
                ] as Array<{ id: PdfCompressionPreset; title: string; desc: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setPreset(opt.id)}
                  className={`w-full text-left p-3 rounded-lg border transition-colors ${
                    preset === opt.id
                      ? 'border-blue-600 bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/40'
                      : 'border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-800/50'
                  }`}
                >
                  <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{opt.title}</p>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">{opt.desc}</p>
                </button>
              ))}
            </div>
          </div>

          {preset === 'custom' && (
            <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800 space-y-4">
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="font-medium text-zinc-700 dark:text-zinc-300">Resolution (DPI)</span>
                  <span className="font-mono tabular-nums">{customDpi} DPI</span>
                </div>
                <input
                  type="range"
                  min={72}
                  max={300}
                  step={5}
                  value={customDpi}
                  onChange={(e) => setCustomDpi(Number(e.target.value))}
                  className="w-full accent-blue-600"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="font-medium text-zinc-700 dark:text-zinc-300">Image Quality</span>
                  <span className="font-mono tabular-nums">{customQuality}%</span>
                </div>
                <input
                  type="range"
                  min={15}
                  max={100}
                  value={customQuality}
                  onChange={(e) => setCustomQuality(Number(e.target.value))}
                  className="w-full accent-blue-600"
                />
              </div>

              <label className="flex items-center justify-between text-sm text-zinc-700 dark:text-zinc-300 cursor-pointer">
                <span>Convert pages to grayscale</span>
                <input
                  type="checkbox"
                  checked={grayscale}
                  onChange={(e) => setGrayscale(e.target.checked)}
                  className="accent-blue-600 w-4 h-4"
                />
              </label>

              <div className="space-y-2 pt-2 border-t border-zinc-200 dark:border-zinc-800">
                <label className="flex items-center justify-between text-sm text-zinc-700 dark:text-zinc-300 cursor-pointer">
                  <span>Target file size cap</span>
                  <input
                    type="checkbox"
                    checked={useTargetSize}
                    onChange={(e) => setUseTargetSize(e.target.checked)}
                    className="accent-blue-600 w-4 h-4"
                  />
                </label>

                {useTargetSize && (
                  <div className="flex items-center gap-2 min-w-0">
                    <input
                      type="number"
                      min={20}
                      max={100000}
                      value={targetVal}
                      onChange={(e) => setTargetVal(e.target.value)}
                      className="flex-1 min-w-0 w-full h-9 px-3 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm font-mono tabular-nums"
                    />
                    <div className="flex shrink-0 rounded-lg border border-zinc-300 dark:border-zinc-700 overflow-hidden">
                      {(['KB', 'MB'] as const).map((u) => (
                        <button
                          key={u}
                          type="button"
                          onClick={() => setTargetUnit(u)}
                          className={`h-9 px-3 text-xs font-semibold ${
                            targetUnit === u
                              ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                              : 'bg-white dark:bg-zinc-950 text-zinc-600 dark:text-zinc-400'
                          }`}
                        >
                          {u}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={handleCompressAll}
            disabled={jobs.length === 0 || isCompressing}
            className="w-full h-11 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {isCompressing && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>{isCompressing ? 'Compressing PDF...' : 'Compress PDF'}</span>
          </button>
        </aside>

        {/* Workspace */}
        <div className="lg:col-span-8 min-w-0 space-y-6">
          <DropZone
            accept="application/pdf,.pdf"
            multiple={true}
            compact={jobs.length > 0}
            title="Drop one or more PDFs here"
            subtitle="All PDF pages stay inside your browser for private compression and live inspection"
            onFiles={handleAddFiles}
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

          {notice && (
            <div className="rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 text-sm text-amber-800 dark:text-amber-300 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{notice}</span>
            </div>
          )}

          {/* Selected PDF Live Side-by-Side Preview */}
          {selectedJob && (
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden">
              <div className="px-4 sm:px-5 py-3.5 border-b border-zinc-200 dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                    {selectedJob.file.name}
                  </p>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 font-mono tabular-nums break-words">
                    {selectedJob.pageCount} {selectedJob.pageCount === 1 ? 'page' : 'pages'} · Original:{' '}
                    {formatBytes(selectedJob.file.size).kb} ({formatBytes(selectedJob.file.size).mb})
                    {selectedJob.result && (
                      <>
                        {' · '}Compressed: {formatBytes(selectedJob.result.blob.size).kb} (
                        {formatBytes(selectedJob.result.blob.size).mb}) ·{' '}
                        <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                          {formatSavings(selectedJob.file.size, selectedJob.result.blob.size).label}
                        </span>
                      </>
                    )}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <div className="flex items-center gap-1 border border-zinc-200 dark:border-zinc-700 rounded-lg px-2 py-1 text-xs font-mono tabular-nums">
                    <button
                      type="button"
                      disabled={previewPage <= 1}
                      onClick={() => setPreviewPage((p) => Math.max(1, p - 1))}
                      className="p-0.5 disabled:opacity-30"
                      aria-label="Previous page"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <span>
                      Page {previewPage} / {selectedJob.pageCount}
                    </span>
                    <button
                      type="button"
                      disabled={previewPage >= selectedJob.pageCount}
                      onClick={() => setPreviewPage((p) => Math.min(selectedJob.pageCount, p + 1))}
                      className="p-0.5 disabled:opacity-30"
                      aria-label="Next page"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>

                  {selectedJob.result && (
                    <button
                      type="button"
                      onClick={() =>
                        selectedJob.result &&
                        downloadBlob(selectedJob.result.blob, selectedJob.result.outputFileName)
                      }
                      className="h-9 px-3.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download PDF</span>
                    </button>
                  )}
                </div>
              </div>

              {selectedJob.result?.warning && (
                <div className="px-4 sm:px-5 py-2.5 bg-amber-50 dark:bg-amber-950/30 border-b border-amber-200 dark:border-amber-900 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{selectedJob.result.warning}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-zinc-200 dark:divide-zinc-800">
                <div className="p-4 space-y-2 min-w-0">
                  <div className="flex justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                    <span className="font-medium text-zinc-800 dark:text-zinc-200">Original Page</span>
                    <span className="font-mono tabular-nums">
                      {formatBytes(selectedJob.file.size).kb} · {formatBytes(selectedJob.file.size).mb}
                    </span>
                  </div>
                  <div className="bg-zinc-100 dark:bg-zinc-950 rounded-lg min-h-[220px] sm:min-h-[280px] flex items-center justify-center p-3 border border-zinc-200 dark:border-zinc-800 overflow-hidden">
                    <canvas ref={origCanvasRef} className="max-w-full max-h-[380px] h-auto shadow-sm" />
                  </div>
                </div>

                <div className="p-4 space-y-2 min-w-0">
                  <div className="flex justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                    <span className="font-medium text-zinc-800 dark:text-zinc-200">Compressed Preview</span>
                    {selectedJob.result && (
                      <span className="font-mono tabular-nums">
                        {formatBytes(selectedJob.result.blob.size).kb} · {formatBytes(selectedJob.result.blob.size).mb}
                      </span>
                    )}
                  </div>
                  <div className="bg-zinc-100 dark:bg-zinc-950 rounded-lg min-h-[220px] sm:min-h-[280px] flex items-center justify-center p-3 border border-zinc-200 dark:border-zinc-800 relative overflow-hidden">
                    <canvas
                      ref={compCanvasRef}
                      className={`max-w-full max-h-[380px] h-auto shadow-sm ${
                        selectedJob.result ? 'block' : 'hidden'
                      }`}
                    />
                    {!selectedJob.result && (
                      <div className="text-center text-xs text-zinc-400 space-y-2">
                        {selectedJob.status === 'processing' ? (
                          <>
                            <Loader2 className="w-6 h-6 animate-spin mx-auto text-blue-600" />
                            <p>{selectedJob.progressText || 'Compressing...'}</p>
                          </>
                        ) : (
                          <>
                            <FileText className="w-6 h-6 mx-auto" />
                            <p>Run Compress PDF to inspect compressed pages</p>
                          </>
                        )}
                      </div>
                    )}
                    {renderingPreview && selectedJob.result && (
                      <span className="absolute bottom-2 right-2 text-[11px] bg-zinc-900/75 text-white px-2 py-0.5 rounded">
                        Rendering...
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Queued PDFs List */}
          {jobs.length > 0 && (
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden">
              <div className="px-5 py-3 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Uploaded PDFs ({jobs.length})
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setJobs([]);
                    setSelectedId(null);
                  }}
                  className="text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200"
                >
                  Clear All
                </button>
              </div>
              <div className="divide-y divide-zinc-200 dark:divide-zinc-800">
                {jobs.map((job) => {
                  const active = selectedJob?.id === job.id;
                  return (
                    <div
                      key={job.id}
                      className={`px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-3 ${
                        active ? 'bg-blue-50/50 dark:bg-blue-950/20' : 'hover:bg-zinc-50 dark:hover:bg-zinc-800/50'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedId(job.id);
                          setPreviewPage(1);
                        }}
                        className="flex items-center gap-3 text-left min-w-0 flex-1"
                      >
                        <div className="w-9 h-9 rounded-lg bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-zinc-600 dark:text-zinc-300 shrink-0">
                          <FileText className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">
                            {job.file.name}
                          </p>
                          <p className="text-xs text-zinc-500 dark:text-zinc-400 font-mono tabular-nums">
                            {job.pageCount} pages · {formatBytes(job.file.size).kb} ({formatBytes(job.file.size).mb})
                            {job.result && (
                              <>
                                {' → '}
                                {formatBytes(job.result.blob.size).kb} ({formatBytes(job.result.blob.size).mb}) ·{' '}
                                {formatSavings(job.file.size, job.result.blob.size).label}
                              </>
                            )}
                          </p>
                        </div>
                      </button>

                      <div className="flex items-center gap-2 shrink-0">
                        {job.result && (
                          <button
                            type="button"
                            onClick={() =>
                              job.result && downloadBlob(job.result.blob, job.result.outputFileName)
                            }
                            className="h-8 px-2.5 rounded-md border border-zinc-200 dark:border-zinc-700 text-xs font-medium inline-flex items-center gap-1"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Save</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setJobs((prev) => prev.filter((x) => x.id !== job.id));
                            if (selectedId === job.id) setSelectedId(null);
                          }}
                          className="h-8 w-8 rounded-md text-zinc-400 hover:text-red-500 flex items-center justify-center"
                          aria-label={`Remove ${job.file.name}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
