import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { StateRule } from '@uirouter/core';

import { createHeadlessRouter } from '../src/headless.ts';
import { routeTrie } from '../src/index.ts';
import type { MountConfig, ServerRouter } from '../src/index.ts';
import { compileRoutes, matchRoute } from '../src/redirects.ts';
import type { RouteDeclaration } from '../src/redirects.ts';
import type { UrlMatcherCompilerConfig } from '../src/url-matcher.ts';
import { urlPatternCompiler } from '../src/url-pattern-server.ts';
import { urlPattern } from '../src/url-pattern.ts';
import { createServerRouter } from './server-router.ts';

// The guard for urls a route matches but cannot decode: matchRoute must throw
// exactly where core's url rules throw, and the matcher, trie and simulate
// mounts must answer every such url with the same verdict.

interface Table {
  label: string;
  routes: RouteDeclaration[];
  config?: UrlMatcherCompilerConfig;
  /** Static segments the urls mix with escapes. */
  statics: string[];
  /** The table uses urlPattern() urls. */
  pattern?: boolean;
  /** The trie can't express the table. */
  noTrie?: boolean;
}

const GOOD = ['3', 'a%20b', '%25', '%C3%A9'];

const BAD = ['100%', '%', '%2', '%G1', '%E0%A4%A', '%FF'];

const optional = (value: string, squash: boolean | string) => ({
  value,
  squash,
});

const TABLES: Table[] = [
  {
    label: 'a literal percent beside params',
    routes: [
      { name: 'code', url: '/promo/:code' },
      { name: 'promo', url: '/promo/100%' },
      { name: 'num', url: '/promo/{n:int}' },
      { name: 'any', url: '/:any' },
      { name: 'home', url: '' },
    ],
    statics: ['promo', '100%'],
  },
  {
    label: 'params that tie in compare',
    routes: [
      { name: 'pct', url: '/v/:b%.json' },
      { name: 'json', url: '/v/:a.json' },
      { name: 'plain', url: '/v/:id' },
      { name: 'raw', url: '/r/:blob', params: { blob: { raw: true } } },
      { name: 'id', url: '/r/:id' },
    ],
    statics: ['v', 'r', 'x.json', '%.json', '100%.json'],
  },
  {
    label: 'static, param and typed mixes',
    routes: [
      { name: 'axb', url: '/a/:x/b' },
      { name: 'aby', url: '/a/b/:y' },
      { name: 'ax', url: '/a/:x' },
      { name: 'ab', url: '/a/b' },
      { name: 'an', url: '/a/{n:int}' },
      { name: 'tag', url: '/t/{tag:[a-z0-9%]+}' },
      { name: 'tany', url: '/t/:other' },
    ],
    statics: ['a', 'b', 't'],
  },
  {
    label: 'optional and squashed params',
    routes: [
      {
        name: 'docs',
        url: '/docs/:section/:page',
        params: {
          section: optional('intro', true),
          page: optional('1', true),
        },
      },
      { name: 'docsSetup', url: '/docs/setup' },
      { name: 'tilde', url: '/t/:id', params: { id: optional('x', '~') } },
      { name: 'pct', url: '/p/:id', params: { id: optional('d', '100%') } },
      { name: 'pAny', url: '/p/:other' },
    ],
    statics: ['docs', 'setup', 't', 'p'],
  },
  {
    label: 'slash-spanning params',
    routes: [
      { name: 'files', url: '/files/{rest:path}' },
      { name: 'file', url: '/files/:id' },
      { name: 'filesStatic', url: '/files/100%' },
    ],
    statics: ['files', '100%'],
    noTrie: true,
  },
  {
    label: 'urlPattern routes mixed with string routes',
    routes: [
      { name: 'user', url: urlPattern('/users/:id') },
      { name: 'userNew', url: urlPattern('/users/new') },
      { name: 'codes', url: urlPattern('/codes/:code([a-z%0-9]{2,})') },
      { name: 'plain', url: '/files/:id' },
      { name: 'pct', url: '/files/100%' },
      { name: 'codesAny', url: '/codes/:any' },
    ],
    statics: ['users', 'new', 'files', 'codes', '100%'],
    pattern: true,
  },
  {
    label: 'case-insensitive, not strict',
    routes: [
      { name: 'code', url: '/promo/:code' },
      { name: 'promo', url: '/Promo/100%' },
      { name: 'hello', url: '/hello/:x' },
    ],
    config: { caseInsensitive: true, strict: false },
    statics: ['promo', 'PROMO', 'hello', '100%'],
    noTrie: true,
  },
];

const isMalformed = (url: string): boolean => {
  try {
    decodeURIComponent(url);

    return false;
  } catch {
    return true;
  }
};

// Every malformed path of up to two segments over the statics and escapes, with slash variants.
const malformedUrlsOf = ({ statics }: Table): string[] => {
  const vocabulary = [...new Set([...statics, ...GOOD, ...BAD])];
  const urls = new Set<string>();

  for (const a of vocabulary) {
    urls.add(`/${a}`);
    urls.add(`/${a}/`);

    for (const b of vocabulary) {
      urls.add(`/${a}/${b}`);
      urls.add(`/${a}//${b}`);
    }
  }

  return [...urls].filter(isMalformed);
};

const ORDERS = {
  declared: (routes: RouteDeclaration[]) => routes,
  reversed: (routes: RouteDeclaration[]) => [...routes].reverse(),
};

const outcome = (match: () => { state: string } | null | undefined) => {
  try {
    return match()?.state ?? null;
  } catch (error) {
    return error instanceof URIError ? 'URIError' : `throws ${String(error)}`;
  }
};

const coreOutcome = (table: Table, routes: RouteDeclaration[]) => {
  const core = createHeadlessRouter(
    routes,
    table.config,
    table.pattern ? { urlPattern: urlPatternCompiler } : {},
  );

  return (url: string) =>
    outcome(() => {
      const matched = core.urlService.match({
        path: url,
        search: {},
        hash: '',
      });

      // SAFETY: every rule here is a state's.
      return matched && { state: (matched.rule as StateRule).state.name };
    });
};

const TIERS = {
  matcher: { strategy: 'matcher' },
  trie: { strategy: 'matcher', routeIndex: routeTrie },
  simulate: { strategy: 'simulate' },
} as const;

const mountOf = (
  table: Table,
  routes: RouteDeclaration[],
  strategy: (typeof TIERS)[keyof typeof TIERS],
): MountConfig => {
  const mount: MountConfig = { routes, ...strategy };

  if (table.config) mount.config = table.config;

  if (table.pattern) mount.urlPattern = urlPatternCompiler;

  return mount;
};

const mountsFor = (table: Table, routes: RouteDeclaration[]) =>
  Object.entries(TIERS)
    .filter(([tier]) => !(table.noTrie && tier === 'trie'))
    .map(([tier, strategy]): [string, ServerRouter] => [
      tier,
      createServerRouter({
        mounts: { '/app': mountOf(table, routes, strategy) },
      }),
    ]);

describe('differential: urls a route cannot decode', () => {
  for (const table of TABLES)
    for (const [order, arrange] of Object.entries(ORDERS)) {
      const routes = arrange(table.routes);
      const urls = malformedUrlsOf(table);

      it(`ranks them as core does: ${table.label}, ${order}`, () => {
        const compiled = compileRoutes(routes, table.config, {
          urlPattern: urlPatternCompiler,
        });

        const core = coreOutcome(table, routes);

        for (const url of urls)
          assert.equal(
            outcome(() => matchRoute(compiled, url)),
            core(url),
            `'${url}'`,
          );
      });

      it(`answers them alike on every tier: ${table.label}, ${order}`, async () => {
        const [[, reference], ...others] = mountsFor(table, routes);

        for (const url of urls) {
          const expected = await reference.resolve(`/app${url}`);

          for (const [tier, router] of others)
            assert.deepEqual(
              await router.resolve(`/app${url}`),
              expected,
              `${tier} '${url}'`,
            );
        }
      });
    }
});
