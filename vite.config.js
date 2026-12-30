import { defineConfig } from 'vite';
import { cpSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

/** The 30 MB BECETTI asset library is served as-is (never bundled by rollup). */
function copyAssets() {
  return {
    name: 'becetti-copy-assets',
    apply: 'build',
    closeBundle() {
      const from = resolve(process.cwd(), 'Assets');
      const to = resolve(process.cwd(), 'dist/Assets');
      if (existsSync(from)) cpSync(from, to, { recursive: true });
    },
  };
}

export default defineConfig({
  root: '.',
  publicDir: false,
  plugins: [copyAssets()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: false,
    allowedHosts: true,
    fs: { allow: ['.'] },
  },
  preview: { host: '0.0.0.0', port: 4173, allowedHosts: true },
  build: {
    outDir: 'dist',
    target: 'es2020',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 2000,
    rollupOptions: { output: { manualChunks: { three: ['three'] } } },
  },
});
