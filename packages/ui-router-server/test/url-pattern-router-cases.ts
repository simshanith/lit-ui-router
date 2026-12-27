import type {
  RawParams,
  StateDeclaration,
  StateObject,
  StateRule,
  UIRouter,
  UrlRule,
} from '@uirouter/core';
import { coreRouter } from '@tools/router-oracle/core-router';

import { urlPatternPlugin } from '../src/url-pattern-client.ts';
import { urlPattern } from '../src/url-pattern.ts';

/* oxlint-disable anti-slop/no-unknown-returns, anti-slop/no-unknown-parameters -- the cases trace whatever each router returns or throws */

// urlPatternPlugin on each router (#2844): one scenario, run on @uirouter/core
// and on ui-router-runtime, whose lines must equal core's. A test file per
// runtime engine, so the root-entry one never loads ./compat.

/** A router with an in-memory html5 location, typed as core's: the scenario calls only members both routers have. */
export type RouterFactory = () => UIRouter;

/** The scenario's lines by part, for a `_decodeParams` setting. */
export type CaseLines = Readonly<Record<string, readonly string[]>>;

const settle = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 5);
  });

// SAFETY: a state's rule carries its state, which core's UrlRule type leaves to StateRule.
const ruleName = (rule: UrlRule): string =>
  (rule as StateRule).state?.name ?? rule.type;

// The url's params: a param no url holds has `raw` and `array` only on core and compat.
const describeParams = (state: StateObject): string[] =>
  state.url
    .parameters()
    .map(
      (param) =>
        `${param.id}:${param.type.name}:${param.isOptional}:${param.raw}:${String(param.squash)}:${param.array}`,
    );

const HREFS: readonly (readonly [string, RawParams])[] = [
  ['user', { id: 'a b', tab: 'raw' }],
  ['user', { id: '7' }],
  ['user', {}],
  ['user', { id: 'x/y', q: 'a&b c' }],
  ['user', { id: 'é' }],
  ['item', { n: 5 }],
  ['item', { n: 'nope' }],
  ['year', { year: '2026' }],
  ['year', { year: '26' }],
  ['user.post', { id: 'u', postId: 'p', page: 2 }],
  ['user.post', { id: 'u', postId: 'p' }],
  ['user.pane.deep', { id: 'u', d: 'z' }],
  ['bare', { b: 'x y' }],
];

const URLS = [
  '/users/new',
  '/users/7',
  '/users/a%20b?tab=raw&q=r%20w',
  '/users/7/',
  '/users/7/posts/9?page=3',
  '/users/7/posts/9',
  '/items/12',
  '/items/x',
  '/y/2026',
  '/y/26',
  '/drafts/7',
  '/users/a%2Fb',
  '/users/7/deep/q',
  '/users/7?tab=',
  '/Users/7',
  '/users/%E9',
  '/aq?tags=a&tags=b',
  '/bare?b=x%20y',
];

/** Runs the scenario on a router that has no urlPatternPlugin yet. */
export const runCases = async (
  create: RouterFactory,
  decodeParams: boolean,
): Promise<CaseLines> => {
  const router = create();
  const { stateRegistry, stateService, urlService, globals } = router;
  const parts: Record<string, string[]> = {};
  let lines: string[] = [];

  const part = (name: string): void => {
    lines = parts[name] = [];
  };

  const attempt = (label: string, run: () => unknown): void => {
    try {
      lines.push(`${label} ${JSON.stringify(run())}`);
    } catch (error) {
      // SAFETY: both routers and the plugin throw only Errors.
      lines.push(`${label} threw ${(error as Error).message}`);
    }
  };

  const register = (state: StateDeclaration): StateObject =>
    stateRegistry.register(state);

  const urlOf = (name: string) => stateRegistry.get(name).$$state!().url;

  part('installs');

  if (!decodeParams) urlService.config._decodeParams = false;
  const plugin = router.plugin(urlPatternPlugin);
  attempt('_decodeParams', () => urlService.config._decodeParams);
  attempt('plugin', () => [
    plugin.name,
    router.plugin(urlPatternPlugin) === plugin,
  ]);
  // A type declared without a codec: each router gives it a default one.
  attempt('bare type', () => {
    // SAFETY: core types the definition's codec as required; its ParamType defaults a missing encode.
    const definition = { is: () => true, pattern: /.*/ } as never;

    urlService.config.type('bare', definition);

    return true;
  });

  part('registers');
  attempt('string catch-all', () =>
    String(register({ name: 'any', url: '/{path:.*}' }).url),
  );
  attempt('pattern with query', () => {
    const state = register({
      name: 'user',
      url: urlPattern('/users/:id', { query: ['tab', 'q'] }),
      params: { tab: 'profile', q: { raw: true, value: null }, extra: 'x' },
    });

    return [
      String(state.url),
      state.navigable === state,
      Object.keys(state.params),
      describeParams(state),
    ];
  });
  attempt('static string url', () =>
    String(register({ name: 'usersNew', url: '/users/new' }).url),
  );
  attempt('two-param string url', () =>
    String(register({ name: 'pair', url: '/{a}/{b}' }).url),
  );
  attempt('typed group', () => {
    const state = register({
      name: 'item',
      url: urlPattern('/items/:n'),
      params: { n: { type: 'int' } },
    });

    return [String(state.url), describeParams(state)];
  });
  attempt('regexp group', () =>
    String(register({ name: 'year', url: urlPattern('/y/:year(\\d{4})') }).url),
  );
  attempt('pattern child of a pattern', () => {
    const state = register({
      name: 'user.post',
      url: urlPattern('/posts/:postId', { query: ['page'] }),
      params: { page: { type: 'int', value: 1 } },
    });

    return [
      String(state.url),
      Object.keys(state.params),
      state.url.parameters().map((param) => param.id),
      state.url.parameters({ inherit: false }).map((param) => param.id),
    ];
  });
  attempt('string child of a pattern', () =>
    String(register({ name: 'user.edit', url: '/edit' }).url),
  );
  attempt('string child registered', () =>
    Boolean(stateRegistry.get('user.edit')),
  );
  attempt('absolute string child', () =>
    String(register({ name: 'user.abs', url: '^/abs' }).url),
  );
  attempt('child without a url', () => {
    const state = register({ name: 'user.pane' });

    return [String(state.url), state.navigable?.name];
  });
  attempt('pattern under a child without a url', () =>
    String(
      register({ name: 'user.pane.deep', url: urlPattern('/deep/:d') }).url,
    ),
  );
  attempt('string parent', () =>
    String(register({ name: 'strp', url: '/strp' }).url),
  );
  attempt('pattern child of a string', () =>
    String(register({ name: 'strp.c', url: urlPattern('/c/:c') }).url),
  );
  attempt('pattern child of a string registered', () =>
    Boolean(stateRegistry.get('strp.c')),
  );
  attempt('group with a default', () =>
    String(
      register({ name: 'dflt', url: urlPattern('/d/:d'), params: { d: 'x' } })
        .url,
    ),
  );
  attempt('array group', () =>
    String(
      register({
        name: 'arr',
        url: urlPattern('/arr/:d'),
        params: { d: { array: true } },
      }).url,
    ),
  );
  attempt('array group registered', () => Boolean(stateRegistry.get('arr')));
  attempt('array query', () => {
    const state = register({
      name: 'aq',
      url: urlPattern('/aq', { query: ['tags'] }),
      params: { tags: { array: true, value: [] } },
    });

    return [
      String(state.url),
      stateService.href('aq', { tags: ['a', 'b c'] }),
      stateService.href('aq', {}),
      state.url.exec('/aq', { tags: ['x', 'y'] }),
      state.url.exec('/aq', { tags: 'x' }),
      state.url.exec('/aq', {}),
    ];
  });
  attempt('query of a type declared without a codec', () =>
    String(
      register({
        name: 'bare',
        url: urlPattern('/bare', { query: ['b'] }),
        params: { b: { type: 'bare', value: null } },
      }).url,
    ),
  );
  attempt('future state', () =>
    String(register({ name: 'fut.**', url: urlPattern('/fut') }).url),
  );
  attempt('rules', () => urlService.rules.rules().map(ruleName));

  part('formats');

  for (const [name, params] of HREFS)
    attempt(`href ${name} ${JSON.stringify(params)}`, () =>
      stateService.href(name, params),
    );

  part('matches');

  for (const url of URLS) {
    attempt(`sync ${url}`, () => {
      urlService.url(url);
      urlService.sync();
    });
    await settle();
    lines.push(`-> ${globals.current.name} ${JSON.stringify(globals.params)}`);
  }

  part('matcher');
  attempt('exec', () => urlOf('user').exec('/users/a%20b', { tab: 'x' }, 'h'));
  attempt('exec of a decoded path', () => urlOf('user').exec('/users/a b', {}));
  attempt('validates', () => [
    urlOf('item').validates({ n: 'x' }),
    urlOf('item').validates({ n: 3 }),
  ]);
  await stateService.go('user.post', { id: 'g', postId: 'h', page: 4 }).then(
    () => lines.push(`go -> ${globals.current.name} ${urlService.url()}`),
    (error: unknown) => lines.push(`go rejected ${String(error)}`),
  );

  part('deregisters');
  attempt('deregister', () =>
    stateRegistry.deregister('user').map((state) => state.name),
  );
  attempt('rules', () => urlService.rules.rules().map(ruleName));
  urlService.url('/users/8');
  urlService.sync();
  await settle();
  lines.push(`sync /users/8 -> ${globals.current.name}`);
  attempt('dispose', () => {
    router.dispose(plugin);

    return router.plugin(urlPatternPlugin) === plugin;
  });

  return parts;
};

/**
 * Where a router with the plugin differs from core (#3009): the lines are
 * pinned per router, not compared. Neither comes from the plugin's own code.
 */
export const runKnownDifferences = async (
  create: RouterFactory,
): Promise<readonly string[]> => {
  const router = create();
  const { stateRegistry, stateService, urlService, globals } = router;
  const lines: string[] = [];

  router.plugin(urlPatternPlugin);
  stateRegistry.register({
    name: 'bool',
    url: urlPattern('/bool/:f'),
    params: { f: { type: 'bool' } },
  });
  stateRegistry.register({ name: 'a', url: urlPattern('/a/:id(\\d+)') });
  stateRegistry.register({ name: 'home', url: '/home' });

  // A typed group: core's href is null for a value its `bool` encodes to a number.
  lines.push(
    `href bool ${JSON.stringify(stateService.href('bool', { f: true }))}`,
  );

  await stateService.go('home');

  // A value the group's regexp refuses: the transition runs on each router, and only core then writes the url.
  await stateService.go('a', { id: 'bad' }).then(
    () => lines.push(`go a -> ${globals.current.name} '${urlService.url()}'`),
    (error: unknown) => lines.push(`go a rejected ${String(error)}`),
  );

  return lines;
};

/** {@link runKnownDifferences} on core, and on a ui-router-runtime router of either entry. */
export const KNOWN_DIFFERENCES = {
  core: ['href bool null', "go a -> a ''"],
  runtime: ['href bool "/bool/1"', "go a -> a '/home'"],
} as const;

/** The oracle: @uirouter/core on an in-memory html5 location. */
export const coreFactory: RouterFactory = () => coreRouter(true);

/** The settings every engine runs the scenario under. */
export const DECODE_SETTINGS = [true, false] as const;
