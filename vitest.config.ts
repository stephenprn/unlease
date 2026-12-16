/** The shared packages' tests. Each program runs its own (web and server with Vitest, each phone app with Jest). */
import { fileURLToPath } from 'node:url';

import { defineConfig } from 'vitest/config';

/** `npm run test:coverage`: the same tests, instrumented; timings mean nothing then (`inject('coverage')`). */
const coverage = process.argv.some(arg => arg === '--coverage' || arg.startsWith('--coverage.enabled'));

declare module 'vitest' {
  export interface ProvidedContext {
    coverage: boolean;
  }
}

const alias = ['core', 'design', 'notes', 'contacts', 'calendar', 'pages', 'clock', 'radar', 'tasks', 'sport'].map(name => ({ find: `@unlease/${name}`, replacement: fileURLToPath(new URL(`./packages/${name}/src`, import.meta.url)) }));

export default defineConfig({
  resolve: { alias },
  test: {
    include: ['packages/*/src/**/__tests__/**/*.test.ts'],
    environment: 'node',
    globals: true,
    setupFiles: ['vitest.setup.ts'],
    // Some tests are heavy on purpose (thousands of placements, pictures drawn pixel by pixel): room on a busy
    // runner, and more again when coverage instruments every loop.
    testTimeout: coverage ? 60_000 : 20_000,
    provide: { coverage },
    coverage: {
      provider: 'v8',
      include: ['packages/*/src/**/*.ts'],
      // Tests, dictionaries and generated data are not code that runs.
      exclude: ['**/__tests__/**', '**/i18n/fr/**', 'packages/design/src/glyphs.ts', 'packages/design/src/advances.ts'],
      reporter: ['text-summary', 'json-summary'],
      reportsDirectory: 'coverage/packages',
    },
  },
});
