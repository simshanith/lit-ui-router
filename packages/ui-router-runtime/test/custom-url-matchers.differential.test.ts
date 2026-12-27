import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { UIRouter } from '@uirouter/core';

import type { CoreSpecCase, CoreSpecEngine } from './core-spec-engine.ts';
import { caseTrace, oracle, runtime, settle } from './engine-router.ts';
import type { RouterEngine, RouterUnderTest } from './engine-router.ts';
import { segmentUrl } from './segment-matcher.ts';
import {
  ACROSS_URL_RULES,
  acrossUrlRules,
  asUrl,
  CASES,
  decorated,
  params,
  sync,
} from './url-matcher-url-cases.ts';
import { customUrlMatchersPlugin } from '../src/custom-url-matchers.ts';
import { memoryLocationPlugin } from '../src/memory-location.ts';
import { Param as RuntimeParam } from '../src/params.ts';
import { UIRouter as RuntimeRouter } from '../src/router.ts';
import { urlRulesPlugin } from '../src/rules.ts';
import { viewsPlugin } from '../src/view-service.ts';

// A matcher of another kind as a state's url on a root-entry router with
// customUrlMatchersPlugin: the cases ./compat runs, against the same traces
// recorded from @uirouter/core 6.1.2. This file never imports ./compat.

const rootRuntime: RouterEngine = {
  ...runtime,
  name: 'runtime (customUrlMatchersPlugin)',
  create(html5Mode) {
    const router = new RuntimeRouter();
    router.plugin(memoryLocationPlugin, { html5Mode });
    router.plugin(viewsPlugin);
    router.plugin(customUrlMatchersPlugin);

    // SAFETY: customUrlMatchersPlugin installed the url rules.
    return router as RouterUnderTest;
  },
};

// core-spec-engine's runCoreSpec, without its ./compat import.
const run = async (
  engine: RouterEngine,
  { states = [], run: runCase }: CoreSpecCase,
): Promise<string[]> => {
  const router = engine.create(true);
  const trace = caseTrace(engine, router);

  try {
    // SAFETY: the oracle's router is core's; the runtime's has the members the cases call.
    // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- core's router type and the runtime's surface share no declared type
    const coreTyped = router as unknown as UIRouter;

    for (const state of states) coreTyped.stateRegistry.register({ ...state });

    // SAFETY: no case here reads the engine's classes.
    await runCase(coreTyped, trace, engine as CoreSpecEngine);
    await settle();
  } catch (error) {
    trace.log('threw', error);
  }

  return trace.lines;
};

// The case ./compat's file can't lend: its own reads compat's `StateObject#parameter()`.
const ROOT_CASES: readonly CoreSpecCase[] = [
  {
    label:
      'a matcher extends a matcher parent, and refuses a string child (no state.parameter())',
    async run(router, trace) {
      const registry = decorated(router);
      registry.register({
        name: 'folder',
        url: segmentUrl('/folders', 'folderId'),
      });

      const child = registry.register({
        name: 'folder.message',
        url: segmentUrl('/messages', 'messageId', ['tab']),
      });

      trace.log('url', String(child.url));
      trace.log('params', params(child));
      trace.log(
        'href',
        router.stateService.href('folder.message', {
          folderId: 'inbox',
          messageId: 3,
        }),
      );
      await sync(router, trace, '/folders/inbox/messages/3?tab=raw');

      trace.attempt('string child', () =>
        registry.register({ name: 'folder.edit', url: '/edit' }),
      );
      trace.log('registered', Boolean(registry.get('folder.edit')));
      trace.attempt('absolute child', () =>
        String(registry.register({ name: 'folder.all', url: '^/all' }).url),
      );
    },
    expected: [
      'url "/folders/<folderId>/messages/<messageId>"',
      'params ["messageId","tab?="]',
      'href "/folders/inbox/messages/3"',
      'sync /folders/inbox/messages/3?tab=raw "folder.message" {"#":null,"folderId":"inbox","messageId":"3","tab":"raw"}',
      "string child threw Error '/edit' can't extend '/folders/<folderId>'",
      'registered false',
      'absolute child "/all"',
    ],
  },
];

describe('differential: custom url matchers on a root-entry router', () => {
  it('runs without ./compat', () => {
    assert.equal('raw' in RuntimeParam.prototype, false);
    assert.equal('replace' in RuntimeParam.prototype, false);
  });

  for (const engine of [oracle, rootRuntime])
    for (const testCase of [...CASES, ...ROOT_CASES])
      if (!('compatOnly' in testCase))
        it(`${testCase.label} on ${engine.name}`, async () => {
          assert.deepEqual(await run(engine, testCase), testCase.expected);
        });
});

describe('customUrlMatchersPlugin', () => {
  it('installs url rules, and once per matcher factory', () => {
    const router = new RuntimeRouter();
    router.plugin(memoryLocationPlugin);
    const first = router.plugin(customUrlMatchersPlugin);
    const { _isMatcher, paramFactory } = first.urlMatcherFactory;
    const again = router.plugin(customUrlMatchersPlugin);

    assert.equal(first.urlService, router.urlService);
    assert.equal(first.urlMatcherFactory, router.urlMatcherFactory);
    assert.equal(again.urlMatcherFactory.paramFactory, paramFactory);
    assert.equal(again.urlMatcherFactory._isMatcher, _isMatcher);
  });

  for (const withPlugin of [true, false])
    it(`sorts a matcher's rule by its weights once url rules are installed again${withPlugin ? ', and the plugin with them' : ''}`, async () => {
      const router = rootRuntime.create(true);

      assert.deepEqual(
        await acrossUrlRules(router, () => {
          router.plugin(urlRulesPlugin);

          if (withPlugin) router.plugin(customUrlMatchersPlugin);
        }),
        ACROSS_URL_RULES,
      );
    });

  it("takes core's own matcher, whose `_compiled` is not the runtime's", async () => {
    const router = rootRuntime.create(true);

    const coreMatcher = oracle
      .create(true)
      .urlMatcherFactory.compile('/core/:id');

    const { stateRegistry, stateService, urlService, globals } = router;

    stateRegistry.register({ name: 'any', url: '/{path:.*}' });
    stateRegistry.register({ name: 'core', url: asUrl(coreMatcher) });

    assert.deepEqual(
      urlService.rules.rules().map((rule) => String(rule.urlMatcher)),
      ['/core/:id', '/{path:.*}'],
    );
    assert.equal(stateService.href('core', { id: '7' }), '/core/7');
    urlService.url('/core/9');
    urlService.sync();
    await settle();

    assert.equal(globals.current.name, 'core');
    assert.equal(globals.params.id, '9');
  });

  // Core fills a matcher's weights in its own sort, so a fresh one has none: on core '/k/new' sorts first and takes the url.
  it("sorts core's own matcher, which has no weights yet, as the empty pattern", async () => {
    const router = rootRuntime.create(true);
    const coreMatcher = oracle.create(true).urlMatcherFactory.compile('/k/:id');
    const { stateRegistry, urlService, globals } = router;

    stateRegistry.register({ name: 'k', url: asUrl(coreMatcher) });
    stateRegistry.register({ name: 'knew', url: '/k/new' });

    assert.deepEqual(
      urlService.rules.rules().map((rule) => String(rule.urlMatcher)),
      ['/k/:id', '/k/new'],
    );
    urlService.url('/k/new');
    urlService.sync();
    await settle();

    assert.equal(globals.current.name, 'k');
  });

  it('leaves the weights a matcher already carries as a compiled pattern', () => {
    const router = rootRuntime.create(true);
    const compiled = router.urlMatcherFactory.compile('/a/:id');
    const parts = compiled._parts;

    router.stateRegistry.decorator('url', () => compiled);
    router.stateRegistry.register({ name: 'a' });

    assert.equal(compiled._parts, parts);
  });
});
