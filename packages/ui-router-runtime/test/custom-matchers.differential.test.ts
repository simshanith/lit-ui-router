import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type {
  Param,
  ParamType,
  StateDeclaration,
  UIRouter,
} from '@uirouter/core';

import type { CoreSpecCase, CoreSpecEngine } from './core-spec-engine.ts';
import { caseTrace, oracle, runtime, settle } from './engine-router.ts';
import type { RouterEngine, RouterUnderTest } from './engine-router.ts';
import { segmentUrl } from './segment-matcher.ts';
import { CASES, decorated, params, sync } from './url-matcher-url-cases.ts';
import { customMatchersPlugin } from '../src/custom-matchers.ts';
import { memoryLocationPlugin } from '../src/memory-location.ts';
import { Param as RuntimeParam } from '../src/params.ts';
import { UIRouter as RuntimeRouter } from '../src/router.ts';
import { urlRulesPlugin } from '../src/rules.ts';
import { viewsPlugin } from '../src/view-service.ts';

/* oxlint-disable typescript/no-deprecated, typescript/no-unsafe-return -- the cases drive core's surface: its deprecated `paramFactory` and `any` values */

// A matcher of another kind as a state's url on a root-entry router with
// customMatchersPlugin: the cases ./compat runs, against the same traces
// recorded from @uirouter/core 6.1.2. This file never imports ./compat.

const rootRuntime: RouterEngine = {
  ...runtime,
  name: 'runtime (customMatchersPlugin)',
  create(html5Mode) {
    const router = new RuntimeRouter();
    router.plugin(memoryLocationPlugin, { html5Mode });
    router.plugin(viewsPlugin);
    router.plugin(customMatchersPlugin);

    // SAFETY: customMatchersPlugin installed the url rules.
    return router as RouterUnderTest;
  },
};

interface NullTypeFactory {
  fromPath(id: string, type: ParamType | null, state: StateDeclaration): Param;
  fromSearch(
    id: string,
    type: ParamType | null,
    state: StateDeclaration,
  ): Param;
}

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

// The cases ./compat's file can't lend: one without compat's `StateObject#parameter()`, and the param factory's own.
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
  {
    label: 'the param factory builds params with raw and replace',
    run({ urlMatcherFactory, urlService }, trace) {
      const state = {
        name: 'a',
        params: {
          plain: {},
          typed: { type: 'int', value: 1 },
          rawValue: { raw: true, value: null },
          squashed: { value: 's', squash: '~' },
        },
      };

      // SAFETY: core's own url builder passes a null type, which its types leave out.
      const paramFactory = urlMatcherFactory.paramFactory as NullTypeFactory;

      for (const param of [
        paramFactory.fromPath('plain', null, state),
        paramFactory.fromPath('typed', null, state),
        paramFactory.fromSearch('rawValue', null, state),
        paramFactory.fromSearch('squashed', null, state),
      ])
        trace.log(
          param.id,
          param.type.name,
          param.isSearch(),
          param.isOptional,
          param.raw,
          param.replace.map(({ from, to }) => [
            from,
            to === undefined ? 'absent' : to,
          ]),
        );

      trace.log(
        'isMatcher',
        urlMatcherFactory.isMatcher(urlMatcherFactory.compile('/a')),
        urlMatcherFactory.isMatcher({}),
      );
      trace.log('_decodeParams', urlService.config._decodeParams);
    },
    expected: [
      'plain "path" false true false [["","absent"],[null,"absent"]]',
      'typed "int" false true false [["","absent"],[null,"absent"]]',
      'rawValue "query" true true true [["","absent"],[null,"absent"]]',
      'squashed "query" true true false [["","absent"],[null,"absent"],["~","absent"]]',
      'isMatcher true false',
      '_decodeParams true',
    ],
  },
];

describe('differential: custom matchers on a root-entry router', () => {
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

describe('customMatchersPlugin', () => {
  it('installs url rules, and once per matcher factory', () => {
    const router = new RuntimeRouter();
    router.plugin(memoryLocationPlugin);
    const first = router.plugin(customMatchersPlugin);

    const { fromUrlMatcher } =
      router.plugin(urlRulesPlugin).rules.urlRuleFactory;

    assert.equal(first.urlMatcherFactory, router.urlMatcherFactory);
    assert.equal(
      router.plugin(customMatchersPlugin).urlMatcherFactory.paramFactory,
      first.urlMatcherFactory.paramFactory,
    );
    assert.equal(
      router.plugin(urlRulesPlugin).rules.urlRuleFactory.fromUrlMatcher,
      fromUrlMatcher,
    );
  });
});
