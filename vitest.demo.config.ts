import { defineConfig } from 'vitest/config';

// `npm run demo` runs the reproducible life-cycle demonstration and prints its report.
export default defineConfig({
  test: { include: ['tests/demo/**/*.demo.ts'], environment: 'node', testTimeout: 300000 },
});
