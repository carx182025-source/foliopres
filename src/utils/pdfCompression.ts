import { PDFDocument } from 'pdf-lib';
import { renderPdfPageToCanvas } from './pdfSetup';
import { stripExtension } from './format';

export type PdfCompressionPreset = 'low' | 'medium' | 'high' | 'custom';

export interface PdfCompressOptions {
  preset: PdfCompressionPreset;
  dpi: number; // 72..300
  quality: number; // 10..100
  grayscale: boolean;
  targetBytes: number | null;
}

export interface PdfCompressResult {
  bytes: Uint8Array;
  blob: Blob;
  pageCount: number;
  outputFileName: string;
  warning: string | null;
  usedDpi: number;
  usedQuality: number;
}

function canvasToJpegBytes(canvas: HTMLCanvasElement, quality: number): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      async (blob) => {
        if (!blob) {
          reject(new Error('Failed to encode PDF page raster'));
          return;
        }
        const buf = await blob.arrayBuffer();
        resolve(new Uint8Array(buf));
      },
      'image/jpeg',
      quality
    );
  });
}

async function buildRasterizedPdf(
  sourceBytes: Uint8Array,
  dpi: number,
  quality: number,
  grayscale: boolean,
  onProgress?: (page: number, total: number) => void
): Promise<{ bytes: Uint8Array; pageCount: number }> {
  const srcDoc = await PDFDocument.load(sourceBytes, { ignoreEncryption: true });
  const pageCount = srcDoc.getPageCount();
  const outDoc = await PDFDocument.create();
  const scale = dpi / 72;

  for (let i = 0; i < pageCount; i++) {
    onProgress?.(i + 1, pageCount);
    const srcPage = srcDoc.getPage(i);
    const { width: ptWidth, height: ptHeight } = srcPage.getSize();
    const rendered = await renderPdfPageToCanvas(sourceBytes, i + 1, scale, grayscale);
    const jpgBytes = await canvasToJpegBytes(rendered.canvas, quality);
    const embeddedImg = await outDoc.embedJpg(jpgBytes);

    const outPage = outDoc.addPage([ptWidth, ptHeight]);
    outPage.drawImage(embeddedImg, {
      x: 0,
      y: 0,
      width: ptWidth,
      height: ptHeight,
    });
  }

  const bytes = await outDoc.save({ useObjectStreams: true });
  return { bytes: new Uint8Array(bytes), pageCount };
}

export async function compressPdfBytes(
  sourceBytes: Uint8Array,
  originalName: string,
  options: PdfCompressOptions,
  onProgress?: (page: number, total: number) => void
): Promise<PdfCompressResult> {
  let warning: string | null = null;

  if (options.preset === 'low') {
    // Structural lossless re-save with object stream compression & stripped unused objects
    const srcDoc = await PDFDocument.load(sourceBytes, { ignoreEncryption: true });
    const pageCount = srcDoc.getPageCount();
    const outDoc = await PDFDocument.create();
    const indices = srcDoc.getPageIndices();
    const copied = await outDoc.copyPages(srcDoc, indices);
    copied.forEach((p, idx) => {
      onProgress?.(idx + 1, pageCount);
      outDoc.addPage(p);
    });
    const saved = await outDoc.save({ useObjectStreams: true, addDefaultPage: false });
    const resultBytes = new Uint8Array(saved);
    if (resultBytes.byteLength >= sourceBytes.byteLength) {
      warning =
        'This PDF is already tightly packed structurally. Try Medium or High compression for greater size reduction.';
    }
    return {
      bytes: resultBytes,
      blob: new Blob([resultBytes.slice()], { type: 'application/pdf' }),
      pageCount,
      outputFileName: `${stripExtension(originalName)}-compressed.pdf`,
      warning,
      usedDpi: 0,
      usedQuality: 100,
    };
  }

  let dpi = options.preset === 'medium' ? 120 : options.preset === 'high' ? 85 : options.dpi;
  let quality =
    options.preset === 'medium'
      ? 0.72
      : options.preset === 'high'
        ? 0.45
        : Math.max(0.1, Math.min(1, options.quality / 100));
  const grayscale = options.preset === 'custom' ? options.grayscale : false;

  let attempt = await buildRasterizedPdf(sourceBytes, dpi, quality, grayscale, onProgress);

  if (options.preset === 'custom' && options.targetBytes && attempt.bytes.byteLength > options.targetBytes) {
    const target = options.targetBytes;
    const steps: Array<{ d: number; q: number }> = [
      { d: dpi, q: Math.min(quality, 0.5) },
      { d: Math.min(dpi, 110), q: 0.38 },
      { d: Math.min(dpi, 90), q: 0.28 },
      { d: 72, q: 0.22 },
    ];
    for (const step of steps) {
      dpi = step.d;
      quality = step.q;
      attempt = await buildRasterizedPdf(sourceBytes, dpi, quality, grayscale, onProgress);
      if (attempt.bytes.byteLength <= target) break;
    }
    if (attempt.bytes.byteLength > target) {
      warning =
        'Target file size could not be reached without making document text unreadable. Output was clamped at 72 DPI.';
    } else {
      warning = `Calibrated output to ${dpi} DPI at ${Math.round(quality * 100)}% quality to meet target size.`;
    }
  } else if (attempt.bytes.byteLength >= sourceBytes.byteLength) {
    warning =
      'Input PDF was already minimal; rasterizing at these settings did not shrink the file further. Try lowering DPI or Quality.';
  }

  return {
    bytes: attempt.bytes,
    blob: new Blob([attempt.bytes.slice()], { type: 'application/pdf' }),
    pageCount: attempt.pageCount,
    outputFileName: `${stripExtension(originalName)}-compressed.pdf`,
    warning,
    usedDpi: dpi,
    usedQuality: Math.round(quality * 100),
  };
}
