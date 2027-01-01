import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, it } from 'node:test';

const pkgDir = path.dirname(import.meta.dirname);

const read = (file: string): Promise<string> =>
  readFile(path.join(pkgDir, file), 'utf8');

const BUILDS_RUNTIME_ROUTER =
  /\bfrom\s+'ui-router-runtime|\bcreateRuntime\w*Router\b|(?:headless-runtime|location-runtime|strategies-simulate-(?:router|runtime))\.ts'/;

describe('test:published-runtime', () => {
  it('runs floor-guard, then every test file that builds a runtime router', async () => {
    // SAFETY: ui-router-server/package.json declares scripts as a string map.
    const { scripts } = JSON.parse(await read('package.json')) as {
      scripts: Record<string, string>;
    };

    const script = scripts['test:published-runtime'] ?? '';

    // It holds the alias to the floor of the peer range.
    assert.match(script, /^floor-guard && /);
    assert.ok(script.includes('"test/**/*.runtime*.test.ts"'));

    const listed = script.match(/\btest\/[\w./-]+\.test\.ts\b/g) ?? [];
    const files = await readdir(import.meta.dirname);
    const found: string[] = [];

    for (const file of files) {
      if (!file.endsWith('.test.ts') || file.includes('.runtime')) continue;

      // The glob lists its *.runtime.test.ts twin, which imports it.
      if (files.includes(file.replace('.test.ts', '.runtime.test.ts')))
        continue;

      if (BUILDS_RUNTIME_ROUTER.test(await read(`test/${file}`)))
        found.push(`test/${file}`);
    }

    assert.deepEqual([...listed].sort(), found.sort());
  });
});
