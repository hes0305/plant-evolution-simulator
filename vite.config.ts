import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { offlineCache } from './build/offlineCache';

// Relative base so the production build also works when opened from a sub-path.
export default defineConfig({
  base: './',
  plugins: [react(), offlineCache()],
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    testTimeout: 240000,
    hookTimeout: 300000,
  },
});
