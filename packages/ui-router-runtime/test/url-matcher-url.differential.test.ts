import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { StateObject, StateRule, UIRouter, UrlRule } from '@uirouter/core';

import { compatRuntime, coreOracle, runCoreSpec } from './core-spec-engine.ts';
import type { CoreSpecCase } from './core-spec-engine.ts';
import { settle } from './engine-router.ts';
import type { CaseTrace } from './engine-router.ts';
import { segmentUrl, segmentUrlBuilder } from './segment-matcher.ts';
import { memoryLocationPlugin } from '../src/memory-location.ts';
import { UIRouter as RuntimeRouter } from '../src/router.ts';
import { urlRulesPlugin } from '../src/rules.ts';
import { viewsPlugin } from '../src/view-service.ts';

/* oxlint-disable typescript/no-deprecated, typescript/no-unsafe-return -- the cases drive core's surface: its `any` builder results and deprecated members */

// A state url that is a matcher, declared or built by a 'url' decorator
// (#2844): the same cases on @uirouter/core and on the runtime's ./compat.
// The traces are recorded from @uirouter/core 6.1.2.

// SAFETY: core's url builder takes any value where its types name a string; each case says what it passes.
// oxlint-disable-next-line anti-slop/no-unknown-parameters -- as above
const asUrl = (value: unknown): string => value as string;

const params = (state: StateObject) =>
  Object.values(state.params).map(
    (param) =>
      `${param.id}${param.isSearch() ? '?' : ''}${param.isOptional ? '=' : ''}${param.dynamic ? '~' : ''}`,
  );

// SAFETY: a state's rule carries its state, which core's UrlRule type leaves to StateRule.
const ruleState = (rule: UrlRule) => (rule as StateRule).state?.name;

const sync = async (
  { urlService, globals }: UIRouter,
  trace: CaseTrace,
  url: string,
) => {
  urlService.url(url);
  urlService.sync();
  await settle();
  trace.log(`sync ${url}`, globals.current.name, globals.params);
};

const decorated = (router: UIRouter) => {
  router.stateRegistry.decorator('url', segmentUrlBuilder(router));

  return router.stateRegistry;
};

const CASES: readonly CoreSpecCase[] = [
  {
    label:
      "a 'url' decorator's matcher is the state's url, and its params the state's",
    async run(router, trace) {
      const registry = decorated(router);

      const state = registry.register({
        name: 'message',
        url: segmentUrl('/messages', 'messageId', ['tab']),
        params: { tab: 'body', folder: 'inbox' },
      });

      trace.log('url', String(state.url), state.navigable === state);
      trace.log('params', params(state));
      trace.log(
        'href',
        router.stateService.href('message', { messageId: 'a b', tab: 'raw' }),
      );
      trace.log(
        'href default',
        router.stateService.href('message', { messageId: 7 }),
      );
      trace.log('href missing', router.stateService.href('message'));

      await trace.outcome(
        'go',
        router.stateService.go('message', { messageId: 'x', tab: 'raw' }),
      );
      trace.where();
      await sync(router, trace, '/messages/a%20b?tab=headers');
      await sync(router, trace, '/messages/a/b');
    },
    expected: [
      'url "/messages/<messageId>" true',
      'params ["messageId","tab?=","folder="]',
      'href "/messages/a%20b?tab=raw"',
      'href default "/messages/7"',
      'href missing null',
      'go resolved "message"',
      'at message {"#":null,"messageId":"x","tab":"raw","folder":"inbox"} /messages/x?tab=raw',
      'sync /messages/a%20b?tab=headers "message" {"#":null,"messageId":"a b","tab":"headers","folder":"inbox"}',
      'sync /messages/a/b "message" {"#":null,"messageId":"a b","tab":"headers","folder":"inbox"}',
    ],
  },
  {
    label: "a decorator's matcher sorts among string urls by its weights",
    async run(router, trace) {
      const registry = decorated(router);
      registry.register({ name: 'any', url: '/{path:.*}' });
      registry.register({
        name: 'message',
        url: segmentUrl('/messages', 'messageId'),
      });
      registry.register({ name: 'new', url: '/messages/new' });
      registry.register({ name: 'folder', url: '/{folder}/{id}' });

      trace.log('rules', router.urlService.rules.rules().map(ruleState));
      await sync(router, trace, '/messages/new');
      await sync(router, trace, '/messages/7');
      await sync(router, trace, '/drafts/7');

      registry.deregister('message');
      await sync(router, trace, '/messages/8');
    },
    expected: [
      'rules ["new","message","any","folder"]',
      'sync /messages/new "new" {"#":null}',
      'sync /messages/7 "message" {"#":null,"messageId":"7"}',
      'sync /drafts/7 "any" {"#":null,"path":"drafts/7"}',
      'sync /messages/8 "any" {"#":null,"path":"messages/8"}',
    ],
  },
  {
    label: 'a matcher extends a matcher parent, and refuses a string child',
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
      trace.log(
        'parameter',
        child.parameter('folderId')?.id,
        child.parameter('folderId', { inherit: false })?.id,
      );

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
      'parameter "folderId" undefined',
      "string child threw Error '/edit' can't extend '/folders/<folderId>'",
      'registered false',
      'absolute child "/all"',
    ],
  },
  {
    label: 'a compiled matcher declared as the url appends to the parent url',
    async run(router, trace) {
      const { stateRegistry, urlMatcherFactory } = router;
      stateRegistry.register({ name: 'users', url: '/users?sort' });

      const state = stateRegistry.register({
        name: 'users.user',
        url: asUrl(
          urlMatcherFactory.compile('/{id:int}?tab', {
            state: { params: { tab: 'profile' } },
          }),
        ),
        params: { tab: 'ignored', note: 'n' },
      });

      trace.log('params', params(state));
      trace.log(
        'href',
        router.stateService.href('users.user', { id: 5, sort: 'name' }),
      );
      await sync(router, trace, '/users/5?tab=posts');
      await sync(router, trace, '/users/nope');
    },
    expected: [
      'params ["id","tab?=","note="]',
      'href "/users/5?sort=name&tab=profile"',
      'sync /users/5?tab=posts "users.user" {"#":null,"id":5,"tab":"posts","note":"n"}',
      'sync /users/nope "users.user" {"#":null,"id":5,"tab":"posts","note":"n"}',
    ],
  },
  {
    label:
      'a url that is neither a string nor a matcher throws as the state builds',
    run({ stateRegistry }, trace) {
      const url = asUrl({ exec: () => null });

      trace.attempt('queued', () =>
        Boolean(stateRegistry.register({ name: 'parent.child', url })),
      );
      trace.attempt('parent', () =>
        Boolean(stateRegistry.register({ name: 'parent' })),
      );
      trace.log(
        'registered',
        stateRegistry.get().map(({ name }) => name),
      );
    },
    expected: [
      'queued true',
      "parent threw Error Invalid url '[object Object]' in state 'parent.parent.child'",
      'registered ["","parent"]',
    ],
  },
  {
    label: 'a falsy url that is not a string is no url',
    run({ stateRegistry, stateService }, trace) {
      stateRegistry.register({ name: 'parent', url: '/parent' });

      for (const url of [0, false, Number.NaN]) {
        const name = `parent.${String(url)}`;

        const state = stateRegistry.register({
          name,
          url: asUrl(url),
        });

        trace.log(name, state.url ?? null, state.navigable?.name);
        trace.log('href', stateService.href(name));
      }
    },
    expected: [
      'parent.0 null "parent"',
      'href "/parent"',
      'parent.false null "parent"',
      'href "/parent"',
      'parent.NaN null "parent"',
      'href "/parent"',
    ],
  },
  {
    label:
      "a 'url' decorator that returns nothing leaves the state without a url",
    run({ stateRegistry, stateService, urlService }, trace) {
      stateRegistry.decorator('url', (state, parent) =>
        state.name === 'parent.bare' ? undefined : parent?.(state),
      );
      stateRegistry.register({ name: 'parent', url: '/parent' });

      const state = stateRegistry.register({
        name: 'parent.bare',
        url: '/bare',
      });

      trace.log('url', state.url ?? null, state.navigable?.name);
      trace.log('href', stateService.href('parent.bare'));
      trace.log('rules', urlService.rules.rules().map(ruleState));
    },
    expected: ['url null "parent"', 'href "/parent"', 'rules ["parent"]'],
  },
  {
    label: "a 'url' decorator can give a state without a url one",
    async run(router, trace) {
      const { stateRegistry, stateService, urlMatcherFactory } = router;

      stateRegistry.decorator('url', (state, parent) =>
        state.name === 'made'
          ? urlMatcherFactory.compile('/made/:id')
          : parent?.(state),
      );

      const state = stateRegistry.register({ name: 'made' });

      trace.log('url', String(state.url), state.navigable === state);
      trace.log('params', params(state));
      trace.log('href', stateService.href('made', { id: 1 }));
      await sync(router, trace, '/made/2');
    },
    expected: [
      'url "/made/:id" true',
      'params ["id"]',
      'href "/made/1"',
      'sync /made/2 "made" {"#":null,"id":"2"}',
    ],
  },
  {
    label: 'a param carries what a matcher of another kind reads off it',
    run({ stateRegistry, urlService }, trace) {
      const state = stateRegistry.register({
        name: 'a',
        url: '/a/:required/{optional}/{squashed}?search',
        params: {
          optional: 'o',
          squashed: { value: 's', squash: '~' },
          search: { value: null, raw: true },
          config: 1,
        },
      });

      for (const { id, raw, replace } of Object.values(state.params))
        trace.log(
          id,
          raw,
          replace.map(({ from, to }) => [
            from,
            to === undefined ? 'absent' : to,
          ]),
        );

      trace.log('_decodeParams', urlService.config._decodeParams);
    },
    expected: [
      'required false [["",""],[null,""]]',
      'optional false [["","absent"],[null,"absent"]]',
      'squashed false [["","absent"],[null,"absent"],["~","absent"]]',
      'search true [["","absent"],[null,"absent"]]',
      'config false [["","absent"],[null,"absent"]]',
      '_decodeParams true',
    ],
  },
];

describe("differential: a matcher as a state's url", () => {
  for (const engine of [coreOracle, compatRuntime])
    for (const testCase of CASES)
      it(`${testCase.label} on ${engine.name}`, async () => {
        assert.deepEqual(
          await runCoreSpec(engine, testCase),
          testCase.expected,
        );
      });
});

describe('runtime (./compat): a matcher with only the functions the runtime calls', () => {
  it('takes one declared as the url, with no weights to sort by', () => {
    const { stateRegistry, stateService, urlService } =
      compatRuntime.create(true);

    const other = {
      exec: (path: string) => (path === '/other' ? {} : null),
      format: () => '/other',
      validates: () => true,
      parameters: () => [],
      append: () => other,
      toString: () => '/other',
    };

    const state = stateRegistry.register({ name: 'other', url: asUrl(other) });
    stateRegistry.register({ name: 'a', url: '/a' });

    assert.equal(state.url, other);
    assert.equal(stateService.href('other'), '/other');
    // A matcher without weights sorts as the empty pattern does.
    assert.deepEqual(
      urlService.rules.rules().map((rule) => String(rule.urlMatcher)),
      ['/other', '/a'],
    );
  });
});

describe("runtime: a 'url' decorator on a root-entry router", () => {
  const rootRouter = () => {
    const router = new RuntimeRouter();
    router.plugin(memoryLocationPlugin, { html5Mode: true });

    return router;
  };

  it('builds the url and its params, with no compat member on the factory', () => {
    const router = rootRouter();
    router.plugin(urlRulesPlugin);
    router.plugin(viewsPlugin);
    const { stateRegistry, stateService, urlMatcherFactory } = router;
    assert.ok(urlMatcherFactory);

    stateRegistry.decorator('url', (state, parent) =>
      state.name === 'made'
        ? urlMatcherFactory.compile('/made/:id')
        : parent(state),
    );

    const made = stateRegistry.register({ name: 'made' });
    const plain = stateRegistry.register({ name: 'plain', url: '/plain' });

    assert.deepEqual(Object.keys(made.params), ['id']);
    assert.equal(stateService.href('made', { id: 1 }), '/made/1');
    assert.equal(stateService.href(plain), '/plain');
    assert.equal(Object.hasOwn(urlMatcherFactory, 'paramFactory'), false);
    assert.equal(Object.hasOwn(urlMatcherFactory, 'isMatcher'), false);
  });

  it('runs the decorators when url rules install after the states', () => {
    const router = rootRouter();
    router.plugin(viewsPlugin);
    const { stateRegistry, stateService } = router;
    const seen: string[] = [];

    stateRegistry.decorator('url', (state, parent) => {
      seen.push(state.name);

      return parent(state);
    });

    // A headless router compiles no url, so it has no url to check.
    const state = stateRegistry.register({
      name: 'odd',
      url: asUrl({ pathname: '/odd' }),
    });

    assert.equal(state.url, null);
    stateRegistry.deregister('odd');
    stateRegistry.register({ name: 'a', url: '/a' });
    seen.length = 0;
    router.plugin(urlRulesPlugin);

    // The root's url is built in, so a builder that returns nothing leaves it its url.
    assert.deepEqual(seen, ['a']);
    assert.equal(stateService.href('a'), '/a');
  });

  it('builds the root url itself when a builder returns nothing', () => {
    const router = rootRouter();
    router.plugin(viewsPlugin);
    const { stateRegistry, stateService } = router;

    stateRegistry.decorator('url', (state, parent) =>
      state.name === 'a' ? parent(state) : undefined,
    );
    stateRegistry.register({ name: 'a', url: '/a' });
    stateRegistry.register({ name: 'b', url: '/b' });
    router.plugin(urlRulesPlugin);

    assert.equal(String(stateRegistry.root().url), '');
    assert.equal(stateService.href('a'), '/a');
    assert.equal(stateRegistry.get('b')?.$$state?.().url, null);
  });

  it('names a matcher of another kind as the state registers', () => {
    const router = rootRouter();
    const { rules } = router.plugin(urlRulesPlugin);
    router.plugin(viewsPlugin);
    const { stateRegistry } = router;

    const other = {
      exec: () => null,
      format: () => '/other',
      validates: () => true,
      parameters: () => [],
      append: () => other,
    };

    stateRegistry.decorator('url', (state, parent) =>
      state.name === 'other' ? other : parent(state),
    );

    assert.throws(
      () => stateRegistry.register({ name: 'other' }),
      /Invalid url '\[object Object\]' in state 'other': a matcher of another kind needs a location plugin from ui-router-runtime\/compat$/,
    );
    assert.equal(stateRegistry.get('other'), null);
    assert.throws(
      () => stateRegistry.register({ name: 'declared', url: asUrl(other) }),
      /in state 'declared': a matcher of another kind needs a location plugin/,
    );
    stateRegistry.register({ name: 'a', url: '/a' });
    assert.equal(rules.rules().length, 1);
  });

  it('leaves the decorators out once the views plugin is disposed', () => {
    const router = rootRouter();
    router.plugin(urlRulesPlugin);
    const views = router.plugin(viewsPlugin);
    const { stateRegistry } = router;

    stateRegistry.decorator('url', () => null);
    assert.equal(stateRegistry.register({ name: 'a', url: '/a' }).url, null);

    router.dispose(views);
    assert.equal(
      String(stateRegistry.register({ name: 'b', url: '/b' }).url),
      '/b',
    );
  });
});
