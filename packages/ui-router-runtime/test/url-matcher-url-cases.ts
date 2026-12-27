import assert from 'node:assert/strict';

import type {
  Param,
  ParamType,
  StateDeclaration,
  StateObject,
  StateRule,
  UIRouter,
  UrlRule,
} from '@uirouter/core';

import type { CoreSpecCase } from './core-spec-engine.ts';
import { settle } from './engine-router.ts';
import type { CaseTrace, RouterUnderTest } from './engine-router.ts';
import { segmentUrl, segmentUrlBuilder } from './segment-matcher.ts';

/* oxlint-disable typescript/no-deprecated, typescript/no-unsafe-return -- the cases drive core's surface: its `any` builder results and deprecated members */

// A state url that is a matcher, declared or built by a 'url' decorator
// (#2844): the same cases on @uirouter/core and on the runtime's ./compat.
// The traces are recorded from @uirouter/core 6.1.2.

// SAFETY: core's url builder takes any value where its types name a string; each case says what it passes.
// oxlint-disable-next-line anti-slop/no-unknown-parameters -- as above
export const asUrl = (value: unknown): string => value as string;

export const params = (state: StateObject) =>
  Object.values(state.params).map(
    (param) =>
      `${param.id}${param.isSearch() ? '?' : ''}${param.isOptional ? '=' : ''}${param.dynamic ? '~' : ''}`,
  );

// SAFETY: a state's rule carries its state, which core's UrlRule type leaves to StateRule.
const ruleState = (rule: UrlRule) => (rule as StateRule).state?.name;

export const sync = async (
  { urlService, globals }: UIRouter,
  trace: CaseTrace,
  url: string,
) => {
  urlService.url(url);
  urlService.sync();
  await settle();
  trace.log(`sync ${url}`, globals.current.name, globals.params);
};

export const decorated = (router: UIRouter) => {
  router.stateRegistry.decorator('url', segmentUrlBuilder(router));

  return router.stateRegistry;
};

/**
 * Url rules disposed and installed again by `again`, with a matcher state
 * registered on either side: the rules in their sorted order, and the state a
 * sync to the later one's url lands on.
 */
export const acrossUrlRules = async (
  router: RouterUnderTest,
  again: () => void,
): Promise<unknown[]> => {
  // SAFETY: the runtime's router has the members the helpers here call.
  // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- core's router type and the runtime's surface share no declared type
  const registry = decorated(router as unknown as UIRouter);

  registry.register({ name: 'any', url: '/{path:.*}' });
  registry.register({ name: 'before', url: segmentUrl('/before', 'id') });

  const rules = router.getPlugin('runtime.urlRules');
  assert.ok(rules);
  router.dispose(rules);
  again();
  registry.register({ name: 'after', url: segmentUrl('/after', 'id') });

  const { urlService, globals } = router;

  const sorted = urlService.rules
    .rules()
    .map((rule) => String(rule.urlMatcher));

  urlService.url('/after/1');
  urlService.sync();
  await settle();

  return [...sorted, globals.current.name];
};

/** The result of {@link acrossUrlRules}: the matchers' weights put their rules before the catch-all's. */
export const ACROSS_URL_RULES: readonly unknown[] = [
  '/before/<id>',
  '/after/<id>',
  '/{path:.*}',
  'after',
];

// Core's ParamFactory with the null url type its own builder passes.
interface NullTypeFactory {
  fromPath(id: string, type: ParamType | null, state: StateDeclaration): Param;
  fromSearch(
    id: string,
    type: ParamType | null,
    state: StateDeclaration,
  ): Param;
}

/** A case, and whether it reads what only `./compat` gives a router. */
export type MatcherUrlCase = CoreSpecCase & { readonly compatOnly?: true };

export const CASES: readonly MatcherUrlCase[] = [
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
    // `StateObject#parameter()` is compat's.
    compatOnly: true,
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
    // `raw` and `replace` on a string url's params are compat's.
    compatOnly: true,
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
  {
    label: 'the param factory builds params with array, raw and replace',
    run({ urlMatcherFactory, urlService }, trace) {
      const state = {
        name: 'a',
        params: {
          plain: {},
          typed: { type: 'int', value: 1 },
          rawValue: { raw: true, value: null },
          squashed: { value: 's', squash: '~' },
          list: { array: true },
          single: { array: false },
        },
      };

      // SAFETY: core's own url builder passes a null type, which its types leave out.
      const paramFactory = urlMatcherFactory.paramFactory as NullTypeFactory;

      for (const param of [
        paramFactory.fromPath('plain', null, state),
        paramFactory.fromPath('typed', null, state),
        paramFactory.fromSearch('rawValue', null, state),
        paramFactory.fromSearch('squashed', null, state),
        paramFactory.fromPath('list', null, state),
        paramFactory.fromSearch('list', null, state),
        paramFactory.fromSearch('single', null, state),
        paramFactory.fromSearch('many[]', null, state),
      ])
        trace.log(
          param.id,
          param.type.name,
          param.isSearch(),
          param.isOptional,
          param.raw,
          param.array,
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
      'plain "path" false true false false [["","absent"],[null,"absent"]]',
      'typed "int" false true false false [["","absent"],[null,"absent"]]',
      'rawValue "query" true true true "auto" [["","absent"],[null,"absent"]]',
      'squashed "query" true true false "auto" [["","absent"],[null,"absent"],["~","absent"]]',
      'list "path" false false false true [["","absent"],[null,"absent"]]',
      'list "query" true true false true [["","absent"],[null,"absent"]]',
      'single "query" true true false false [["","absent"],[null,"absent"]]',
      'many[] "query" true true false true [["","absent"],[null,"absent"]]',
      'isMatcher true false',
      '_decodeParams true',
    ],
  },
];
