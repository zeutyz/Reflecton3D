import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../..');

export default defineConfig({
  root: __dirname,
  base: './',
  publicDir: path.resolve(repoRoot, 'public'),
  plugins: [react(), tailwindcss()],
  server: {
    port: 5178,
    strictPort: false,
  },
  preview: {
    port: 4188,
    strictPort: false,
  },
  build: {
    outDir: path.resolve(repoRoot, 'dist-parity-site'),
    emptyOutDir: true,
  },
});
