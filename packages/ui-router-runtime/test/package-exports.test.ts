import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

// A plugin entry resolving another build than the root's would load a second copy of the classes it patches.

type Condition =
  | 'types'
  | 'development'
  | 'production'
  | 'deno'
  | 'node'
  | 'default';

// SAFETY: the package's own manifest; every entry but ./package.json maps each condition to a file, and the assertions fail otherwise.
const { exports } = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
) as { exports: Record<string, Record<Condition, string>> };

describe('package exports', () => {
  for (const [entry, target] of Object.entries(exports)) {
    if (entry === './package.json') continue;

    it(`resolves ${entry} to the root's build under every condition`, () => {
      assert.equal(target.node, target.development);
      assert.match(target.development, /^\.\/dist\/development\//);

      const production = target.development.replace('/development/', '/');

      for (const condition of ['production', 'deno', 'default'] as const)
        assert.equal(target[condition], production);

      assert.equal(target.types, production.replace(/\.js$/, '.d.ts'));
      // Condition order decides resolution: types first, default last.
      assert.deepEqual(Object.keys(target), [
        'types',
        'development',
        'production',
        'deno',
        'node',
        'default',
      ]);
    });
  }
});
