import { stripExtension } from './format';

export type ImageOutputFormat = 'original' | 'image/jpeg' | 'image/png' | 'image/webp' | 'image/avif';

export interface CompressImageOptions {
  quality: number; // 1..100
  format: ImageOutputFormat;
  targetBytes: number | null; // null = quality mode
}

export interface CompressedImageResult {
  blob: Blob;
  url: string;
  width: number;
  height: number;
  outputFormat: string;
  extension: string;
  outputFileName: string;
  usedQuality: number;
  usedScale: number;
  warning: string | null;
}

export function resolveTargetMime(fileType: string, format: ImageOutputFormat): string {
  if (format !== 'original') return format;
  if (
    fileType === 'image/jpeg' ||
    fileType === 'image/png' ||
    fileType === 'image/webp' ||
    fileType === 'image/avif'
  ) {
    return fileType;
  }
  return 'image/jpeg';
}

export function mimeToExtension(mime: string): string {
  switch (mime) {
    case 'image/png':
      return 'png';
    case 'image/webp':
      return 'webp';
    case 'image/avif':
      return 'avif';
    default:
      return 'jpg';
  }
}

export function mimeToLabel(mime: string): string {
  switch (mime) {
    case 'image/png':
      return 'PNG';
    case 'image/webp':
      return 'WebP';
    case 'image/avif':
      return 'AVIF';
    default:
      return 'JPG';
  }
}

export async function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode image file'));
    img.src = src;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Browser failed to encode image'));
          return;
        }
        resolve(blob);
      },
      mime,
      quality
    );
  });
}

export async function compressImageFile(
  file: File,
  options: CompressImageOptions
): Promise<CompressedImageResult> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(objectUrl);
    const origW = img.naturalWidth || img.width;
    const origH = img.naturalHeight || img.height;

    const requestedMime = resolveTargetMime(file.type, options.format);
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');

    const drawScaled = (scale: number, mime: string) => {
      const w = Math.max(1, Math.round(origW * scale));
      const h = Math.max(1, Math.round(origH * scale));
      canvas.width = w;
      canvas.height = h;
      ctx.clearRect(0, 0, w, h);
      if (mime === 'image/jpeg') {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
      }
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, w, h);
      return { w, h };
    };

    let warning: string | null = null;
    let finalBlob: Blob;
    let usedQuality = options.quality / 100;
    let usedScale = 1;
    let finalW = origW;
    let finalH = origH;

    // Probe format support (some browsers silently fall back to image/png for unsupported image/avif)
    drawScaled(1, requestedMime);
    const probeBlob = await canvasToBlob(canvas, requestedMime, usedQuality);
    const actualMime = probeBlob.type || requestedMime;
    if (requestedMime === 'image/avif' && actualMime !== 'image/avif') {
      warning = `This browser does not support native AVIF encoding; exported as ${mimeToLabel(actualMime)} instead.`;
    }

    if (options.targetBytes === null) {
      finalBlob = probeBlob;
    } else {
      const target = options.targetBytes;
      if (actualMime === 'image/png') {
        // PNG is lossless; quality argument is ignored by Canvas, so downscaling is the only lever
        finalBlob = probeBlob;
        if (finalBlob.size > target) {
          const scales = [0.85, 0.7, 0.55, 0.4, 0.28];
          for (const s of scales) {
            const dims = drawScaled(s, actualMime);
            const candidate = await canvasToBlob(canvas, actualMime, 1);
            finalBlob = candidate;
            usedScale = s;
            finalW = dims.w;
            finalH = dims.h;
            if (candidate.size <= target) break;
          }
          if (finalBlob.size > target) {
            warning =
              'PNG is lossless and could not reach this target size even after downscaling. Switch format to WebP or JPG for smaller file sizes.';
          } else {
            warning = `PNG is lossless; dimensions were scaled to ${Math.round(usedScale * 100)}% (${finalW}x${finalH}) to meet the target size.`;
          }
        }
      } else {
        // Lossy binary search on quality first (0.95 down to 0.12)
        let lo = 0.12;
        let hi = 0.95;
        let bestBlob = probeBlob;
        let bestQ = usedQuality;

        if (probeBlob.size > target) {
          bestBlob = await canvasToBlob(canvas, actualMime, lo);
          bestQ = lo;

          if (bestBlob.size <= target) {
            for (let i = 0; i < 8; i++) {
              const mid = (lo + hi) / 2;
              const candidate = await canvasToBlob(canvas, actualMime, mid);
              if (candidate.size <= target) {
                bestBlob = candidate;
                bestQ = mid;
                lo = mid;
              } else {
                hi = mid;
              }
            }
          } else {
            // Even at 12% quality, file exceeds target -> progressive gentle downscale
            const scales = [0.82, 0.65, 0.5, 0.35];
            for (const s of scales) {
              const dims = drawScaled(s, actualMime);
              let sLo = 0.12;
              let sHi = 0.85;
              const lowCandidate = await canvasToBlob(canvas, actualMime, sLo);
              bestBlob = lowCandidate;
              bestQ = sLo;
              usedScale = s;
              finalW = dims.w;
              finalH = dims.h;

              if (lowCandidate.size <= target) {
                for (let i = 0; i < 6; i++) {
                  const mid = (sLo + sHi) / 2;
                  const candidate = await canvasToBlob(canvas, actualMime, mid);
                  if (candidate.size <= target) {
                    bestBlob = candidate;
                    bestQ = mid;
                    sLo = mid;
                  } else {
                    sHi = mid;
                  }
                }
                break;
              }
            }
            if (bestBlob.size > target) {
              warning =
                'Target file size cannot be reached without severe visual degradation. Output was clamped to preserve basic legibility.';
            } else {
              warning = `Reached target by reducing resolution to ${finalW}x${finalH} and ${Math.round(bestQ * 100)}% quality.`;
            }
          }
        } else {
          // If original probe at user quality is already smaller than target, keep high quality up to target
          if (probeBlob.size < target * 0.85) {
            const highCandidate = await canvasToBlob(canvas, actualMime, 0.92);
            if (highCandidate.size <= target) {
              bestBlob = highCandidate;
              bestQ = 0.92;
            }
          }
        }

        finalBlob = bestBlob;
        usedQuality = bestQ;
      }
    }

    const ext = mimeToExtension(finalBlob.type || actualMime);
    const outUrl = URL.createObjectURL(finalBlob);
    return {
      blob: finalBlob,
      url: outUrl,
      width: finalW,
      height: finalH,
      outputFormat: mimeToLabel(finalBlob.type || actualMime),
      extension: ext,
      outputFileName: `${stripExtension(file.name)}-compressed.${ext}`,
      usedQuality: Math.round(usedQuality * 100),
      usedScale,
      warning,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
