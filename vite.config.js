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
  // the optional post chain is imported lazily at run time; pre-bundling it keeps
  // the dev server from re-optimising (and reloading) the first time a run starts
  optimizeDeps: {
    include: [
      'three/examples/jsm/postprocessing/EffectComposer.js',
      'three/examples/jsm/postprocessing/RenderPass.js',
      'three/examples/jsm/postprocessing/UnrealBloomPass.js',
      'three/examples/jsm/postprocessing/OutputPass.js',
      'three/examples/jsm/postprocessing/SMAAPass.js',
    ],
  },
  build: {
    outDir: 'dist',
    target: 'es2020',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 2000,
    rollupOptions: { output: { manualChunks: { three: ['three'] } } },
  },
});
