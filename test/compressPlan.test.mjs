import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  formatBytes,
  validateTargetKb,
  perPageBudgetBytes,
  startWidthForBudget,
  nextFactor,
  outputName,
  savedPercent,
  RENDER_WIDTHS,
  isPdfBytes,
  pdfErrorMessage,
} from '../src/lib/compressPlan.js';

test('formatBytes handles B, KB and MB', () => {
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(1536), '1.5 KB');
  assert.equal(formatBytes(300 * 1024), '300 KB');
  assert.equal(formatBytes(2.5 * 1024 * 1024), '2.50 MB');
  assert.equal(formatBytes(-1), '—');
  assert.equal(formatBytes(NaN), '—');
});

test('validateTargetKb accepts presets and rejects extremes', () => {
  assert.deepEqual(validateTargetKb(300), { ok: true, kb: 300 });
  assert.equal(validateTargetKb(19).ok, false);
  assert.equal(validateTargetKb(20000).ok, false);
  assert.equal(validateTargetKb(NaN).ok, false);
  assert.equal(validateTargetKb(20).ok, true);
});

test('perPageBudgetBytes splits the target and stays under it', () => {
  const budget = perPageBudgetBytes(300, 3);
  assert.ok(budget * 3 < 300 * 1024, 'pages together stay below target');
  assert.ok(budget > 80 * 1024, 'budget is still usable');
  // A tighter factor shrinks the budget.
  assert.ok(perPageBudgetBytes(300, 3, 0.8) < budget);
  // Tiny targets never go below the floor.
  assert.equal(perPageBudgetBytes(20, 30), 4000);
});

test('startWidthForBudget picks sharper pages for bigger budgets', () => {
  assert.equal(startWidthForBudget(300 * 1024), 1750);
  assert.equal(startWidthForBudget(90 * 1024), 1250);
  assert.equal(startWidthForBudget(10 * 1024), 620);
  assert.ok(RENDER_WIDTHS.includes(startWidthForBudget(45 * 1024)));
});

test('nextFactor is null when the target is met, tighter when missed', () => {
  assert.equal(nextFactor(1, 250 * 1024, 300), null);
  const f = nextFactor(1, 400 * 1024, 300);
  assert.ok(f < 0.75 && f > 0.6, `factor ${f} should aim well below 1`);
  // Never collapses to zero, however bad the miss.
  assert.equal(nextFactor(0.2, 100 * 1024 * 1024, 100), 0.12);
});

test('outputName is safe and clear', () => {
  assert.equal(outputName('Marksheet 2026.PDF', 300), 'Marksheet-2026-under-300kb.pdf');
  assert.equal(outputName('a/b\\c:d.pdf', 100), 'abcd-under-100kb.pdf');
  assert.equal(outputName('', 200), 'document-under-200kb.pdf');
  assert.equal(outputName('.pdf', 200), 'document-under-200kb.pdf');
});

test('savedPercent reports the reduction', () => {
  assert.equal(savedPercent(1000, 250), 75);
  assert.equal(savedPercent(1000, 1000), 0);
  assert.equal(savedPercent(0, 100), 0);
  assert.equal(savedPercent(1000, 1200), 0);
});

test('isPdfBytes recognises real PDFs and rejects renamed files', () => {
  const enc = new TextEncoder();
  assert.equal(isPdfBytes(enc.encode('%PDF-1.7\n...')), true);
  assert.equal(isPdfBytes(enc.encode('junkjunk%PDF-1.4')), true);
  assert.equal(isPdfBytes(enc.encode('PK\x03\x04 zip data')), false);
  assert.equal(isPdfBytes(new Uint8Array(0)), false);
  assert.equal(isPdfBytes(null), false);
});

test('pdfErrorMessage names the real cause, not always "damaged"', () => {
  assert.match(pdfErrorMessage({ name: 'PasswordException' }), /password-protected/);
  assert.match(pdfErrorMessage({ name: 'InvalidPDFException' }), /damaged or incomplete/);
  // Regression: a missing PDF.js worker file on the live site used to be
  // reported as a damaged PDF. It must now point at the reader itself.
  const workerMsg = pdfErrorMessage(new Error('Setting up fake worker failed: worker 404'));
  assert.match(workerMsg, /reader inside this tool could not start/);
  assert.doesNotMatch(workerMsg, /damaged/);
  assert.match(pdfErrorMessage(new Error('boom')), /Error: boom/);
});
