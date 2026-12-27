// Pure planning logic for the PDF compressor.
// No DOM, no PDF libraries here, so every function is unit-testable in Node.

export const PRESETS = [
  { label: 'Under 100 KB', kb: 100 },
  { label: 'Under 200 KB', kb: 200 },
  { label: 'Under 300 KB', kb: 300 },
  { label: 'Under 500 KB', kb: 500 },
  { label: 'Under 1 MB', kb: 1024 },
];

export const MIN_TARGET_KB = 20;
export const MAX_TARGET_KB = 10240;
export const MAX_PAGES = 30;
export const MAX_FILE_BYTES = 50 * 1024 * 1024;

// Render widths (px) tried from sharpest to smallest. A page only drops to
// a narrower width when even the lowest JPEG quality cannot fit its budget.
export const RENDER_WIDTHS = [1750, 1500, 1250, 1000, 800, 620, 480, 380];

export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`;
  const mb = kb / 1024;
  return `${mb < 10 ? mb.toFixed(2) : mb.toFixed(1)} MB`;
}

export function validateTargetKb(kb) {
  if (!Number.isFinite(kb)) return { ok: false, error: 'Enter a target size in KB.' };
  if (kb < MIN_TARGET_KB) {
    return { ok: false, error: `Target is too small — use at least ${MIN_TARGET_KB} KB, below that pages become unreadable.` };
  }
  if (kb > MAX_TARGET_KB) {
    return { ok: false, error: `Target is too large — use at most ${MAX_TARGET_KB} KB (10 MB).` };
  }
  return { ok: true, kb: Math.round(kb) };
}

// Bytes each page may use. Keeps a safety margin under the target and
// reserves room for the PDF structure around each embedded image.
export function perPageBudgetBytes(targetKb, pages, factor = 1) {
  const targetBytes = targetKb * 1024 * factor;
  const usable = targetBytes * 0.96 - pages * 900;
  return Math.max(4000, Math.floor(usable / Math.max(1, pages)));
}

// Sharpest sensible starting width for a per-page budget, so small targets
// do not waste time rendering huge pages that will be thrown away.
export function startWidthForBudget(budgetBytes) {
  if (budgetBytes >= 250 * 1024) return 1750;
  if (budgetBytes >= 120 * 1024) return 1500;
  if (budgetBytes >= 60 * 1024) return 1250;
  if (budgetBytes >= 30 * 1024) return 1000;
  if (budgetBytes >= 15 * 1024) return 800;
  return 620;
}

// After a pass that still misses the target, how much tighter the next
// pass should aim. Returns null when the target is already met.
export function nextFactor(currentFactor, actualBytes, targetKb) {
  const targetBytes = targetKb * 1024;
  if (actualBytes <= targetBytes) return null;
  const tightened = currentFactor * (targetBytes / actualBytes) * 0.97;
  return Math.max(0.12, tightened);
}

export function outputName(originalName, targetKb) {
  const base = String(originalName || 'document')
    .replace(/\.pdf$/i, '')
    .replace(/[^\w\- ]+/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 60) || 'document';
  return `${base}-under-${Math.round(targetKb)}kb.pdf`;
}

export function savedPercent(originalBytes, newBytes) {
  if (!originalBytes || originalBytes <= 0) return 0;
  return Math.max(0, Math.round((1 - newBytes / originalBytes) * 100));
}
