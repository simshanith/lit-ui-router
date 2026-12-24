// The run half alone: modules a loader would have produced, already on disk, with no Vite.
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import type { TestContext } from 'node:test';
import { pathToFileURL } from 'node:url';

import { runPrerenderModules } from '../src/prerender-run.ts';

const RESULT = `{ pages: [], rules: [], delegated: [], warnings: [] }`;

// Runs the sources in order as built files; the last is the entry.
const run = async (t: TestContext, sources: readonly string[]) => {
  const outDir = await mkdtemp(path.join(tmpdir(), 'ui-router-server-run-'));
  t.after(() => rm(outDir, { recursive: true, force: true }));

  const modules = await Promise.all(
    sources.map(async (source, index) => {
      const file = path.join(outDir, `${String(index)}.mjs`);
      await writeFile(file, source);

      return pathToFileURL(file).href;
    }),
  );

  const result = await runPrerenderModules(
    { modules },
    { entry: 'the-entry', outDir, base: '/solar', shellHtml: 'shell' },
  );

  return { outDir, result };
};

describe('runPrerenderModules', () => {
  it("imports the modules in order and returns what the last one's default export returns", async (t) => {
    const { outDir, result } = await run(t, [
      `globalThis.loaded = ['first'];`,
      `globalThis.loaded.push('second');`,
      `export default async ({ outDir, base, shellHtml, write }) => {
        await write(outDir + '/nested/out.txt', [...loaded, base, shellHtml].join(' '));
        return { ...${RESULT}, delegated: ['/api'] };
      };`,
    ]);

    assert.equal(
      await readFile(path.join(outDir, 'nested/out.txt'), 'utf8'),
      'first second /solar shell',
    );
    assert.deepEqual(result, {
      pages: [],
      rules: [],
      delegated: ['/api'],
      warnings: [],
    });
    assert.ok(!('loaded' in globalThis));
  });

  it("calls the last module only, whatever the others' default exports", async (t) => {
    const { result } = await run(t, [
      `export default () => { throw new Error('a preload was called'); };`,
      `export default () => (${RESULT});`,
    ]);

    assert.deepEqual(result.pages, []);
  });

  it('rejects when the last module has no default export function', async (t) => {
    await assert.rejects(
      run(t, [`export default () => (${RESULT});`, `export const other = 1;`]),
      {
        message:
          "serverRouterPlugin: prerender failed: prerender entry 'the-entry' has no default export function",
      },
    );
  });

  it('rejects with the error a module throws as the cause', async (t) => {
    await assert.rejects(
      run(t, [`throw new TypeError('no shim');`, `export default () => {};`]),
      (error: Error) => {
        assert.equal(
          error.message,
          'serverRouterPlugin: prerender failed: no shim',
        );
        assert.ok(error.cause instanceof TypeError);

        return true;
      },
    );
  });
});
