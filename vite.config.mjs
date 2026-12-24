import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Dev keeps a strict CSP too. Vite's inline refresh preamble and style tags
// carry this nonce, so neither 'unsafe-inline' nor 'unsafe-eval' is needed.
const DEV_NONCE = 'pos-dev';
const DEV_PORT = 5173;
const DEV_CSP = [
  "default-src 'self'",
  `script-src 'self' 'nonce-${DEV_NONCE}'`,
  `style-src 'self' 'nonce-${DEV_NONCE}'`,
  "img-src 'self' data: app:",
  `connect-src 'self' ws://localhost:${DEV_PORT}`,
  "object-src 'none'",
  "base-uri 'none'",
].join('; ');

export default defineConfig(({ command }) => ({
  root: 'src/renderer',
  plugins: [react()],
  html: command === 'serve' ? { cspNonce: DEV_NONCE } : {},
  server: {
    port: DEV_PORT,
    strictPort: true,
    headers: { 'Content-Security-Policy': DEV_CSP },
    fs: { allow: ['..'] },
  },
  build: {
    outDir: '../../dist/renderer',
    emptyOutDir: true,
    target: 'chrome140',
    assetsInlineLimit: 0,
    modulePreload: { polyfill: false },
  },
}));
