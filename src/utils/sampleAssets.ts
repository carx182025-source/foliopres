import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

export const HERO_STUDIO_IMAGE = '/src/assets/images/hero_studio_workspace_1795843313373.jpg';
export const SAMPLE_COASTAL_IMAGE = '/src/assets/images/sample_coastal_architecture_1795843312645.jpg';
export const SAMPLE_STILLLIFE_IMAGE = '/src/assets/images/sample_editorial_stilllife_1795843314029.jpg';

export async function fetchImageAsFile(url: string, filename: string): Promise<File> {
  const res = await fetch(url);
  if (!res.ok) throw new Error('Failed to load sample image');
  const blob = await res.blob();
  return new File([blob], filename, { type: blob.type || 'image/jpeg' });
}

export async function createSamplePdfFile(): Promise<File> {
  const pdfDoc = await PDFDocument.create();
  const helveticaBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const helvetica = await pdfDoc.embedFont(StandardFonts.Helvetica);

  // Page 1: Architecture Brief Cover with embedded sample coastal photo if available
  const page1 = pdfDoc.addPage([595.28, 841.89]);
  page1.drawRectangle({
    x: 42,
    y: 42,
    width: 511,
    height: 757,
    borderColor: rgb(0.84, 0.86, 0.9),
    borderWidth: 1,
  });
  page1.drawText('FOLIOPRESS STUDIO BRIEF', {
    x: 64,
    y: 750,
    size: 11,
    font: helveticaBold,
    color: rgb(0.15, 0.39, 0.92),
  });
  page1.drawText('Coastal Pavilion Production Specification', {
    x: 64,
    y: 716,
    size: 22,
    font: helveticaBold,
    color: rgb(0.09, 0.1, 0.12),
  });
  page1.drawText(
    'Sample multi-page PDF generated locally in your browser for testing compression, annotation, signatures, rotation, and extraction.',
    {
      x: 64,
      y: 682,
      size: 11,
      font: helvetica,
      color: rgb(0.35, 0.37, 0.42),
      maxWidth: 460,
      lineHeight: 16,
    }
  );

  try {
    const imgRes = await fetch(SAMPLE_COASTAL_IMAGE);
    if (imgRes.ok) {
      const imgBytes = await imgRes.arrayBuffer();
      const embedded = await pdfDoc.embedJpg(imgBytes);
      const dims = embedded.scaleToFit(467, 320);
      page1.drawImage(embedded, {
        x: 64,
        y: 330,
        width: dims.width,
        height: dims.height,
      });
    }
  } catch {
    // Fallback vector block if image fetch fails
    page1.drawRectangle({
      x: 64,
      y: 350,
      width: 467,
      height: 280,
      color: rgb(0.94, 0.95, 0.97),
    });
  }

  page1.drawText('Document Reference: FP-2026-01   |   Classification: Sample Spec', {
    x: 64,
    y: 72,
    size: 9,
    font: helvetica,
    color: rgb(0.45, 0.47, 0.52),
  });

  // Page 2: Schedule & Sign-Off Sheet
  const page2 = pdfDoc.addPage([595.28, 841.89]);
  page2.drawText('02. Print & Digital Deliverable Schedule', {
    x: 64,
    y: 760,
    size: 18,
    font: helveticaBold,
    color: rgb(0.09, 0.1, 0.12),
  });
  const rows = [
    ['Asset Group', 'Target Format', 'Max Size', 'Status'],
    ['Hero Photography', 'WebP / 90%', '250 KB', 'Ready for review'],
    ['Editorial Spreads', 'PDF/X-4', '2.0 MB', 'Pending signature'],
    ['Thumbnails', 'AVIF / 80%', '65 KB', 'Approved'],
  ];
  rows.forEach((row, rIdx) => {
    const y = 700 - rIdx * 34;
    if (rIdx === 0) {
      page2.drawRectangle({ x: 64, y: y - 8, width: 467, height: 26, color: rgb(0.95, 0.96, 0.98) });
    }
    const xs = [72, 210, 330, 420];
    row.forEach((cell, cIdx) => {
      page2.drawText(cell, {
        x: xs[cIdx],
        y,
        size: 10.5,
        font: rIdx === 0 ? helveticaBold : helvetica,
        color: rgb(0.15, 0.16, 0.2),
      });
    });
  });

  page2.drawText('Reviewer Sign-off:', {
    x: 64,
    y: 440,
    size: 12,
    font: helveticaBold,
    color: rgb(0.15, 0.16, 0.2),
  });
  page2.drawRectangle({
    x: 64,
    y: 350,
    width: 240,
    height: 74,
    borderColor: rgb(0.75, 0.78, 0.84),
    borderWidth: 1,
  });
  page2.drawText('Place signature or sticky note here', {
    x: 78,
    y: 382,
    size: 9.5,
    font: helvetica,
    color: rgb(0.55, 0.58, 0.64),
  });

  // Page 3: Appendix Notes
  const page3 = pdfDoc.addPage([595.28, 841.89]);
  page3.drawText('03. Appendix & Local Processing Notes', {
    x: 64,
    y: 760,
    size: 18,
    font: helveticaBold,
    color: rgb(0.09, 0.1, 0.12),
  });
  page3.drawText(
    'Use FolioPress PDF Editor to reorder pages, rotate spreads, highlight key clauses, draw annotations, or extract individual pages into a standalone PDF.',
    {
      x: 64,
      y: 715,
      size: 11,
      font: helvetica,
      color: rgb(0.32, 0.34, 0.4),
      maxWidth: 460,
      lineHeight: 17,
    }
  );

  const bytes = await pdfDoc.save();
  return new File([new Uint8Array(bytes)], 'FolioPress-Sample-Brief.pdf', {
    type: 'application/pdf',
  });
}
