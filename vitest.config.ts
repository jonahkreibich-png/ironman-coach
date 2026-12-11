import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/unit/**/*.test.ts', 'server/test/**/*.test.ts'],
    // Bound CPU-heavy simulations so workers can report progress without RPC starvation.
    // Auftrag 51: der Pflichtlauf (scripts/pflichtlauf.mjs) setzt VITEST_WORKERS passend zu den Kernen; sonst wie bisher 2.
    maxWorkers: Number(process.env.VITEST_WORKERS || 2),
    environment: 'node',
    setupFiles: ['./tests/setup.ts'],
    testTimeout: 60000
  }
});
