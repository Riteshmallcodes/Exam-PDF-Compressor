import './styles.css';
import { loadPdf, loadPdfBytes, compressPdf, renderPreview } from './lib/compressor.js';
import {
  PRESETS,
  MAX_PAGES,
  MAX_FILE_BYTES,
  formatBytes,
  validateTargetKb,
  outputName,
  savedPercent,
} from './lib/compressPlan.js';

const $ = (id) => document.getElementById(id);

const dropzone = $('dropzone');
const fileInput = $('fileInput');
const fileInfo = $('fileInfo');
const alreadyOk = $('alreadyOk');
const presetRow = $('presetRow');
const customKb = $('customKb');
const targetError = $('targetError');
const compressBtn = $('compressBtn');
const progressWrap = $('progressWrap');
const progressFill = $('progressFill');
const progressText = $('progressText');
const errorBox = $('errorBox');
const result = $('result');

let currentFile = null;
let currentDoc = null;
let resultDoc = null;
let previewPage = 1;
let previewToken = 0;
let selectedKb = 300;
let downloadUrl = null;

// --- target presets -------------------------------------------------------
for (const preset of PRESETS) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'preset';
  btn.textContent = preset.label;
  btn.dataset.kb = preset.kb;
  btn.addEventListener('click', () => {
    selectedKb = preset.kb;
    customKb.value = '';
    refreshTargetUi();
  });
  presetRow.appendChild(btn);
}

customKb.addEventListener('input', () => {
  if (customKb.value.trim() !== '') selectedKb = Number(customKb.value);
  refreshTargetUi();
});

function refreshTargetUi() {
  for (const btn of presetRow.children) {
    btn.classList.toggle('active', Number(btn.dataset.kb) === selectedKb && customKb.value.trim() === '');
  }
  const check = validateTargetKb(selectedKb);
  targetError.hidden = check.ok;
  if (!check.ok) targetError.textContent = check.error;
  compressBtn.disabled = !currentDoc || !check.ok;
  compressBtn.textContent = check.ok ? `Compress to under ${formatBytes(check.kb * 1024)}` : 'Compress PDF';
  refreshAlreadyOk();
}

function refreshAlreadyOk() {
  if (!currentFile) {
    alreadyOk.hidden = true;
    return;
  }
  const check = validateTargetKb(selectedKb);
  if (check.ok && currentFile.size <= check.kb * 1024) {
    alreadyOk.hidden = false;
    alreadyOk.textContent =
      `Good news — this PDF is already ${formatBytes(currentFile.size)}, under your ${formatBytes(check.kb * 1024)} limit. ` +
      'You can upload it as it is, or compress anyway for a smaller file.';
  } else {
    alreadyOk.hidden = true;
  }
}

// --- file handling --------------------------------------------------------
function showError(message) {
  errorBox.hidden = !message;
  errorBox.textContent = message || '';
}

async function showPreview(pageNumber) {
  if (!currentDoc) return;
  previewPage = Math.min(Math.max(1, pageNumber), currentDoc.numPages);
  const token = ++previewToken;
  $('previewLabel').textContent = `Page ${previewPage} of ${currentDoc.numPages}`;
  $('previewPrev').disabled = previewPage <= 1;
  $('previewNext').disabled = previewPage >= currentDoc.numPages;
  try {
    const url = await renderPreview(currentDoc, previewPage);
    if (token !== previewToken) return; // a newer page was asked for
    $('previewImg').src = url;
  } catch (err) {
    if (token === previewToken) console.error('Preview failed:', err);
  }
}

$('previewPrev').addEventListener('click', () => showPreview(previewPage - 1));
$('previewNext').addEventListener('click', () => showPreview(previewPage + 1));

async function acceptFile(file) {
  showError('');
  result.hidden = true;
  if (!file) return;
  if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') {
    showError('That is not a PDF file. Please choose a .pdf document.');
    return;
  }
  if (file.size === 0) {
    showError('This file is empty (0 bytes). Please choose the real PDF.');
    return;
  }
  if (file.size > MAX_FILE_BYTES) {
    showError(`This PDF is ${formatBytes(file.size)} — the limit here is 50 MB. Split it or scan at a lower setting first.`);
    return;
  }
  $('readingStatus').hidden = false;
  dropzone.hidden = true;
  try {
    const doc = await loadPdf(file);
    if (doc.numPages > MAX_PAGES) {
      await doc.destroy();
      showError(`This PDF has ${doc.numPages} pages — this tool handles up to ${MAX_PAGES} pages at a time. Split the file and compress each part.`);
      dropzone.hidden = false;
      return;
    }
    if (currentDoc) await currentDoc.destroy();
    currentFile = file;
    currentDoc = doc;
    $('fileName').textContent = file.name;
    $('fileMeta').textContent = `${formatBytes(file.size)} · ${doc.numPages} page${doc.numPages === 1 ? '' : 's'}`;
    fileInfo.hidden = false;
    refreshTargetUi();
    await showPreview(1);
  } catch (err) {
    dropzone.hidden = false;
    showError(err.message);
  } finally {
    $('readingStatus').hidden = true;
  }
}

dropzone.addEventListener('click', () => fileInput.click());
dropzone.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    fileInput.click();
  }
});
fileInput.addEventListener('change', () => acceptFile(fileInput.files[0]));

for (const event of ['dragover', 'dragenter']) {
  dropzone.addEventListener(event, (e) => {
    e.preventDefault();
    dropzone.classList.add('dragging');
  });
}
for (const event of ['dragleave', 'drop']) {
  dropzone.addEventListener(event, (e) => {
    e.preventDefault();
    dropzone.classList.remove('dragging');
  });
}
dropzone.addEventListener('drop', (e) => acceptFile(e.dataTransfer.files[0]));

function reset() {
  if (currentDoc) currentDoc.destroy();
  if (resultDoc) resultDoc.destroy();
  currentFile = null;
  currentDoc = null;
  resultDoc = null;
  previewToken += 1;
  $('previewImg').removeAttribute('src');
  $('resultPreviewImg').removeAttribute('src');
  fileInput.value = '';
  fileInfo.hidden = true;
  dropzone.hidden = false;
  result.hidden = true;
  showError('');
  if (downloadUrl) URL.revokeObjectURL(downloadUrl);
  downloadUrl = null;
  refreshTargetUi();
}
$('changeFile').addEventListener('click', reset);
$('againBtn').addEventListener('click', reset);

// --- compression ----------------------------------------------------------
compressBtn.addEventListener('click', async () => {
  const check = validateTargetKb(selectedKb);
  if (!currentDoc || !check.ok) return;
  showError('');
  result.hidden = true;
  compressBtn.disabled = true;
  $('previewPrev').disabled = true;
  $('previewNext').disabled = true;
  progressWrap.hidden = false;
  progressFill.style.width = '0%';
  progressText.textContent = 'Reading pages…';

  try {
    const out = await compressPdf(currentDoc, check.kb, (done, total, pass) => {
      progressFill.style.width = `${Math.round((done / total) * 100)}%`;
      progressText.textContent =
        pass > 1
          ? `Still above the limit — tightening further, page ${done} of ${total}…`
          : `Compressing page ${done} of ${total}…`;
    });

    if (downloadUrl) URL.revokeObjectURL(downloadUrl);
    downloadUrl = URL.createObjectURL(new Blob([out.bytes], { type: 'application/pdf' }));
    const downloadBtn = $('downloadBtn');
    downloadBtn.href = downloadUrl;
    downloadBtn.download = outputName(currentFile.name, check.kb);

    $('resultTitle').textContent = out.hitTarget
      ? `Done — under ${formatBytes(check.kb * 1024)} ✓`
      : 'Smallest we could make it';
    $('sizeBefore').textContent = formatBytes(currentFile.size);
    $('sizeAfter').textContent = formatBytes(out.sizeBytes);
    $('sizeSaved').textContent = `${savedPercent(currentFile.size, out.sizeBytes)}%`;
    $('resultNote').textContent = out.hitTarget
      ? 'Open the PDF once and check every page is clearly readable before uploading it to the form.'
      : `This scan is dense, so even the smallest readable version is ${formatBytes(out.sizeBytes)}, above your ${formatBytes(check.kb * 1024)} limit. ` +
        'Try a slightly higher limit, fewer pages per file, or re-scan in black-and-white at 200 DPI.';
    // Show the compressed first page so readability can be checked
    // before downloading. A preview failure must not hide the result.
    try {
      if (resultDoc) await resultDoc.destroy();
      resultDoc = await loadPdfBytes(out.bytes);
      $('resultPreviewImg').src = await renderPreview(resultDoc, 1);
    } catch (err) {
      console.error('Result preview failed:', err);
      $('resultPreviewImg').removeAttribute('src');
    }
    result.hidden = false;
    result.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  } catch (err) {
    showError(`Compression failed: ${err.message}`);
  } finally {
    progressWrap.hidden = true;
    if (currentDoc) {
      $('previewPrev').disabled = previewPage <= 1;
      $('previewNext').disabled = previewPage >= currentDoc.numPages;
    }
    refreshTargetUi();
  }
});

refreshTargetUi();
