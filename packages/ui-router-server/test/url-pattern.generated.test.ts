import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { servicesPlugin, UIRouter } from '@uirouter/core';
import type { ParamType, RawParams, StateRule } from '@uirouter/core';
import * as fc from 'fast-check';
import { URLPattern as PolyfillURLPattern } from 'urlpattern-polyfill/urlpattern';

import { serverLocationPlugin } from '../src/location.ts';
import {
  compileRoutes as compileStringRoutes,
  formatRoute,
  matchRoute,
} from '../src/redirects.ts';
import type { CompiledRoute, RouteDeclaration } from '../src/redirects.ts';
import { compileRouteTrie } from '../src/route-trie.ts';
import type { UrlMatcherCompilerConfig } from '../src/url-matcher.ts';
import { urlPatternPlugin } from '../src/url-pattern-client.ts';
import { urlPatternCompiler } from '../src/url-pattern-server.ts';
import { urlPattern } from '../src/url-pattern.ts';

// Generated tables and paths, run through the client plugin and the server
// compiler on node's URLPattern and on urlpattern-polyfill.

// Fixed so a failure replays; bump numRuns locally to search wider.
const runs = { seed: 2277, numRuns: 150 } as const;

// The most groups a table holds: 3 chains of 3 urls of 2 segments of 2 groups.
const GROUPS = 36;

const engines = {
  native: URLPattern,
  polyfill: PolyfillURLPattern,
} as const;

type EngineName = keyof typeof engines;

// Engines are read when a matcher compiles, so whatever is built inside `run` keeps this one.
const withEngine = <T>(name: EngineName, run: () => T): T => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'URLPattern')!;
  Object.defineProperty(globalThis, 'URLPattern', {
    ...descriptor,
    value: engines[name],
  });

  try {
    return run();
  } finally {
    Object.defineProperty(globalThis, 'URLPattern', descriptor);
  }
};

// One url piece: literal text or a group, in the parsed subset.
type Piece =
  | { kind: 'text'; text: string }
  | { kind: 'group'; regexp?: string };

interface Spec {
  // Each chain is root first; each url is its pieces.
  chains: Piece[][][];
  config: Required<
    Pick<UrlMatcherCompilerConfig, 'strict' | 'caseInsensitive'>
  >;
}

// Literal characters: kept as written, percent-encoded by the engine, or escaped in the pattern.
const literalChar = fc.constantFrom(
  'a',
  'b',
  'x',
  'Z',
  '0',
  '7',
  '-',
  '_',
  '~',
  '!',
  '$',
  '&',
  "'",
  ',',
  ';',
  '=',
  '@',
  '[',
  ']',
  '|',
  '^',
  ' ',
  'é',
  '.',
  '\\:',
  '\\+',
  '\\*',
);

const literal = fc
  .array(literalChar, { minLength: 1, maxLength: 4 })
  .map((chars) => chars.join(''))
  // A whole-segment dot run is rejected at declaration.
  .filter((text) => !/^\.+$/.test(text));

const regexps = [
  undefined,
  undefined,
  undefined,
  '\\d+',
  '[a-z]+',
  '[^\\/]+',
  '[a-z]{3}',
  'a|b',
  '.*',
] as const;

const group = fc
  .constantFrom(...regexps)
  .map((regexp): Piece => ({ kind: 'group', regexp }));

const text = (value: string): Piece => ({ kind: 'text', text: value });

// One segment: literal, group, literal then group, or two groups split by a separator.
const segment: fc.Arbitrary<Piece[]> = fc.oneof(
  literal.map((value) => [text(value)]),
  group.map((piece) => [piece]),
  fc.tuple(literal, group).map(([value, piece]) => [text(value), piece]),
  fc
    .tuple(group, fc.constantFrom('.', '-', '~'), group)
    .map(([left, separator, right]) => [left, text(separator), right]),
);

// A url: one or two segments, each led by '/'.
const urlPieces = fc
  .array(segment, { minLength: 1, maxLength: 2 })
  .map((segments) => segments.flatMap((pieces) => [text('/'), ...pieces]));

const spec: fc.Arbitrary<Spec> = fc.record({
  chains: fc.array(fc.array(urlPieces, { minLength: 1, maxLength: 3 }), {
    minLength: 1,
    maxLength: 3,
  }),
  config: fc.record({ strict: fc.boolean(), caseInsensitive: fc.boolean() }),
});

// The pattern for pieces, naming groups p0, p1, … across the whole table.
const patternOf = (pieces: readonly Piece[], next: () => string): string =>
  pieces
    .map((piece) =>
      piece.kind === 'text'
        ? piece.text
        : `:${next()}${piece.regexp === undefined ? '' : `(${piece.regexp})`}`,
    )
    .join('');

// State names and urls; a fresh table per router, since core mutates registrations.
const tableOf = ({ chains }: Spec): RouteDeclaration[] => {
  let groups = 0;
  const next = (): string => `p${groups++}`;

  return chains.flatMap((chain, root) =>
    chain.map((pieces, depth) => ({
      name: Array.from({ length: depth + 1 }, (_, level) =>
        level === 0 ? `r${root}` : `c${level}`,
      ).join('.'),
      url: urlPattern(patternOf(pieces, next)),
    })),
  );
};

interface Match {
  state: string;
  params: RawParams;
}

type Settled = Match | null | { error: string };

const settle = (run: () => Match | null): Settled => {
  try {
    return run();
  } catch (error) {
    return { error: String(error) };
  }
};

const coreMatch = (router: UIRouter, path: string): Match | null => {
  const matched = router.urlService.match({ path, search: {}, hash: '' });

  if (!matched) return null;
  // SAFETY: every rule in these routers is a state's url rule.
  const { state } = matched.rule as StateRule;

  // SAFETY: a state rule's match is its matcher's RawParams.
  return { state: state.name, params: matched.match as RawParams };
};

interface RouterOptions {
  // As @uirouter/angularjs: $location hands core a decoded path, and '/' round-trips as ~2F.
  decoded?: boolean;
}

const routerFor = (
  { config }: Spec,
  table: RouteDeclaration[],
  { decoded = false }: RouterOptions = {},
): UIRouter => {
  const router = new UIRouter();
  router.plugin(servicesPlugin);
  router.plugin(serverLocationPlugin);
  router.urlService.config.strictMode(config.strict);
  router.urlService.config.caseInsensitive(config.caseInsensitive);

  if (decoded) {
    const { config: urlConfig } = router.urlService;
    urlConfig._decodeParams = false;
    // SAFETY: core types its type registry's getter as any; 'path' is a built-in ParamType.
    const pathType = urlConfig.type('path') as ParamType;
    pathType.encode = (value: string) =>
      value.replace(/~|\//g, (m) => (m === '~' ? '~~' : '~2F'));
    pathType.decode = (value: string) =>
      value.replace(/~~|~2F/g, (m) => (m === '~~' ? '~' : '/'));
  }

  router.plugin(urlPatternPlugin);
  router.stateService.defaultErrorHandler(() => {});
  table.forEach((state) => router.stateRegistry.register(state));

  return router;
};

const compileTable = (
  table: readonly RouteDeclaration[],
  config: Spec['config'],
): CompiledRoute[] =>
  compileStringRoutes(table, config, { urlPattern: urlPatternCompiler });

const compile = (spec: Spec): CompiledRoute[] =>
  compileTable(tableOf(spec), spec.config);

// Value characters: unreserved, sub-delims, ones the engine encodes, and escapes.
const valueChars = [
  'a',
  'z',
  'Q',
  '4',
  '-',
  '.',
  '_',
  '~',
  '!',
  '$',
  '+',
  ',',
  ':',
  '@',
  ' ',
  'é',
  '|',
  '^',
  '[',
  '%',
  '?',
  '#',
  '/',
  '\\',
];

const valueOf = (exclude: RegExp = /$^/): fc.Arbitrary<string> =>
  fc
    .array(
      fc.constantFrom(...valueChars.filter((char) => !exclude.test(char))),
      { minLength: 1, maxLength: 5 },
    )
    .map((chars) => chars.join(''));

// Group values for every state's params, as strings: path params are untyped.
const valuesOf = (value: fc.Arbitrary<string>): fc.Arbitrary<string[]> =>
  fc.array(value, { minLength: GROUPS, maxLength: GROUPS });

// Path pieces: dot segments, escapes, and characters the engine encodes.
const pathChars = [
  'a',
  'Z',
  '1',
  '/',
  '.',
  '%2e',
  '%2F',
  '%25',
  '%41',
  '%C3%A9',
  'é',
  ' ',
  '\\',
  '|',
  '^',
  '~',
  ':',
  '@',
  '%',
];

// Free-form path text, for spellings no pattern produces.
const loose: fc.Arbitrary<string> = fc
  .array(fc.constantFrom(...pathChars), { maxLength: 8 })
  .map((chars) => chars.join(''));

// A path for one of the table's states: its literals, generated group values, and a mutation.
const pathFor = (spec: Spec): fc.Arbitrary<string> =>
  fc
    .record({
      chain: fc.nat(spec.chains.length - 1),
      depth: fc.nat(2),
      values: valuesOf(valueOf()),
      encode: fc.boolean(),
      mutation: fc.constantFrom('none', 'none', 'slash', 'upper', 'tail'),
      tail: loose,
    })
    .map(({ chain, depth, values, encode, mutation, tail }) => {
      let index = 0;

      const path = spec.chains[chain]
        .slice(0, depth + 1)
        .flat()
        .map((piece) => {
          if (piece.kind === 'text') return piece.text.replace(/\\(.)/g, '$1');
          const raw = values[index++];

          return encode ? encodeURIComponent(raw) : raw;
        })
        .join('');

      if (mutation === 'slash') return `${path}/`;

      if (mutation === 'upper') return path.toUpperCase();

      if (mutation === 'tail') return `${path}${tail}`;

      return path;
    });

interface Scenario {
  spec: Spec;
  paths: string[];
}

const scenario: fc.Arbitrary<Scenario> = spec.chain((generated) =>
  fc.record({
    spec: fc.constant(generated),
    paths: fc.array(
      fc.oneof(
        pathFor(generated),
        loose.map((text) => `/${text}`),
      ),
      { minLength: 1, maxLength: 6 },
    ),
  }),
);

interface Verdict {
  client: Settled;
  server: Settled;
  trie: Settled;
  // The scan over the routes the trie expresses, as route-trie.differential.test.ts compares.
  expressed: Settled;
}

// Every verdict a table gives on one engine: the client plugin, the server scan and the trie.
const verdicts = (engine: EngineName, { spec, paths }: Scenario): Verdict[] =>
  withEngine(engine, () => {
    const router = routerFor(spec, tableOf(spec));
    const routes = compile(spec);
    const trie = compileRouteTrie(routes);
    const left = new Set(trie.inexpressible.map(({ route }) => route));
    const expressed = routes.filter((route) => !left.has(route));

    return paths.map((path) => ({
      client: settle(() => coreMatch(router, path)),
      server: settle(() => matchRoute(routes, path)),
      trie: settle(() => trie.match(path)),
      expressed: settle(() => matchRoute(expressed, path)),
    }));
  });

const strictSpec: Spec = {
  chains: [],
  config: { strict: true, caseInsensitive: false },
};

const paramsFor = (values: readonly string[]): RawParams =>
  Object.fromEntries(values.map((item, index) => [`p${index}`, item]));

const stateNames = (spec: Spec): string[] =>
  tableOf(spec).map(({ name }) => name);

// A '.*' group can match empty, which never formats; '.+' keeps every match formattable.
const nonEmptySpec = spec.map((generated): Spec => ({
  ...generated,
  chains: generated.chains.map((chain) =>
    chain.map((pieces) =>
      pieces.map((piece) =>
        piece.kind === 'group' && piece.regexp === '.*'
          ? { kind: 'group', regexp: '.+' }
          : piece,
      ),
    ),
  ),
}));

describe('urlPattern over generated tables and paths', () => {
  for (const engine of ['native', 'polyfill'] as const) {
    it(`client plugin, server scan and trie agree on ${engine} URLPattern`, () => {
      fc.assert(
        fc.property(scenario, (generated) => {
          for (const [index, verdict] of verdicts(
            engine,
            generated,
          ).entries()) {
            const path = generated.paths[index];
            assert.deepEqual(
              verdict.server,
              verdict.client,
              `server '${path}'`,
            );

            assert.deepEqual(verdict.trie, verdict.expressed, `trie '${path}'`);
          }
        }),
        runs,
      );
    });

    it(`formats an href the client and server match back on ${engine} URLPattern`, () => {
      fc.assert(
        fc.property(nonEmptySpec, valuesOf(valueOf()), (generated, values) =>
          withEngine(engine, () => {
            const router = routerFor(generated, tableOf(generated));
            const routes = compile(generated);
            const params = paramsFor(values);

            for (const name of stateNames(generated)) {
              const href = router.stateService.href(name, params);
              const route = routes.find((each) => each.name === name)!;
              assert.equal(formatRoute(route, params), href, name);

              if (href === null) continue;
              const matched = coreMatch(router, href);
              assert.notEqual(matched, null, `'${href}' matches`);
              assert.deepEqual(matchRoute(routes, href), matched, href);

              // A '.*' group of another state may take the path first, as with string urls.
              if (matched!.state === name)
                assert.equal(
                  router.stateService.href(name, matched!.params),
                  href,
                  `'${href}' formats back`,
                );
            }
          }),
        ),
        runs,
      );
    });

    it(`matches a decoded path as its encoded spelling matches on ${engine} URLPattern`, () => {
      // By design they differ on '/' and '~' (the ~2F path type), and on characters the engine
      // keeps as written but encodeURIComponent escapes: decoded, '%5B' and a literal '[' are one path.
      const values = valuesOf(valueOf(/[/~$+,:@|[]/));

      fc.assert(
        fc.property(spec, values, (generated, generatedValues) =>
          withEngine(engine, () => {
            const encoded = routerFor(generated, tableOf(generated));

            const decoded = routerFor(generated, tableOf(generated), {
              decoded: true,
            });

            const params = paramsFor(generatedValues);

            for (const name of stateNames(generated)) {
              const href = encoded.stateService.href(name, params);

              if (href === null) continue;
              // $location.path() decodes each segment.
              const path = href.split('/').map(decodeURIComponent).join('/');
              assert.deepEqual(
                settle(() => coreMatch(decoded, path)),
                settle(() => coreMatch(encoded, href)),
                `'${path}' as '${href}'`,
              );
            }
          }),
        ),
        runs,
      );
    });
  }

  it('formats no href for a value that spells a dot segment', () => {
    const table = (): RouteDeclaration[] => [
      { name: 'rest', url: urlPattern('/:rest(.*)') },
      { name: 'under', url: urlPattern('/x/:rest(.*)') },
    ];

    for (const engine of ['native', 'polyfill'] as const)
      withEngine(engine, () => {
        const router = routerFor(strictSpec, table());
        const routes = compileTable(table(), strictSpec.config);

        for (const name of ['rest', 'under'])
          for (const rest of ['.', '..', '%2e']) {
            const href = router.stateService.href(name, { rest });
            const route = routes.find((each) => each.name === name)!;
            assert.equal(formatRoute(route, { rest }), href, `${name} ${rest}`);
            // '%2e' formats escaped, as '%252e'.
            assert.equal(href === null, rest !== '%2e', `${name} ${rest}`);
          }
      });
  });

  it('native and polyfill URLPattern give the same verdicts', () => {
    // The polyfill reads a leading '//' as an authority, a documented limit.
    const collapsed = scenario.map(({ spec, paths }) => ({
      spec,
      paths: paths.map((path) => path.replace(/^\/+/, '/')),
    }));

    fc.assert(
      fc.property(collapsed, (generated) => {
        assert.deepEqual(
          verdicts('polyfill', generated),
          verdicts('native', generated),
        );
      }),
      runs,
    );
  });
});

// Fixed cases for the native/polyfill differences the generated runs found (#2578).
describe('urlPattern where native and polyfill URLPattern differ', () => {
  const strict = strictSpec;

  const slug = (): RouteDeclaration[] => [
    { name: 'slug', url: urlPattern('/by/:slug') },
  ];

  // Client and server verdicts for `path` over the slug table.
  const slugVerdict = (
    engine: EngineName,
    path: string,
    options?: RouterOptions,
  ): [client: Match | null, server: Match | null] =>
    withEngine(engine, () => [
      coreMatch(routerFor(strict, slug(), options), path),
      matchRoute(compileTable(slug(), strict.config), path),
    ]);

  // A documented polyfill limit: declaration doesn't compile group regexps.
  it('compiles a [^/] group regexp only on the polyfill, which skips the v flag', () => {
    const segment = (): RouteDeclaration[] => [
      { name: 'segment', url: urlPattern('/s/:id([^/]+)') },
    ];

    for (const run of [
      (): void => {
        routerFor(strict, segment());
      },
      (): void => {
        compileTable(segment(), strict.config);
      },
    ]) {
      assert.throws(() => withEngine('native', run), /'segment'/);
      assert.doesNotThrow(() => withEngine('polyfill', run));
    }

    // '/' escaped in the class compiles on both.
    for (const engine of ['native', 'polyfill'] as const)
      withEngine(engine, () =>
        routerFor(strict, [
          { name: 'segment', url: urlPattern('/s/:id([^\\/]+)') },
        ]),
      );
  });

  it('matches a decoded path with spaces and controls on either engine', () => {
    for (const engine of ['native', 'polyfill'] as const)
      for (const value of ['a ', 'a  ', 'a\tb', 'a\n', 'a\u0001'])
        assert.deepEqual(
          slugVerdict(engine, `/by/${value}`, { decoded: true })[0],
          { state: 'slug', params: { slug: value } },
          `${engine} ${JSON.stringify(value)}`,
        );
  });

  // A documented polyfill limit: it parses a leading '//' as an authority.
  it('matches a leading // on native URLPattern only, client and server alike', () => {
    const rest = (): RouteDeclaration[] => [
      { name: 'rest', url: urlPattern('/:rest(.*)') },
    ];

    const verdict = (engine: EngineName): [Match | null, Match | null] =>
      withEngine(engine, () => [
        coreMatch(routerFor(strict, rest()), '//a'),
        matchRoute(compileTable(rest(), strict.config), '//a'),
      ]);

    const match = { state: 'rest', params: { rest: '/a' } };

    assert.deepEqual(verdict('native'), [match, match]);
    assert.deepEqual(verdict('polyfill'), [null, null]);
  });

  it('rejects a literal backslash at declaration', () => {
    for (const pathname of ['/a\\\\b', '/a\\\\..', '/:x/\\\\', '/a\\'])
      assert.throws(() => urlPattern(pathname), /a literal '\\'/, pathname);

    // An escape of another character, and a backslash in a group regexp, stay.
    assert.doesNotThrow(() => urlPattern('/a\\:b/:id(\\d+)'));
  });

  it('matches a raw backslash on neither engine, and %5C on both', () => {
    const match = { state: 'slug', params: { slug: 'a\\b' } };

    for (const engine of ['native', 'polyfill'] as const) {
      assert.deepEqual(slugVerdict(engine, '/by/a\\b'), [null, null], engine);
      assert.deepEqual(slugVerdict(engine, '/by/a%5Cb'), [match, match]);
      // A decoded path spells %5C as '\'.
      assert.deepEqual(
        slugVerdict(engine, '/by/a\\b', { decoded: true })[0],
        match,
        `${engine} decoded`,
      );
    }
  });

  it('formats a backslash value as %5C, and a raw one as no href', () => {
    // A type core leaves unencoded.
    const rawType = {
      name: 'raw',
      encode: (value: string) => value,
      decode: (value: string) => value,
      is: () => true,
      equals: (a: string, b: string) => a === b,
      pattern: /[^/]*/,
      raw: true,
    };

    // Core takes a registered type's name; the server compiler takes the type.
    const table = (type: string | typeof rawType): RouteDeclaration[] => [
      { name: 'slug', url: urlPattern('/by/:slug') },
      {
        name: 'raw',
        url: urlPattern('/raw/:slug'),
        params: { slug: { type } },
      },
    ];

    for (const engine of ['native', 'polyfill'] as const)
      withEngine(engine, () => {
        const router = new UIRouter();
        router.urlService.config.type('raw', rawType);
        router.plugin(servicesPlugin);
        router.plugin(serverLocationPlugin);
        router.plugin(urlPatternPlugin);
        table('raw').forEach((state) => router.stateRegistry.register(state));
        const routes = compileTable(table(rawType), strict.config);

        for (const [name, value, href] of [
          ['slug', 'a\\b', '/by/a%5Cb'],
          ['slug', '\\..', '/by/%5C..'],
          ['raw', 'a\\b', null],
          ['raw', '\\..', null],
        ] as const) {
          const route = routes.find((each) => each.name === name)!;
          const params = { slug: value };
          const where = `${engine} ${name} ${value}`;
          assert.equal(router.stateService.href(name, params), href, where);
          assert.equal(formatRoute(route, params), href, where);
        }
      });
  });
});
