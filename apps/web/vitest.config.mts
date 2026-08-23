import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  resolve: {
    // Mirrors the "@/*" path alias in tsconfig.json.
    alias: { '@': fileURLToPath(new URL('.', import.meta.url)) },
  },
  test: {
    // jsdom: the cart lives in localStorage, and its tests exercise the
    // real storage API rather than a hand-rolled stub.
    environment: 'jsdom',
    include: ['**/*.spec.{ts,tsx}'],
    exclude: ['node_modules/**', '.next/**', '.next-verify/**'],
  },
});
