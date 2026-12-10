import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  createServerRouter,
  diagnoseMounts,
  routeTrie,
} from 'ui-router-server';

import { mounts } from '../src/routes.ts';
import { probePaths, withRouteIndex } from './mount-paths.ts';

// The trie against the linear scan on the docs site's own mounts: every probe path, the same verdict.
const linear = createServerRouter({
  mounts: withRouteIndex(mounts, undefined),
  simulate: () => import('ui-router-server/strategies/simulate'),
});

const trie = createServerRouter({
  mounts: withRouteIndex(mounts, routeTrie),
  simulate: () => import('ui-router-server/strategies/simulate'),
});

describe('routeTrie on the sample-app mounts', () => {
  for (const [base, config] of Object.entries(mounts)) {
    if (config.strategy === 'simulate') continue;

    it(`${base} resolves every probe path to the linear verdict`, async () => {
      const paths = probePaths(base, config);

      for (const path of paths)
        assert.deepEqual(
          await trie.resolve(path),
          await linear.resolve(path),
          path,
        );
    });
  }

  it('leaves only the simulate exhibits off the matcher strategy', () => {
    assert.deepEqual(
      Object.entries(mounts)
        .filter(([, config]) => config.strategy === 'simulate')
        .map(([base]) => base),
      ['/simulated-routing', '/full-stack-app'],
    );
  });

  it('serves every bare base without a 404', () => {
    assert.deepEqual(diagnoseMounts(trie), []);
    assert.deepEqual(diagnoseMounts(linear), []);
  });
});
