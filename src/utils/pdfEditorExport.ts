import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';

export interface PdfSourceDoc {
  id: string;
  name: string;
  bytes: Uint8Array;
}

export interface PdfPageItem {
  id: string;
  sourceDocId: string; // '__blank__' for inserted blank pages
  sourcePageIndex: number; // 0-based in sourceDoc
  rotation: 0 | 90 | 180 | 270;
  selected: boolean;
  blankWidth?: number;
  blankHeight?: number;
}

export type PdfFontFamily = 'helvetica' | 'times' | 'courier';

export type PdfAnnotation =
  | {
      id: string;
      pageId: string;
      type: 'text';
      x: number; // 0..1 from left
      y: number; // 0..1 from top
      text: string;
      fontSize: number;
      color: string;
      bold: boolean;
      italic?: boolean;
      fontFamily?: PdfFontFamily;
      bgColor?: string;
    }
  | {
      id: string;
      pageId: string;
      type: 'image' | 'signature';
      x: number;
      y: number;
      w: number;
      h: number;
      dataUrl: string;
    }
  | {
      id: string;
      pageId: string;
      type: 'highlight';
      x: number;
      y: number;
      w: number;
      h: number;
      color: string;
    }
  | {
      id: string;
      pageId: string;
      type: 'shape';
      kind: 'rect' | 'circle' | 'line' | 'arrow';
      x: number;
      y: number;
      w: number;
      h: number;
      color: string;
      strokeWidth: number;
      filled?: boolean;
      fillColor?: string;
      opacity?: number;
    }
  | {
      id: string;
      pageId: string;
      type: 'freehand';
      points: Array<{ x: number; y: number }>; // normalized 0..1
      color: string;
      strokeWidth: number;
    }
  | {
      id: string;
      pageId: string;
      type: 'note';
      x: number;
      y: number;
      text: string;
      color: string;
    }
  | {
      id: string;
      pageId: string;
      type: 'stamp';
      x: number;
      y: number;
      w: number;
      h: number;
      label: string;
      color: string;
    };

export interface PageNumberConfig {
  enabled: boolean;
  position: 'bottom-center' | 'bottom-right' | 'bottom-left' | 'top-right';
  format: 'page-of-total' | 'number-only';
}

export interface WatermarkConfig {
  enabled: boolean;
  text: string;
  color: string;
  opacity: number; // 0.05..0.6
  fontSize: number; // 24..80
}

function hexToRgb(hex: string) {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const num = parseInt(full || '000000', 16);
  const r = ((num >> 16) & 255) / 255;
  const g = ((num >> 8) & 255) / 255;
  const b = (num & 255) / 255;
  return rgb(r, g, b);
}

async function dataUrlToUint8Array(dataUrl: string): Promise<{ bytes: Uint8Array; isPng: boolean }> {
  const isPng = dataUrl.startsWith('data:image/png');
  const res = await fetch(dataUrl);
  const buf = await res.arrayBuffer();
  return { bytes: new Uint8Array(buf), isPng };
}

export async function compileEditedPdf(
  sources: PdfSourceDoc[],
  pages: PdfPageItem[],
  annotations: PdfAnnotation[],
  pageNumbers: PageNumberConfig,
  watermark?: WatermarkConfig
): Promise<Uint8Array> {
  const outDoc = await PDFDocument.create();

  const fonts = {
    helvetica: {
      regular: await outDoc.embedFont(StandardFonts.Helvetica),
      bold: await outDoc.embedFont(StandardFonts.HelveticaBold),
      italic: await outDoc.embedFont(StandardFonts.HelveticaOblique),
      boldItalic: await outDoc.embedFont(StandardFonts.HelveticaBoldOblique),
    },
    times: {
      regular: await outDoc.embedFont(StandardFonts.TimesRoman),
      bold: await outDoc.embedFont(StandardFonts.TimesRomanBold),
      italic: await outDoc.embedFont(StandardFonts.TimesRomanItalic),
      boldItalic: await outDoc.embedFont(StandardFonts.TimesRomanBoldItalic),
    },
    courier: {
      regular: await outDoc.embedFont(StandardFonts.Courier),
      bold: await outDoc.embedFont(StandardFonts.CourierBold),
      italic: await outDoc.embedFont(StandardFonts.CourierOblique),
      boldItalic: await outDoc.embedFont(StandardFonts.CourierBoldOblique),
    },
  };

  const pickFont = (family: PdfFontFamily = 'helvetica', bold = false, italic = false) => {
    const group = fonts[family] || fonts.helvetica;
    if (bold && italic) return group.boldItalic;
    if (bold) return group.bold;
    if (italic) return group.italic;
    return group.regular;
  };

  const loadedSources = new Map<string, PDFDocument>();
  for (const s of sources) {
    loadedSources.set(s.id, await PDFDocument.load(s.bytes, { ignoreEncryption: true }));
  }

  const totalOutPages = pages.length;

  for (let idx = 0; idx < pages.length; idx++) {
    const pItem = pages[idx];
    let copiedPage;
    if (pItem.sourceDocId === '__blank__') {
      copiedPage = outDoc.addPage([pItem.blankWidth || 595.28, pItem.blankHeight || 841.89]);
      if (pItem.rotation !== 0) {
        copiedPage.setRotation(degrees(pItem.rotation));
      }
    } else {
      const srcDoc = loadedSources.get(pItem.sourceDocId);
      if (!srcDoc) continue;
      const [copied] = await outDoc.copyPages(srcDoc, [pItem.sourcePageIndex]);
      const existingAngle = copied.getRotation().angle;
      const finalExistingAngle = (existingAngle + pItem.rotation) % 360;
      if (pItem.rotation !== 0) {
        copied.setRotation(degrees(finalExistingAngle));
      }
      copiedPage = outDoc.addPage(copied);
    }

    const finalAngle = ((copiedPage.getRotation().angle % 360) + 360) % 360;
    const { width, height } = copiedPage.getSize();
    const pageAnnots = annotations.filter((a) => a.pageId === pItem.id);

    const toPdfPoint = (nx: number, ny: number) => {
      if (finalAngle === 90) {
        return { x: ny * width, y: nx * height };
      }
      if (finalAngle === 180) {
        return { x: (1 - nx) * width, y: ny * height };
      }
      if (finalAngle === 270) {
        return { x: (1 - ny) * width, y: (1 - nx) * height };
      }
      return { x: nx * width, y: (1 - ny) * height };
    };

    const visualW = finalAngle === 90 || finalAngle === 270 ? height : width;
    const visualH = finalAngle === 90 || finalAngle === 270 ? width : height;

    // Optional diagonal watermark across all pages
    if (watermark?.enabled && watermark.text.trim()) {
      const wmText = watermark.text.trim();
      const wmFont = fonts.helvetica.bold;
      const wmSize = Math.max(18, Math.min(96, watermark.fontSize));
      const wmWidth = wmFont.widthOfTextAtSize(wmText, wmSize);
      const center = toPdfPoint(0.5, 0.5);
      const angleRad = ((finalAngle + 35) * Math.PI) / 180;
      copiedPage.drawText(wmText, {
        x: center.x - (wmWidth / 2) * Math.cos(angleRad) + (wmSize * 0.35) * Math.sin(angleRad),
        y: center.y - (wmWidth / 2) * Math.sin(angleRad) - (wmSize * 0.35) * Math.cos(angleRad),
        size: wmSize,
        font: wmFont,
        color: hexToRgb(watermark.color),
        opacity: Math.max(0.05, Math.min(0.7, watermark.opacity)),
        rotate: degrees(finalAngle + 35),
      });
    }

    for (const ann of pageAnnots) {
      if (ann.type === 'highlight') {
        const p1 = toPdfPoint(ann.x, ann.y + ann.h);
        const p2 = toPdfPoint(ann.x + ann.w, ann.y);
        const rx = Math.min(p1.x, p2.x);
        const ry = Math.min(p1.y, p2.y);
        const rw = Math.abs(p2.x - p1.x);
        const rh = Math.abs(p2.y - p1.y);
        copiedPage.drawRectangle({
          x: rx,
          y: ry,
          width: rw,
          height: rh,
          color: hexToRgb(ann.color),
          opacity: 0.35,
        });
      } else if (ann.type === 'shape') {
        const color = hexToRgb(ann.color);
        const shapeOpacity = ann.opacity ?? 1;
        if (ann.kind === 'rect') {
          const p1 = toPdfPoint(ann.x, ann.y + ann.h);
          const p2 = toPdfPoint(ann.x + ann.w, ann.y);
          copiedPage.drawRectangle({
            x: Math.min(p1.x, p2.x),
            y: Math.min(p1.y, p2.y),
            width: Math.abs(p2.x - p1.x),
            height: Math.abs(p2.y - p1.y),
            borderColor: ann.filled ? undefined : color,
            borderWidth: ann.filled ? 0 : ann.strokeWidth,
            color: ann.filled ? hexToRgb(ann.fillColor || ann.color) : undefined,
            opacity: shapeOpacity,
          });
        } else if (ann.kind === 'circle') {
          const center = toPdfPoint(ann.x + ann.w / 2, ann.y + ann.h / 2);
          const edge = toPdfPoint(ann.x + ann.w, ann.y + ann.h / 2);
          const top = toPdfPoint(ann.x + ann.w / 2, ann.y);
          copiedPage.drawEllipse({
            x: center.x,
            y: center.y,
            xScale: Math.max(4, Math.abs(edge.x - center.x)),
            yScale: Math.max(4, Math.abs(top.y - center.y)),
            borderColor: ann.filled ? undefined : color,
            borderWidth: ann.filled ? 0 : ann.strokeWidth,
            color: ann.filled ? hexToRgb(ann.fillColor || ann.color) : undefined,
            opacity: shapeOpacity,
          });
        } else {
          const start = toPdfPoint(ann.x, ann.y);
          const end = toPdfPoint(ann.x + ann.w, ann.y + ann.h);
          copiedPage.drawLine({
            start,
            end,
            color,
            thickness: ann.strokeWidth,
            opacity: shapeOpacity,
          });
          if (ann.kind === 'arrow') {
            const angle = Math.atan2(end.y - start.y, end.x - start.x);
            const headLen = Math.max(10, ann.strokeWidth * 4);
            copiedPage.drawLine({
              start: end,
              end: {
                x: end.x - headLen * Math.cos(angle - Math.PI / 6),
                y: end.y - headLen * Math.sin(angle - Math.PI / 6),
              },
              color,
              thickness: ann.strokeWidth,
              opacity: shapeOpacity,
            });
            copiedPage.drawLine({
              start: end,
              end: {
                x: end.x - headLen * Math.cos(angle + Math.PI / 6),
                y: end.y - headLen * Math.sin(angle + Math.PI / 6),
              },
              color,
              thickness: ann.strokeWidth,
              opacity: shapeOpacity,
            });
          }
        }
      } else if (ann.type === 'freehand' && ann.points.length > 1) {
        const color = hexToRgb(ann.color);
        for (let i = 1; i < ann.points.length; i++) {
          const prev = toPdfPoint(ann.points[i - 1].x, ann.points[i - 1].y);
          const curr = toPdfPoint(ann.points[i].x, ann.points[i].y);
          copiedPage.drawLine({
            start: prev,
            end: curr,
            color,
            thickness: ann.strokeWidth,
          });
        }
      } else if (ann.type === 'image' || ann.type === 'signature') {
        const { bytes, isPng } = await dataUrlToUint8Array(ann.dataUrl);
        const embedded = isPng ? await outDoc.embedPng(bytes) : await outDoc.embedJpg(bytes);
        const p1 = toPdfPoint(ann.x, ann.y + ann.h);
        const p2 = toPdfPoint(ann.x + ann.w, ann.y);
        const rw = Math.abs(p2.x - p1.x);
        const rh = Math.abs(p2.y - p1.y);
        copiedPage.drawImage(embedded, {
          x: Math.min(p1.x, p2.x),
          y: Math.min(p1.y, p2.y),
          width: rw,
          height: rh,
          rotate: degrees(finalAngle),
        });
      } else if (ann.type === 'text') {
        const pt = toPdfPoint(ann.x, ann.y);
        const font = pickFont(ann.fontFamily, ann.bold, ann.italic);
        const lines = (ann.text || '').split('\n');
        const lineHeight = ann.fontSize * 1.25;
        const rotRad = (finalAngle * Math.PI) / 180;
        // Shift down from top-left anchor along rotated downward vector so baseline aligns with DOM preview
        const downOffset = ann.fontSize * 0.88;
        const baseX = pt.x + downOffset * Math.sin(rotRad);
        const baseY = pt.y - downOffset * Math.cos(rotRad);

        if (ann.bgColor) {
          const maxLineW = Math.max(...lines.map((l) => font.widthOfTextAtSize(l || ' ', ann.fontSize)), 24);
          const boxH = Math.max(ann.fontSize * 1.35, lines.length * lineHeight + 6);
          copiedPage.drawRectangle({
            x: baseX - 4,
            y: baseY - (lines.length - 1) * lineHeight - 4,
            width: maxLineW + 8,
            height: boxH,
            color: hexToRgb(ann.bgColor),
          });
        }
        lines.forEach((line, lineIdx) => {
          const lineOffset = lineIdx * lineHeight;
          copiedPage.drawText(line, {
            x: baseX + lineOffset * Math.sin(rotRad),
            y: baseY - lineOffset * Math.cos(rotRad),
            size: ann.fontSize,
            font,
            color: hexToRgb(ann.color),
            rotate: degrees(finalAngle),
          });
        });
      } else if (ann.type === 'stamp') {
        const p1 = toPdfPoint(ann.x, ann.y + ann.h);
        const p2 = toPdfPoint(ann.x + ann.w, ann.y);
        const rx = Math.min(p1.x, p2.x);
        const ry = Math.min(p1.y, p2.y);
        const rw = Math.abs(p2.x - p1.x);
        const rh = Math.abs(p2.y - p1.y);
        const color = hexToRgb(ann.color);

        copiedPage.drawRectangle({
          x: rx,
          y: ry,
          width: rw,
          height: rh,
          borderColor: color,
          borderWidth: 2,
          color,
          opacity: 0.08,
        });
        copiedPage.drawRectangle({
          x: rx,
          y: ry,
          width: rw,
          height: rh,
          borderColor: color,
          borderWidth: 2,
          opacity: 0.9,
        });

        const label = ann.label.toUpperCase();
        const font = fonts.helvetica.bold;
        let size = Math.max(8, Math.min(18, rh * 0.52));
        let textW = font.widthOfTextAtSize(label, size);
        while (textW > rw - 10 && size > 6) {
          size -= 1;
          textW = font.widthOfTextAtSize(label, size);
        }
        copiedPage.drawText(label, {
          x: rx + (rw - textW) / 2,
          y: ry + (rh - size * 0.72) / 2,
          size,
          font,
          color,
        });
      } else if (ann.type === 'note') {
        const pt = toPdfPoint(ann.x, ann.y);
        const noteW = Math.min(180, visualW * 0.35);
        const noteH = 54;
        copiedPage.drawRectangle({
          x: Math.min(width - noteW - 10, Math.max(10, pt.x)),
          y: Math.max(10, pt.y - noteH),
          width: noteW,
          height: noteH,
          color: hexToRgb(ann.color),
          borderColor: rgb(0.7, 0.58, 0.1),
          borderWidth: 1,
          opacity: 0.92,
        });
        copiedPage.drawText(ann.text.slice(0, 140), {
          x: Math.min(width - noteW - 10, Math.max(10, pt.x)) + 8,
          y: Math.max(10, pt.y - noteH) + noteH - 16,
          size: 9,
          font: fonts.helvetica.regular,
          color: rgb(0.12, 0.12, 0.14),
          maxWidth: noteW - 16,
          lineHeight: 11,
        });
      }
    }

    if (pageNumbers.enabled) {
      const label =
        pageNumbers.format === 'page-of-total'
          ? `Page ${idx + 1} of ${totalOutPages}`
          : `${idx + 1}`;
      const size = 10;
      const textW = fonts.helvetica.regular.widthOfTextAtSize(label, size);
      let nx = 0.5;
      let ny = 0.96;
      if (pageNumbers.position === 'bottom-left') {
        nx = 0.08;
        ny = 0.96;
      } else if (pageNumbers.position === 'bottom-right') {
        nx = 0.92;
        ny = 0.96;
      } else if (pageNumbers.position === 'top-right') {
        nx = 0.92;
        ny = 0.04;
      }
      const pt = toPdfPoint(nx, ny);
      const offsetX =
        pageNumbers.position === 'bottom-center'
          ? -textW / 2
          : pageNumbers.position.includes('right')
            ? -textW
            : 0;
      copiedPage.drawText(label, {
        x: Math.max(16, Math.min(width - textW - 16, pt.x + offsetX)),
        y: Math.max(14, Math.min(height - 16, pt.y)),
        size,
        font: fonts.helvetica.regular,
        color: rgb(0.3, 0.32, 0.38),
      });
    }

    void visualH;
  }

  const outBytes = await outDoc.save({ useObjectStreams: true });
  return new Uint8Array(outBytes);
}
