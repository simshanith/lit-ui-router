import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { bundleEntry, bundlers, PRODUCTION_DEFINE } from '@tools/bundle-probe';
import type { StateDeclaration } from '@uirouter/core';

// The README's sticky-states sample, bundled with the alias it documents, on the built package.

const packageDir = fileURLToPath(new URL('..', import.meta.url));

const [, sample] = /^### Sticky states$[^]*?^```ts$\n([^]*?)^```$/m.exec(
  readFileSync(path.join(packageDir, 'README.md'), 'utf8'),
)!;

// Inside the package, so its imports resolve as an app's do.
const dir = mkdtempSync(path.join(packageDir, 'node_modules', '.sticky-'));

after(() => rmSync(dir, { recursive: true, force: true }));

interface Sample {
  readonly kept: string[];
  readonly afterExit: StateDeclaration[];
}

for (const bundler of bundlers) {
  describe(`README sticky-states sample (${bundler})`, () => {
    it('runs on compat alone, with none of core bundled', async () => {
      const file = path.join(dir, `${bundler}.ts`);

      writeFileSync(
        file,
        `${sample}
export const kept = sticky.inactives().map(({ name }) => name);
await sticky.exitSticky('inbox');
export const afterExit = sticky.inactives();
`,
      );

      const { entry, inputs } = await bundleEntry(file, bundler, {
        define: PRODUCTION_DEFINE,
        alias: {
          from: packageDir,
          packages: { '@uirouter/core': 'ui-router-runtime/compat' },
        },
      });

      assert.deepEqual(
        inputs.filter((input) => input.includes('@uirouter/core/')),
        [],
      );

      const output = path.join(dir, `${bundler}.mjs`);
      writeFileSync(output, entry.code);

      // SAFETY: the lines added to the sample export both.
      const { kept, afterExit } = (await import(
        pathToFileURL(output).href
      )) as Sample;

      assert.deepEqual(kept, ['inbox']);
      assert.deepEqual(afterExit, []);
    });
  });
}
