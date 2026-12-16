/** The shared packages' tests. Each program runs its own (web and server with Vitest, each phone app with Jest). */
import { fileURLToPath } from 'node:url';

import { defineConfig } from 'vitest/config';

const alias = ['core', 'design', 'notes', 'contacts', 'calendar', 'pages', 'clock', 'radar', 'tasks', 'sport'].map(name => ({ find: `@unlease/${name}`, replacement: fileURLToPath(new URL(`./packages/${name}/src`, import.meta.url)) }));

export default defineConfig({
  resolve: { alias },
  test: {
    include: ['packages/*/src/**/__tests__/**/*.test.ts'],
    environment: 'node',
    globals: true,
    setupFiles: ['vitest.setup.ts'],
    // Some tests are heavy on purpose (thousands of placements, pictures drawn pixel by pixel): room on a busy runner.
    testTimeout: 20_000,
  },
});
