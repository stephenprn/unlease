import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: ['core', 'design', 'notes', 'contacts', 'calendar', 'pages', 'clock', 'radar', 'tasks', 'sport'].map(name => ({ find: `@unlease/${name}`, replacement: fileURLToPath(new URL(`../packages/${name}/src`, import.meta.url)) })),
  },
  test: {
    include: ['test/**/*.test.ts'],
    environment: 'node',
    setupFiles: ['test/setup.ts'],
    testTimeout: 20_000,
    // `npm run test:coverage -w server`: what the tests run of the server's own code.
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      reporter: ['text-summary', 'json-summary'],
      reportsDirectory: 'coverage',
    },
  },
});
