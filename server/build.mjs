// Bundles the server and the shared packages into one ESM file.
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

const here = (path) => fileURLToPath(new URL(path, import.meta.url));

// The server, and the shell's `unlease users …` (`src/cli.ts`).
for (const [entry, out] of [
  ['src/main.ts', 'dist/server.mjs'],
  ['src/cli.ts', 'dist/cli.mjs'],
]) await build({
  entryPoints: [here(entry)],
  outfile: here(out),
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'esm',
  // sharp loads a native addon for the running platform, so it stays in node_modules.
  external: ['sharp'],
  alias: { '@unlease/core': here('../packages/core/src'), '@unlease/design': here('../packages/design/src'), '@unlease/notes': here('../packages/notes/src'), '@unlease/contacts': here('../packages/contacts/src'), '@unlease/calendar': here('../packages/calendar/src'), '@unlease/pages': here('../packages/pages/src'), '@unlease/clock': here('../packages/clock/src'), '@unlease/radar': here('../packages/radar/src'), '@unlease/tasks': here('../packages/tasks/src'), '@unlease/sport': here('../packages/sport/src') },
  sourcemap: true,
  legalComments: 'none',
  logLevel: 'info',
});
