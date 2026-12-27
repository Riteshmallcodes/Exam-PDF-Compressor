# Exam PDF Compressor

**Live tool:** https://riteshmallcodes.github.io/Exam-PDF-Compressor/

Shrink a scanned PDF — marksheet, certificate, caste/income certificate, ID copy — under the exact KB limit an Indian exam form demands: under 100 KB, 200 KB, 300 KB, 500 KB or 1 MB, or any custom limit.

Every application season, lakhs of candidates hit the same wall at the upload step: *"PDF size should not exceed 300 KB"* — while the scan from the cyber café is 4 MB. This tool fixes that in three clicks, without uploading your documents to anyone's server.

## Features

- **Page preview** — see the uploaded PDF page by page before compressing, and the compressed first page after, so readability can be checked before downloading
- **Target-size presets** for common form limits (100 / 200 / 300 / 500 KB, 1 MB) plus a custom KB limit
- **Hits the target, honestly** — each page gets its share of the budget and is encoded at the highest quality that fits; if a dense scan truly cannot reach a tiny limit, the tool says so instead of pretending
- **Already under the limit?** It tells you, so you can upload the original as it is
- **Clear before/after sizes** with the percentage saved, and a clean download name like `marksheet-under-300kb.pdf`
- **100% private** — everything runs in your browser. No upload, no server, no tracking
- **Mobile friendly** — drag-and-drop or tap to choose, responsive layout

## How it works

1. Each page is rendered with [PDF.js](https://mozilla.github.io/pdf.js/) at a width matched to its size budget.
2. The page is JPEG-encoded with a binary search on quality, so it lands as sharp as possible inside its share of the target. If quality alone is not enough, the render width steps down.
3. Pages are rebuilt into a new PDF with [pdf-lib](https://pdf-lib.js.org/). If the result still misses the target, another pass aims tighter automatically (up to three passes).

## Honest limitations

- Pages are rebuilt as images, so **selectable text and search are lost**. This tool is made for scanned documents; for a text PDF you need to keep searchable, use a different compressor.
- A very small target on a dense scan can blur small print — always open the result and check every page is readable before submitting.
- Password-protected PDFs are not supported. Remove the password first.
- Up to 30 pages and 50 MB per file, so a phone browser does not run out of memory.

## Run it

```bash
npm install
npm run dev      # local development server
npm run build    # production build in docs/ (GitHub Pages: main + /docs)
npm test         # unit tests for the compression planning logic (Node)
```

## Project structure

```
index.html               page markup
src/
  main.js                UI state and wiring
  styles.css             responsive design
  lib/compressPlan.js    pure, unit-tested planning logic (budgets, presets, names)
  lib/compressor.js      PDF.js rendering + JPEG fitting + pdf-lib rebuild
test/
  compressPlan.test.mjs  Node tests for the planning logic
docs/                    built site served by GitHub Pages
```

## Tech

- Vanilla JavaScript + Vite — no framework, small codebase
- PDF.js for rendering, pdf-lib for rebuilding, Canvas API for JPEG encoding
- No backend, no uploads, no tracking

---

Built by [Ritesh Kumar Mall](https://github.com/Riteshmallcodes) — small tools that solve real problems.
