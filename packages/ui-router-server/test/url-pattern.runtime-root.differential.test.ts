import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { UIRouter as CoreRouter } from '@uirouter/core';
import { UIRouter } from 'ui-router-runtime';
import { customUrlMatchersPlugin } from 'ui-router-runtime/custom-url-matchers';
import { lazyLoadPlugin } from 'ui-router-runtime/lazy-load';
import { memoryLocationPlugin } from 'ui-router-runtime/location/memory';
import { urlRulesPlugin } from 'ui-router-runtime/url-rules';
import { viewsPlugin } from 'ui-router-runtime/views';

import { urlPatternPlugin } from '../src/url-pattern-client.ts';
import { urlPattern } from '../src/url-pattern.ts';
import {
  coreFactory,
  DECODE_SETTINGS,
  KNOWN_DIFFERENCES,
  runCases,
  runKnownDifferences,
} from './url-pattern-router-cases.ts';
import type { RouterFactory } from './url-pattern-router-cases.ts';

// A root-entry ui-router-runtime router: this file never imports ui-router-runtime/compat.

const located = (): UIRouter => {
  const router = new UIRouter();
  router.plugin(memoryLocationPlugin, { html5Mode: true });

  return router;
};

const rootFactory: RouterFactory = () => {
  const router = located();
  router.plugin(viewsPlugin);
  router.plugin(lazyLoadPlugin);
  router.plugin(customUrlMatchersPlugin);

  // SAFETY: the scenario calls only members both routers have.
  // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- core's router type and the runtime's share no declared type
  return router as unknown as CoreRouter;
};

describe('differential: urlPatternPlugin on a root-entry ui-router-runtime router', () => {
  for (const decodeParams of DECODE_SETTINGS)
    it(`matches @uirouter/core with _decodeParams ${decodeParams}`, async () => {
      const expected = await runCases(coreFactory, decodeParams);
      const actual = await runCases(rootFactory, decodeParams);

      for (const [part, lines] of Object.entries(expected))
        assert.deepEqual(actual[part], lines, part);
    });

  it('differs from @uirouter/core where #3009 says', async () => {
    assert.deepEqual(
      await runKnownDifferences(coreFactory),
      KNOWN_DIFFERENCES.core,
    );
    assert.deepEqual(
      await runKnownDifferences(rootFactory),
      KNOWN_DIFFERENCES.runtime,
    );
  });
});

describe('urlPatternPlugin on a ui-router-runtime router without what it needs', () => {
  it('names viewsPlugin when the state registry has no decorator()', () => {
    const router = located();
    router.plugin(urlRulesPlugin);

    assert.throws(
      () => router.plugin(urlPatternPlugin),
      /urlPatternPlugin needs the state registry's decorator\(\); on a ui-router-runtime router install viewsPlugin from ui-router-runtime\/views first/,
    );
  });

  it('names customUrlMatchersPlugin when a URLPattern url registers without it', () => {
    const router = located();
    router.plugin(urlRulesPlugin);
    router.plugin(viewsPlugin);
    router.plugin(urlPatternPlugin);

    assert.throws(
      () =>
        router.stateRegistry.register({
          name: 'user',
          url: urlPattern('/users/:id'),
        }),
      /State 'user': urlPatternPlugin needs the router's param factory; on a ui-router-runtime router install customUrlMatchersPlugin from ui-router-runtime\/custom-url-matchers first/,
    );
    assert.equal(Boolean(router.stateRegistry.get('user')), false);

    // A string url still goes to the router's own builder.
    assert.equal(
      String(
        router.stateRegistry.register({ name: 'plain', url: '/plain' }).url,
      ),
      '/plain',
    );
  });

  it('names customUrlMatchersPlugin on a router without url rules, whose root has no url', () => {
    const router = located();
    router.plugin(viewsPlugin);
    router.plugin(urlPatternPlugin);

    assert.throws(
      () =>
        router.stateRegistry.register({
          name: 'user',
          url: urlPattern('/users/:id'),
        }),
      /State 'user': urlPatternPlugin needs the router's param factory; on a ui-router-runtime router install customUrlMatchersPlugin from ui-router-runtime\/custom-url-matchers first/,
    );
  });
});
