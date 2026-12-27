import { defineConfig } from 'vite';

// Relative base so the built site works from a GitHub Pages sub-path
// such as /Exam-PDF-Compressor/ without any server rewrites.
// Build output goes to docs/ so GitHub Pages can serve it from main + /docs.
//
// The PDF.js worker is imported with Vite's ?worker syntax in
// src/lib/compressor.js. Force the emitted worker chunk to a plain .js
// filename: the previous build emitted pdf.worker.min-<hash>.mjs, that
// file was missed when the site was published, the worker 404'd on
// GitHub Pages and every PDF failed with a misleading "damaged" error.
export default defineConfig({
  base: './',
  build: {
    outDir: 'docs',
    emptyOutDir: true,
  },
  worker: {
    format: 'es',
    rollupOptions: {
      output: {
        entryFileNames: 'assets/[name]-[hash].js',
      },
    },
  },
});
