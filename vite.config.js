import { defineConfig } from 'vite';

// Relative base so the built site works from a GitHub Pages sub-path
// such as /Exam-PDF-Compressor/ without any server rewrites.
// Build output goes to docs/ so GitHub Pages can serve it from main + /docs.
export default defineConfig({
  base: './',
  build: {
    outDir: 'docs',
    emptyOutDir: true,
  },
});
