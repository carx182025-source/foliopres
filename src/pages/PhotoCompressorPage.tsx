import React, { useEffect, useMemo, useState } from 'react';
import JSZip from 'jszip';
import { AlertTriangle, CheckCircle2, Download, FolderArchive, Image as ImageIcon, Loader2, Trash2 } from 'lucide-react';
import { DropZone } from '../components/DropZone';
import { GuestBanner } from '../components/GuestBanner';
import { useAuth } from '../context/AuthContext';
import type { AppRoute } from '../types';
import { downloadBlob, formatBytes, formatSavings } from '../utils/format';
import {
  compressImageFile,
  type CompressedImageResult,
  type ImageOutputFormat,
} from '../utils/imageProcessing';
import {
  fetchImageAsFile,
  SAMPLE_COASTAL_IMAGE,
  SAMPLE_STILLLIFE_IMAGE,
} from '../utils/sampleAssets';

interface PhotoJob {
  id: string;
  file: File;
  originalUrl: string;
  originalWidth: number;
  originalHeight: number;
  status: 'pending' | 'processing' | 'done' | 'error';
  result?: CompressedImageResult;
  error?: string;
}

const TARGET_PRESETS = [
  { label: '50 KB', bytes: 50 * 1024 },
  { label: '100 KB', bytes: 100 * 1024 },
  { label: '200 KB', bytes: 200 * 1024 },
  { label: '500 KB', bytes: 500 * 1024 },
  { label: '1 MB', bytes: 1024 * 1024 },
  { label: '2 MB', bytes: 2 * 1024 * 1024 },
];

const FORMAT_OPTIONS: Array<{ value: ImageOutputFormat; label: string }> = [
  { value: 'original', label: 'Keep Original' },
  { value: 'image/webp', label: 'WebP' },
  { value: 'image/jpeg', label: 'JPG' },
  { value: 'image/png', label: 'PNG' },
  { value: 'image/avif', label: 'AVIF' },
];

export function PhotoCompressorPage({ navigate }: { navigate: (route: AppRoute) => void }) {
  const { recordProcessing } = useAuth();
  const [jobs, setJobs] = useState<PhotoJob[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mode, setMode] = useState<'quality' | 'target'>('quality');
  const [quality, setQuality] = useState<number>(80);
  const [selectedPresetBytes, setSelectedPresetBytes] = useState<number>(200 * 1024);
  const [isCustomTarget, setIsCustomTarget] = useState<boolean>(false);
  const [customValue, setCustomValue] = useState<string>('250');
  const [customUnit, setCustomUnit] = useState<'KB' | 'MB'>('KB');
  const [format, setFormat] = useState<ImageOutputFormat>('original');
  const [isCompressing, setIsCompressing] = useState<boolean>(false);
  const [zipLoading, setZipLoading] = useState<boolean>(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      jobs.forEach((j) => {
        URL.revokeObjectURL(j.originalUrl);
        if (j.result?.url) URL.revokeObjectURL(j.result.url);
      });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const targetBytes = useMemo(() => {
    if (mode !== 'target') return null;
    if (!isCustomTarget) return selectedPresetBytes;
    const num = Number(customValue);
    if (!Number.isFinite(num) || num <= 0) return 100 * 1024;
    return Math.round(num * (customUnit === 'MB' ? 1024 * 1024 : 1024));
  }, [mode, isCustomTarget, selectedPresetBytes, customValue, customUnit]);

  const readImageDimensions = (url: string): Promise<{ w: number; h: number }> =>
    new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight });
      img.onerror = () => resolve({ w: 0, h: 0 });
      img.src = url;
    });

  const handleAddFiles = async (files: File[]) => {
    const valid = files.filter((f) =>
      ['image/jpeg', 'image/png', 'image/webp', 'image/avif'].includes(f.type) ||
      /\.(jpe?g|png|webp|avif)$/i.test(f.name)
    );
    if (valid.length === 0) {
      setNotice('Please select JPG, PNG, WebP, or AVIF images.');
      return;
    }
    setNotice(null);
    const added: PhotoJob[] = [];
    for (const file of valid) {
      const url = URL.createObjectURL(file);
      const dims = await readImageDimensions(url);
      added.push({
        id: `img_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        file,
        originalUrl: url,
        originalWidth: dims.w,
        originalHeight: dims.h,
        status: 'pending',
      });
    }
    setJobs((prev) => [...prev, ...added]);
    setSelectedId((prev) => prev || added[0]?.id || null);
  };

  const handleLoadSamples = async () => {
    try {
      const [f1, f2] = await Promise.all([
        fetchImageAsFile(SAMPLE_COASTAL_IMAGE, 'coastal-pavilion.jpg'),
        fetchImageAsFile(SAMPLE_STILLLIFE_IMAGE, 'editorial-stilllife.jpg'),
      ]);
      await handleAddFiles([f1, f2]);
    } catch {
      setNotice('Could not load sample images.');
    }
  };

  const handleCompressAll = async () => {
    if (jobs.length === 0) return;
    setIsCompressing(true);
    setNotice(null);

    const updated = [...jobs];
    let totalOrig = 0;
    let totalOut = 0;
    let successCount = 0;
    let lastFormat = 'JPG';

    for (let i = 0; i < updated.length; i++) {
      const job = updated[i];
      if (job.result?.url) URL.revokeObjectURL(job.result.url);
      updated[i] = { ...job, status: 'processing', error: undefined };
      setJobs([...updated]);

      try {
        const res = await compressImageFile(job.file, {
          quality,
          format,
          targetBytes,
        });
        updated[i] = { ...job, status: 'done', result: res };
        totalOrig += job.file.size;
        totalOut += res.blob.size;
        lastFormat = res.outputFormat;
        successCount++;
      } catch (err) {
        updated[i] = {
          ...job,
          status: 'error',
          error: err instanceof Error ? err.message : 'Compression failed',
        };
      }
      setJobs([...updated]);
    }

    setIsCompressing(false);

    if (successCount > 0) {
      const primaryName =
        successCount === 1
          ? updated.find((j) => j.status === 'done')?.file.name || 'image'
          : `${updated[0].file.name} (+${successCount - 1} more)`;
      const summary =
        mode === 'target' && targetBytes
          ? `Compressed ${successCount} photo(s) targeting ${formatBytes(targetBytes).best} (${lastFormat})`
          : `Compressed ${successCount} photo(s) at ${quality}% quality (${lastFormat})`;
      await recordProcessing({
        tool: 'photo-compressor',
        actionSummary: summary,
        fileName: primaryName,
        fileCount: successCount,
        originalBytes: totalOrig,
        outputBytes: totalOut,
        outputFormat: successCount > 1 ? `${lastFormat} / ZIP` : lastFormat,
      });
    }
  };

  const handleDownloadZip = async () => {
    const doneJobs = jobs.filter((j) => j.status === 'done' && j.result);
    if (doneJobs.length === 0) return;
    setZipLoading(true);
    try {
      const zip = new JSZip();
      const usedNames = new Map<string, number>();
      doneJobs.forEach((j) => {
        if (!j.result) return;
        let name = j.result.outputFileName;
        const count = usedNames.get(name) || 0;
        usedNames.set(name, count + 1);
        if (count > 0) {
          const dot = name.lastIndexOf('.');
          name = dot > 0 ? `${name.slice(0, dot)}-${count}${name.slice(dot)}` : `${name}-${count}`;
        }
        zip.file(name, j.result.blob);
      });
      const zipBlob = await zip.generateAsync({ type: 'blob' });
      downloadBlob(zipBlob, 'FolioPress-Compressed-Photos.zip');
    } finally {
      setZipLoading(false);
    }
  };

  const removeJob = (id: string) => {
    setJobs((prev) => {
      const target = prev.find((j) => j.id === id);
      if (target) {
        URL.revokeObjectURL(target.originalUrl);
        if (target.result?.url) URL.revokeObjectURL(target.result.url);
      }
      const next = prev.filter((j) => j.id !== id);
      if (selectedId === id) {
        setSelectedId(next[0]?.id || null);
      }
      return next;
    });
  };

  const selectedJob = jobs.find((j) => j.id === selectedId) || jobs[0] || null;
  const doneJobs = jobs.filter((j) => j.status === 'done' && j.result);

  const totals = useMemo(() => {
    const orig = doneJobs.reduce((acc, j) => acc + j.file.size, 0);
    const out = doneJobs.reduce((acc, j) => acc + (j.result?.blob.size || 0), 0);
    return {
      orig,
      out,
      savings: formatSavings(orig, out),
    };
  }, [doneJobs]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
            Photo Compressor
          </h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Batch compress and convert JPG, PNG, WebP, and AVIF images locally with target KB/MB sizing.
          </p>
        </div>
        {doneJobs.length > 0 && (
          <button
            type="button"
            onClick={handleDownloadZip}
            disabled={zipLoading}
            className="h-10 px-4 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-sm font-medium inline-flex items-center gap-2 hover:opacity-90 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {zipLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <FolderArchive className="w-4 h-4" />}
            <span>Download ZIP ({doneJobs.length})</span>
          </button>
        )}
      </div>

      <GuestBanner navigate={navigate} />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Settings Panel */}
        <aside className="lg:col-span-4 min-w-0 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 sm:p-5 space-y-6">
          <div className="space-y-2">
            <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 block">
              Compression Mode
            </span>
            <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-zinc-100 dark:bg-zinc-800">
              <button
                type="button"
                onClick={() => setMode('quality')}
                className={`py-2 px-3 rounded-md text-xs font-medium transition-colors ${
                  mode === 'quality'
                    ? 'bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-50 shadow-sm'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                }`}
              >
                Quality %
              </button>
              <button
                type="button"
                onClick={() => setMode('target')}
                className={`py-2 px-3 rounded-md text-xs font-medium transition-colors ${
                  mode === 'target'
                    ? 'bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-50 shadow-sm'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                }`}
              >
                Target File Size
              </button>
            </div>
          </div>

          {mode === 'quality' ? (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-sm">
                <label htmlFor="photo-quality" className="font-medium text-zinc-800 dark:text-zinc-200">
                  Quality Level
                </label>
                <span className="font-mono tabular-nums text-zinc-900 dark:text-zinc-100 font-semibold">
                  {quality}%
                </span>
              </div>
              <input
                id="photo-quality"
                type="range"
                min={10}
                max={100}
                value={quality}
                onChange={(e) => setQuality(Number(e.target.value))}
                className="w-full accent-blue-600"
              />
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Recommended: 75%–85% for balanced web clarity and file reduction.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <span className="text-sm font-medium text-zinc-800 dark:text-zinc-200 block">
                Target Size Limit
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {TARGET_PRESETS.map((preset) => {
                  const active = !isCustomTarget && selectedPresetBytes === preset.bytes;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        setIsCustomTarget(false);
                        setSelectedPresetBytes(preset.bytes);
                      }}
                      className={`py-2 px-2.5 rounded-lg border text-xs font-mono tabular-nums font-medium transition-colors ${
                        active
                          ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/50 dark:text-blue-300'
                          : 'border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => setIsCustomTarget(true)}
                className={`w-full py-2 px-3 rounded-lg border text-xs font-medium text-left transition-colors ${
                  isCustomTarget
                    ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/50 dark:text-blue-300'
                    : 'border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800'
                }`}
              >
                Custom target size
              </button>

              {isCustomTarget && (
                <div className="flex items-center gap-2 min-w-0">
                  <input
                    type="number"
                    min={1}
                    max={50000}
                    value={customValue}
                    onChange={(e) => setCustomValue(e.target.value)}
                    aria-label="Custom target size value"
                    className="flex-1 min-w-0 w-full h-10 px-3 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm font-mono tabular-nums text-zinc-900 dark:text-zinc-100"
                  />
                  <div className="flex shrink-0 rounded-lg border border-zinc-300 dark:border-zinc-700 overflow-hidden">
                    {(['KB', 'MB'] as const).map((u) => (
                      <button
                        key={u}
                        type="button"
                        onClick={() => setCustomUnit(u)}
                        className={`h-10 px-3 text-xs font-semibold ${
                          customUnit === u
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
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                FolioPress iteratively adjusts quality and gently scales dimensions only if needed, warning you if severe quality loss would occur.
              </p>
            </div>
          )}

          <div className="space-y-2.5">
            <span className="text-sm font-medium text-zinc-800 dark:text-zinc-200 block">
              Output Format
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 gap-2">
              {FORMAT_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setFormat(opt.value)}
                  className={`py-2 px-3 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap ${
                    format === opt.value
                      ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950/50 dark:text-blue-300'
                      : 'border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={handleCompressAll}
            disabled={jobs.length === 0 || isCompressing}
            className="w-full h-11 rounded-lg bg-blue-600 hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-400 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50 transition-colors"
          >
            {isCompressing && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>
              {isCompressing ? 'Compressing...' : `Compress ${jobs.length || ''} ${jobs.length === 1 ? 'Image' : 'Images'}`}
            </span>
          </button>
        </aside>

        {/* Right Workspace */}
        <div className="lg:col-span-8 min-w-0 space-y-6">
          <DropZone
            accept="image/jpeg,image/png,image/webp,image/avif"
            multiple={true}
            compact={jobs.length > 0}
            title="Drop photos here to compress"
            subtitle="Supports batch JPG, PNG, WebP, and AVIF files"
            onFiles={handleAddFiles}
            secondaryAction={
              <button
                type="button"
                onClick={handleLoadSamples}
                className="h-10 px-4 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 whitespace-nowrap"
              >
                Load Sample Photos
              </button>
            }
          />

          {notice && (
            <div className="rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 text-sm text-amber-800 dark:text-amber-300 flex items-center gap-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{notice}</span>
            </div>
          )}

          {doneJobs.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4">
              <div>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">Batch Files</p>
                <p className="text-lg font-semibold font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
                  {doneJobs.length}
                </p>
              </div>
              <div>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">Original Total</p>
                <p className="text-lg font-semibold font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
                  {formatBytes(totals.orig).best}
                </p>
              </div>
              <div>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">Compressed Total</p>
                <p className="text-lg font-semibold font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
                  {formatBytes(totals.out).best}
                </p>
              </div>
              <div>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">Net Reduction</p>
                <p className="text-lg font-semibold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                  {totals.savings.label}
                </p>
              </div>
            </div>
          )}

          {/* Side-by-side Preview */}
          {selectedJob && (
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden">
              <div className="px-4 sm:px-5 py-3.5 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                    {selectedJob.file.name}
                  </p>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 font-mono tabular-nums break-words">
                    {selectedJob.originalWidth}×{selectedJob.originalHeight}px · {formatBytes(selectedJob.file.size).kb} ({formatBytes(selectedJob.file.size).mb})
                  </p>
                </div>
                {selectedJob.result && (
                  <button
                    type="button"
                    onClick={() =>
                      selectedJob.result &&
                      downloadBlob(selectedJob.result.blob, selectedJob.result.outputFileName)
                    }
                    className="h-9 px-3.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center gap-1.5 shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download {selectedJob.result.outputFormat}</span>
                  </button>
                )}
              </div>

              {selectedJob.result?.warning && (
                <div className="px-4 sm:px-5 py-2.5 bg-amber-50 dark:bg-amber-950/30 border-b border-amber-200 dark:border-amber-900 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{selectedJob.result.warning}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-zinc-200 dark:divide-zinc-800">
                <div className="p-4 space-y-2.5 min-w-0">
                  <div className="flex items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                    <span className="font-medium text-zinc-800 dark:text-zinc-200">Original</span>
                    <span className="font-mono tabular-nums">
                      {formatBytes(selectedJob.file.size).kb} · {formatBytes(selectedJob.file.size).mb}
                    </span>
                  </div>
                  <div className="checker-bg rounded-lg h-52 sm:h-64 flex items-center justify-center overflow-hidden border border-zinc-200 dark:border-zinc-800">
                    <img
                      src={selectedJob.originalUrl}
                      alt={`Original ${selectedJob.file.name}`}
                      className="max-h-full max-w-full object-contain"
                    />
                  </div>
                </div>

                <div className="p-4 space-y-2.5 min-w-0">
                  <div className="flex items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                    <span className="font-medium text-zinc-800 dark:text-zinc-200">
                      {selectedJob.result ? `Compressed (${selectedJob.result.outputFormat})` : 'Compressed Preview'}
                    </span>
                    {selectedJob.result && (
                      <span className="font-mono tabular-nums">
                        {formatBytes(selectedJob.result.blob.size).kb} · {formatBytes(selectedJob.result.blob.size).mb}
                      </span>
                    )}
                  </div>
                  <div className="checker-bg rounded-lg h-52 sm:h-64 flex items-center justify-center overflow-hidden border border-zinc-200 dark:border-zinc-800">
                    {selectedJob.status === 'processing' ? (
                      <div className="flex flex-col items-center gap-2 text-zinc-500">
                        <Loader2 className="w-6 h-6 animate-spin" />
                        <span className="text-xs">Compressing locally...</span>
                      </div>
                    ) : selectedJob.result ? (
                      <img
                        src={selectedJob.result.url}
                        alt={`Compressed ${selectedJob.file.name}`}
                        className="max-h-full max-w-full object-contain"
                      />
                    ) : (
                      <div className="flex flex-col items-center gap-2 text-zinc-400 text-xs">
                        <ImageIcon className="w-6 h-6" />
                        <span>Click Compress to generate preview</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Batch Queue Table */}
          {jobs.length > 0 && (
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden">
              <div className="px-5 py-3 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Queued Images ({jobs.length})
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    jobs.forEach((j) => {
                      URL.revokeObjectURL(j.originalUrl);
                      if (j.result?.url) URL.revokeObjectURL(j.result.url);
                    });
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
                  const savings = job.result
                    ? formatSavings(job.file.size, job.result.blob.size)
                    : null;
                  const active = selectedJob?.id === job.id;
                  return (
                    <div
                      key={job.id}
                      className={`px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-3 transition-colors ${
                        active ? 'bg-blue-50/50 dark:bg-blue-950/20' : 'hover:bg-zinc-50 dark:hover:bg-zinc-800/50'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedId(job.id)}
                        className="flex items-center gap-3 text-left min-w-0 flex-1"
                      >
                        <img
                          src={job.originalUrl}
                          alt={job.file.name}
                          className="w-10 h-10 rounded object-cover border border-zinc-200 dark:border-zinc-700 shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">
                            {job.file.name}
                          </p>
                          <p className="text-xs text-zinc-500 dark:text-zinc-400 font-mono tabular-nums">
                            {formatBytes(job.file.size).kb}
                            {job.result && (
                              <>
                                {' → '}
                                {formatBytes(job.result.blob.size).kb} ({savings?.label}) · {job.result.outputFormat}
                              </>
                            )}
                          </p>
                        </div>
                      </button>

                      <div className="flex items-center gap-2 shrink-0">
                        {job.status === 'done' && (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                        )}
                        {job.status === 'processing' && (
                          <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                        )}
                        {job.result && (
                          <button
                            type="button"
                            onClick={() =>
                              job.result && downloadBlob(job.result.blob, job.result.outputFileName)
                            }
                            aria-label={`Download ${job.file.name}`}
                            className="h-8 px-2.5 rounded-md border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 inline-flex items-center gap-1"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Save</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => removeJob(job.id)}
                          aria-label={`Remove ${job.file.name}`}
                          className="h-8 w-8 rounded-md text-zinc-400 hover:text-red-600 dark:hover:text-red-400 flex items-center justify-center"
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
