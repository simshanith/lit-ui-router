import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { UIRouter as CoreRouter } from '@uirouter/core';
import {
  memoryLocationPlugin,
  UIRouter,
  viewsPlugin,
} from 'ui-router-runtime/compat';
import { lazyLoadPlugin } from 'ui-router-runtime/lazy-load';

import {
  coreFactory,
  DECODE_SETTINGS,
  KNOWN_DIFFERENCES,
  runCases,
  runKnownDifferences,
} from './url-pattern-router-cases.ts';
import type { RouterFactory } from './url-pattern-router-cases.ts';

// ui-router-runtime/compat, whose location plugins install what the plugin reads.

const compatFactory: RouterFactory = () => {
  const router = new UIRouter();
  router.plugin(memoryLocationPlugin, { html5Mode: true });
  router.plugin(viewsPlugin);
  router.plugin(lazyLoadPlugin);

  // SAFETY: the scenario calls only members both routers have.
  // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- core's router type and the runtime's share no declared type
  return router as unknown as CoreRouter;
};

describe('differential: urlPatternPlugin on a ui-router-runtime/compat router', () => {
  for (const decodeParams of DECODE_SETTINGS)
    it(`matches @uirouter/core with _decodeParams ${decodeParams}`, async () => {
      const expected = await runCases(coreFactory, decodeParams);
      const actual = await runCases(compatFactory, decodeParams);

      for (const [part, lines] of Object.entries(expected))
        assert.deepEqual(actual[part], lines, part);
    });

  it('differs from @uirouter/core where #3009 says', async () => {
    assert.deepEqual(
      await runKnownDifferences(compatFactory),
      KNOWN_DIFFERENCES.runtime,
    );
  });
});
