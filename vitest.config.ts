import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    testTimeout: 60_000,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      // Canvas, WebGL and DOM wiring are exercised by the Playwright tests in e2e/.
      exclude: ['src/main.ts', 'src/worker.ts', 'src/ui/**', 'src/render/**'],
      thresholds: { lines: 90, functions: 90, branches: 80, statements: 90 },
    },
  },
});
