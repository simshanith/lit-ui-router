// @vitest-environment node
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  bundleEntry,
  bundlers,
  DEVELOPMENT_DEFINE,
  PRODUCTION_DEFINE,
} from '@tools/bundle-probe';
import { describe, expect, it } from 'vitest';

const packageDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..',
);

const scratchRoot = path.join(packageDir, 'node_modules/.runtime-probe');

const bundleFixture = async (
  source: string,
  bundler: (typeof bundlers)[number],
  define: Record<string, string>,
) => {
  mkdirSync(scratchRoot, { recursive: true });
  const dir = mkdtempSync(path.join(scratchRoot, 'runtime-probe-'));
  const entry = path.join(dir, 'app.ts');

  try {
    writeFileSync(entry, source, 'utf8');

    return await bundleEntry(entry, bundler, {
      minify: true,
      external: ['lit', 'signal-polyfill', '@oxc-project/runtime'],
      define,
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

const emits = [
  { emit: 'dist', define: PRODUCTION_DEFINE },
  { emit: 'dist/development', define: DEVELOPMENT_DEFINE },
];

describe.each(emits)(
  'the $emit emit in a lit-ui-router/runtime app',
  ({ emit, define }) => {
    it.each(bundlers)(
      'bundles zero @uirouter/core modules (%s)',
      async (bundler) => {
        const result = await bundleFixture(
          `
            export { UIRouterLit } from 'lit-ui-router/runtime/pure';
            export { RouterSignalController } from ${JSON.stringify(path.join(packageDir, emit, 'index.js'))};
          `,
          bundler,
          define,
        );

        const coreInputs = result.inputs.filter((id) =>
          id.includes('@uirouter/core'),
        );

        const coreExternals = result.chunks.flatMap((chunk) =>
          chunk.externalImports.filter((spec) =>
            spec.startsWith('@uirouter/core'),
          ),
        );

        expect(coreInputs).toEqual([]);
        expect(coreExternals).toEqual([]);
        expect(
          result.inputs.filter((id) =>
            id.endsWith(`${emit}/router-signal-controller.js`),
          ),
        ).toHaveLength(1);
        expect(result.warnings).toEqual([]);
      },
    );
  },
);
