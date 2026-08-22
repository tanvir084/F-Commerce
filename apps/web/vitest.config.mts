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
    // Server components and pure helpers — no DOM needed yet. Add
    // environment: 'jsdom' when a test first renders an interactive component.
    environment: 'node',
    include: ['**/*.spec.{ts,tsx}'],
    exclude: ['node_modules/**', '.next/**', '.next-verify/**'],
  },
});
