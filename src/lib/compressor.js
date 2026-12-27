// Browser-side PDF compression.
//
// How it works: each page is rendered with PDF.js, re-encoded as a JPEG
// sized to fit its share of the target, and the pages are rebuilt into a
// new PDF with pdf-lib. This is made for scanned documents (marksheets,
// certificates, ID copies) — the kind exam portals ask for under 100–300 KB.
// Because pages become images, selectable text and search are lost; the UI
// says so plainly before the user downloads anything.

import * as pdfjsLib from 'pdfjs-dist';
// ?worker makes Vite bundle the PDF.js worker as part of the build and
// hand us a Worker constructor, so there is no separate worker URL to get
// wrong on a GitHub Pages sub-path. vite.config.js forces the emitted
// chunk to a .js filename (a .mjs worker file was once missed at publish
// time, 404'd live, and every PDF failed to open).
import PdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?worker';
import { PDFDocument } from 'pdf-lib';
import {
  RENDER_WIDTHS,
  perPageBudgetBytes,
  startWidthForBudget,
  nextFactor,
  isPdfBytes,
  pdfErrorMessage,
} from './compressPlan.js';

pdfjsLib.GlobalWorkerOptions.workerPort = new PdfWorker();

export async function loadPdf(file) {
  const data = new Uint8Array(await file.arrayBuffer());
  return loadPdfBytes(data);
}

export async function loadPdfBytes(bytes) {
  if (!bytes || bytes.length === 0) {
    throw new Error('This file is empty (0 bytes). Please choose the real PDF.');
  }
  if (!isPdfBytes(bytes)) {
    throw new Error('This is not a PDF file — its contents are not PDF data, whatever the name says. Please choose a .pdf document.');
  }
  try {
    // Copy: PDF.js may detach the buffer it is given, and the caller may
    // still need its own bytes (e.g. the compressed result for download).
    return await pdfjsLib.getDocument({ data: bytes.slice() }).promise;
  } catch (err) {
    console.error('PDF load failed:', err);
    throw new Error(pdfErrorMessage(err));
  }
}

// Render one page as a preview image (data URL) at a readable width.
export async function renderPreview(doc, pageNumber, widthPx = 1000) {
  const page = await doc.getPage(pageNumber);
  const { canvas } = await renderPage(page, widthPx);
  return canvas.toDataURL('image/jpeg', 0.88);
}

function canvasToJpegBytes(canvas, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      async (blob) => {
        if (!blob) return reject(new Error('Page image encoding failed.'));
        resolve(new Uint8Array(await blob.arrayBuffer()));
      },
      'image/jpeg',
      quality,
    );
  });
}

async function renderPage(page, widthPx) {
  const viewport = page.getViewport({ scale: 1 });
  const scale = widthPx / viewport.width;
  const scaled = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(scaled.width));
  canvas.height = Math.max(1, Math.round(scaled.height));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport: scaled }).promise;
  return { canvas, pageWidthPt: viewport.width, pageHeightPt: viewport.height };
}

// Encode one page to fit its byte budget: highest JPEG quality that fits,
// dropping to a narrower render width only when quality alone is not enough.
async function encodePage(page, budgetBytes) {
  const startWidth = startWidthForBudget(budgetBytes);
  const widths = RENDER_WIDTHS.filter((w) => w <= startWidth);
  let smallest = null;

  for (const width of widths) {
    const { canvas, pageWidthPt, pageHeightPt } = await renderPage(page, width);

    const lowest = await canvasToJpegBytes(canvas, 0.22);
    if (!smallest || lowest.length < smallest.bytes.length) {
      smallest = { bytes: lowest, pageWidthPt, pageHeightPt };
    }
    if (lowest.length > budgetBytes) continue; // need a narrower page

    // Binary-search the best quality that still fits the budget.
    let lo = 0.22;
    let hi = 0.92;
    let best = lowest;
    for (let i = 0; i < 6; i += 1) {
      const mid = (lo + hi) / 2;
      const candidate = await canvasToJpegBytes(canvas, mid);
      if (candidate.length <= budgetBytes) {
        best = candidate;
        lo = mid;
      } else {
        hi = mid;
      }
    }
    return { bytes: best, pageWidthPt, pageHeightPt, fitBudget: true };
  }

  // Even the narrowest, lowest-quality page is over budget (very dense
  // scan, very small target). Return the smallest we could make; the
  // caller reports honestly that the target was missed.
  return { ...smallest, fitBudget: false };
}

async function buildPdf(pages) {
  const out = await PDFDocument.create();
  for (const p of pages) {
    const image = await out.embedJpg(p.bytes);
    const page = out.addPage([p.pageWidthPt, p.pageHeightPt]);
    page.drawImage(image, { x: 0, y: 0, width: p.pageWidthPt, height: p.pageHeightPt });
  }
  return out.save({ useObjectStreams: true });
}

// Compress a loaded PDF document toward targetKb.
// onProgress(donePages, totalPages, pass) is called as pages finish.
export async function compressPdf(doc, targetKb, onProgress = () => {}) {
  const totalPages = doc.numPages;
  let factor = 1;
  let result = null;

  for (let pass = 1; pass <= 3; pass += 1) {
    const budget = perPageBudgetBytes(targetKb, totalPages, factor);
    const pages = [];
    for (let n = 1; n <= totalPages; n += 1) {
      const page = await doc.getPage(n);
      pages.push(await encodePage(page, budget));
      onProgress(n, totalPages, pass);
    }
    const bytes = await buildPdf(pages);
    result = { bytes, sizeBytes: bytes.length, passes: pass, hitTarget: bytes.length <= targetKb * 1024 };
    const tightened = nextFactor(factor, bytes.length, targetKb);
    if (tightened === null) break;
    factor = tightened;
  }

  return result;
}
