import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path, { basename } from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

import { bundleEntry, bundlers, PRODUCTION_DEFINE } from '@tools/bundle-probe';

// Client tree-shaking is the runtime's goal (#2636): a plugin's modules enter
// a bundle only when its entry is imported, and each combination stays under
// its byte ceiling. A trim that earns a lower ceiling lowers it here; a raise
// gives its reason in the commit, not in a comment.

const distDir = fileURLToPath(new URL('../dist/', import.meta.url));

const KIB = 1024;

// The modules the headless router bundles: no url compilation, location, url service or url rules.
const HEADLESS = [
  'index.js',
  'compiled-param.js',
  'glob.js',
  'globals.js',
  'hook-registry.js',
  'params.js',
  'path.js',
  'promise.js',
  'rejection.js',
  'router.js',
  'state-tree.js',
  'target-state.js',
  'transition-hook.js',
  'transition-service.js',
  'transition.js',
];

const MEMORY_LOCATION = [
  'location-memory.js',
  'memory-location.js',
  'url-parts.js',
  'url-service.js',
];

// The browser locations' rollback dispatch, and the memory location's config and query parser.
const MEMORY_HISTORY_LOCATION = [
  'location-memory-history.js',
  'memory-history-location.js',
  'browser-location.js',
  'memory-location.js',
  'url-parts.js',
  'url-service.js',
];

const URL_RULES = [
  'url-rules.js',
  'rules.js',
  'url-service.js',
  'url-matcher-factory.js',
  'state-url.js',
  'url-format.js',
  'url-matcher.js',
];

// memory-location.js for its query parser alone; the memory service shakes out.
const HASH_LOCATION = [
  'location-hash.js',
  'hash-location.js',
  'browser-location.js',
  'memory-location.js',
  'url-parts.js',
  'url-service.js',
];

// memory-location.js for its query parser alone; the memory service shakes out.
const PUSH_STATE_LOCATION = [
  'location-push-state.js',
  'push-state-location.js',
  'browser-location.js',
  'memory-location.js',
  'url-parts.js',
  'url-service.js',
];

// memory-location.js for its query parser alone; push-state stays out unless the caller passes it as the fallback.
const NAVIGATION_LOCATION = [
  'location-navigation.js',
  'navigation-location.js',
  'browser-location.js',
  'memory-location.js',
  'url-parts.js',
  'url-service.js',
];

// The precommit option's module enters only with its own entry.
const NAVIGATION_PRECOMMIT = [
  'location-navigation-precommit.js',
  'navigation-precommit.js',
];

// memory-location.js for its query parser alone; hash-location.js lends only types.
const HASH_HISTORY_LOCATION = [
  'location-hash-history.js',
  'hash-history-location.js',
  'hash-url.js',
  'browser-location.js',
  'memory-location.js',
  'url-parts.js',
  'url-service.js',
];

// The navigation location with fragment urls; the hash-history fallback stays out unless the caller passes it.
const HASH_NAVIGATION_LOCATION = [
  'location-hash-navigation.js',
  'hash-navigation-location.js',
  'hash-url.js',
  ...NAVIGATION_LOCATION.filter((name) => name !== 'location-navigation.js'),
];

const CUSTOM_URL_MATCHERS = [
  'custom-url-matchers.js',
  'custom-url-matchers-plugin.js',
];

const LAZY_LOAD = ['lazy-load.js', 'future-states.js'];

const VIEWS = ['views.js', 'view-service.js'];

const RESOLVES = ['resolves.js', 'resolve-context.js'];

const TRACE = ['trace.js', 'trace-plugin.js'];

// The tracker itself is the shared source ui-router-signals, -mobx and -effect inline too; the router stays out.
const TRANSITION_STATUS = ['transition-status.js', 'transition-reject-type.js'];

// Compat imports every plugin's module and the hash, push-state and navigation entries, but not the location-memory entry; minifying drops what its exports don't reach.
const COMPAT = [
  ...new Set([
    ...HEADLESS,
    ...MEMORY_LOCATION.filter((name) => name !== 'location-memory.js'),
    ...HASH_LOCATION,
    ...PUSH_STATE_LOCATION,
    ...NAVIGATION_LOCATION,
    ...URL_RULES,
    'on-invalid.js',
    'invalid-target.js',
    ...LAZY_LOAD,
    ...VIEWS,
    ...RESOLVES,
    ...TRACE,
    'custom-url-matchers-plugin.js',
    'param-declarations.js',
    'path-utils.js',
    'plugin-helpers.js',
    'compat.js',
  ]),
];

interface Combination {
  readonly label: string;
  /** Each import as its name and the dist entry it comes from. */
  readonly imports: readonly (readonly [name: string, entry: string])[];
  /** The exact module set the combination bundles. */
  readonly modules: readonly string[];
  /** Minified and gzip ceilings, in KiB. */
  readonly ceiling: { readonly min: number; readonly gzip: number };
}

const COMBINATIONS: readonly Combination[] = [
  {
    label: 'headless',
    imports: [['UIRouter', 'index']],
    modules: HEADLESS,
    ceiling: { min: 22.75, gzip: 8.5 },
  },
  {
    label: 'headless + onInvalid',
    imports: [
      ['UIRouter', 'index'],
      ['onInvalidPlugin', 'on-invalid'],
    ],
    modules: [...HEADLESS, 'on-invalid.js', 'invalid-target.js'],
    ceiling: { min: 23.5, gzip: 8.75 },
  },
  {
    label: 'headless + go after abort',
    imports: [
      ['UIRouter', 'index'],
      ['goAfterAbortPlugin', 'go-after-abort'],
    ],
    modules: [...HEADLESS, 'go-after-abort.js'],
    ceiling: { min: 22.75, gzip: 8.5 },
  },
  {
    label: 'headless + lazy load',
    imports: [
      ['UIRouter', 'index'],
      ['lazyLoadPlugin', 'lazy-load'],
    ],
    modules: [...HEADLESS, ...LAZY_LOAD],
    ceiling: { min: 24.25, gzip: 9 },
  },
  {
    label: 'headless + memory location + url rules + lazy load',
    imports: [
      ['UIRouter', 'index'],
      ['memoryLocationPlugin', 'location-memory'],
      ['urlRulesPlugin', 'url-rules'],
      ['lazyLoadPlugin', 'lazy-load'],
    ],
    modules: [...HEADLESS, ...MEMORY_LOCATION, ...URL_RULES, ...LAZY_LOAD],
    ceiling: { min: 41, gzip: 15.25 },
  },
  {
    label: 'headless + memory location',
    imports: [
      ['UIRouter', 'index'],
      ['memoryLocationPlugin', 'location-memory'],
    ],
    modules: [...HEADLESS, ...MEMORY_LOCATION],
    // 25673 bytes, over the 25 KiB target #2636 sets for a headless router with a location since the #3086 fix.
    ceiling: { min: 25.25, gzip: 9.25 },
  },
  {
    label: 'headless + memory-history location',
    imports: [
      ['UIRouter', 'index'],
      ['memoryHistoryLocationPlugin', 'location-memory-history'],
    ],
    modules: [...HEADLESS, ...MEMORY_HISTORY_LOCATION],
    ceiling: { min: 26.75, gzip: 9.75 },
  },
  {
    label: 'headless + memory-history location + url rules',
    imports: [
      ['UIRouter', 'index'],
      ['memoryHistoryLocationPlugin', 'location-memory-history'],
      ['urlRulesPlugin', 'url-rules'],
    ],
    modules: [...HEADLESS, ...MEMORY_HISTORY_LOCATION, ...URL_RULES],
    ceiling: { min: 40.75, gzip: 15.25 },
  },
  {
    label: 'headless + url rules',
    imports: [
      ['UIRouter', 'index'],
      ['urlRulesPlugin', 'url-rules'],
    ],
    modules: [...HEADLESS, ...URL_RULES],
    ceiling: { min: 37.75, gzip: 14.25 },
  },
  {
    label: 'headless + views',
    imports: [
      ['UIRouter', 'index'],
      ['viewsPlugin', 'views'],
    ],
    modules: [...HEADLESS, ...VIEWS],
    ceiling: { min: 27.75, gzip: 10.25 },
  },
  {
    label: 'headless + memory location + views',
    imports: [
      ['UIRouter', 'index'],
      ['memoryLocationPlugin', 'location-memory'],
      ['viewsPlugin', 'views'],
    ],
    modules: [...HEADLESS, ...MEMORY_LOCATION, ...VIEWS],
    // The memory location bundles no url compilation (#2706).
    ceiling: { min: 30.25, gzip: 11.25 },
  },
  {
    label: 'headless + resolves',
    imports: [
      ['UIRouter', 'index'],
      ['resolvesPlugin', 'resolves'],
    ],
    modules: [...HEADLESS, ...RESOLVES],
    ceiling: { min: 30, gzip: 11 },
  },
  {
    label: 'headless + memory location + views + resolves',
    imports: [
      ['UIRouter', 'index'],
      ['memoryLocationPlugin', 'location-memory'],
      ['viewsPlugin', 'views'],
      ['resolvesPlugin', 'resolves'],
    ],
    modules: [...HEADLESS, ...MEMORY_LOCATION, ...VIEWS, ...RESOLVES],
    ceiling: { min: 37.5, gzip: 13.5 },
  },
  {
    label: 'headless + memory location + url rules + views + resolves',
    imports: [
      ['UIRouter', 'index'],
      ['memoryLocationPlugin', 'location-memory'],
      ['urlRulesPlugin', 'url-rules'],
      ['viewsPlugin', 'views'],
      ['resolvesPlugin', 'resolves'],
    ],
    modules: [
      ...new Set([
        ...HEADLESS,
        ...MEMORY_LOCATION,
        ...URL_RULES,
        ...VIEWS,
        ...RESOLVES,
      ]),
    ],
    ceiling: { min: 51.5, gzip: 19 },
  },
  {
    label: 'headless + memory location + url rules',
    imports: [
      ['UIRouter', 'index'],
      ['memoryLocationPlugin', 'location-memory'],
      ['urlRulesPlugin', 'url-rules'],
    ],
    modules: [...HEADLESS, ...MEMORY_LOCATION, ...URL_RULES],
    ceiling: { min: 39.25, gzip: 14.75 },
  },
  {
    label: 'headless + memory location + url rules, by withPlugins',
    imports: [
      ['UIRouter', 'index'],
      ['withPlugins', 'installed'],
      ['memoryLocationPlugin', 'location-memory'],
      ['urlRulesPlugin', 'url-rules'],
    ],
    modules: [...HEADLESS, 'installed.js', ...MEMORY_LOCATION, ...URL_RULES],
    ceiling: { min: 39.5, gzip: 14.75 },
  },
  {
    label: 'headless + the url accessors',
    imports: [
      ['UIRouter', 'index'],
      ['requireUrlService', 'installed'],
      ['requireUrlRules', 'installed'],
    ],
    modules: [...HEADLESS, 'installed.js'],
    ceiling: { min: 23, gzip: 8.5 },
  },
  {
    label: 'headless + hash location',
    imports: [
      ['UIRouter', 'index'],
      ['hashLocationPlugin', 'location-hash'],
    ],
    modules: [...HEADLESS, ...HASH_LOCATION],
    ceiling: { min: 26.5, gzip: 9.75 },
  },
  {
    label: 'headless + hash location + url rules',
    imports: [
      ['UIRouter', 'index'],
      ['hashLocationPlugin', 'location-hash'],
      ['urlRulesPlugin', 'url-rules'],
    ],
    modules: [...HEADLESS, ...HASH_LOCATION, ...URL_RULES],
    ceiling: { min: 40.75, gzip: 15.25 },
  },
  {
    label: 'headless + push-state location',
    imports: [
      ['UIRouter', 'index'],
      ['pushStateLocationPlugin', 'location-push-state'],
    ],
    modules: [...HEADLESS, ...PUSH_STATE_LOCATION],
    ceiling: { min: 26.75, gzip: 9.75 },
  },
  {
    label: 'headless + push-state location + url rules',
    imports: [
      ['UIRouter', 'index'],
      ['pushStateLocationPlugin', 'location-push-state'],
      ['urlRulesPlugin', 'url-rules'],
    ],
    modules: [...HEADLESS, ...PUSH_STATE_LOCATION, ...URL_RULES],
    ceiling: { min: 40.75, gzip: 15.25 },
  },
  {
    label: 'headless + navigation location',
    imports: [
      ['UIRouter', 'index'],
      ['navigationLocationPlugin', 'location-navigation'],
    ],
    modules: [...HEADLESS, ...NAVIGATION_LOCATION],
    ceiling: { min: 31.5, gzip: 11.5 },
  },
  {
    label: 'headless + navigation location + url rules',
    imports: [
      ['UIRouter', 'index'],
      ['navigationLocationPlugin', 'location-navigation'],
      ['urlRulesPlugin', 'url-rules'],
    ],
    modules: [...HEADLESS, ...NAVIGATION_LOCATION, ...URL_RULES],
    ceiling: { min: 45.5, gzip: 16.75 },
  },
  {
    label: 'headless + navigation location + precommit',
    imports: [
      ['UIRouter', 'index'],
      ['navigationLocationPlugin', 'location-navigation'],
      ['navigationPrecommit', 'location-navigation-precommit'],
    ],
    modules: [...HEADLESS, ...NAVIGATION_LOCATION, ...NAVIGATION_PRECOMMIT],
    ceiling: { min: 33.25, gzip: 12 },
  },
  {
    label: 'headless + hash-history location',
    imports: [
      ['UIRouter', 'index'],
      ['hashHistoryLocationPlugin', 'location-hash-history'],
    ],
    modules: [...HEADLESS, ...HASH_HISTORY_LOCATION],
    ceiling: { min: 26.75, gzip: 9.75 },
  },
  {
    label: 'headless + hash-history location + url rules',
    imports: [
      ['UIRouter', 'index'],
      ['hashHistoryLocationPlugin', 'location-hash-history'],
      ['urlRulesPlugin', 'url-rules'],
    ],
    modules: [...HEADLESS, ...HASH_HISTORY_LOCATION, ...URL_RULES],
    ceiling: { min: 40.75, gzip: 15.25 },
  },
  {
    label: 'headless + hash-navigation location',
    imports: [
      ['UIRouter', 'index'],
      ['hashNavigationLocationPlugin', 'location-hash-navigation'],
    ],
    modules: [...HEADLESS, ...HASH_NAVIGATION_LOCATION],
    ceiling: { min: 31.75, gzip: 11.5 },
  },
  {
    label: 'headless + hash-navigation location + hash-history fallback',
    imports: [
      ['UIRouter', 'index'],
      ['hashNavigationLocationPlugin', 'location-hash-navigation'],
      ['hashHistoryLocationPlugin', 'location-hash-history'],
    ],
    modules: [
      ...new Set([
        ...HEADLESS,
        ...HASH_NAVIGATION_LOCATION,
        ...HASH_HISTORY_LOCATION,
      ]),
    ],
    ceiling: { min: 32.75, gzip: 11.75 },
  },
  {
    label: 'headless + hash-navigation location + url rules',
    imports: [
      ['UIRouter', 'index'],
      ['hashNavigationLocationPlugin', 'location-hash-navigation'],
      ['urlRulesPlugin', 'url-rules'],
    ],
    modules: [...HEADLESS, ...HASH_NAVIGATION_LOCATION, ...URL_RULES],
    ceiling: { min: 45.75, gzip: 17 },
  },
  {
    label: 'headless + hash-navigation location + precommit',
    imports: [
      ['UIRouter', 'index'],
      ['hashNavigationLocationPlugin', 'location-hash-navigation'],
      ['navigationPrecommit', 'location-navigation-precommit'],
    ],
    modules: [
      ...HEADLESS,
      ...HASH_NAVIGATION_LOCATION,
      ...NAVIGATION_PRECOMMIT,
    ],
    ceiling: { min: 33.5, gzip: 12.25 },
  },
  {
    label: 'headless + trace',
    imports: [
      ['UIRouter', 'index'],
      ['tracePlugin', 'trace'],
    ],
    modules: [...HEADLESS, ...TRACE],
    ceiling: { min: 26.5, gzip: 10 },
  },
  {
    label: 'headless + views + trace',
    imports: [
      ['UIRouter', 'index'],
      ['viewsPlugin', 'views'],
      ['tracePlugin', 'trace'],
    ],
    modules: [...HEADLESS, ...VIEWS, ...TRACE],
    ceiling: { min: 31.5, gzip: 11.75 },
  },
  {
    label: 'headless + memory location + url rules + views + resolves + trace',
    imports: [
      ['UIRouter', 'index'],
      ['memoryLocationPlugin', 'location-memory'],
      ['urlRulesPlugin', 'url-rules'],
      ['viewsPlugin', 'views'],
      ['resolvesPlugin', 'resolves'],
      ['tracePlugin', 'trace'],
    ],
    modules: [
      ...new Set([
        ...HEADLESS,
        ...MEMORY_LOCATION,
        ...URL_RULES,
        ...VIEWS,
        ...RESOLVES,
        ...TRACE,
      ]),
    ],
    ceiling: { min: 55.25, gzip: 20.5 },
  },
  {
    label: 'headless + memory location + custom url matchers',
    imports: [
      ['UIRouter', 'index'],
      ['memoryLocationPlugin', 'location-memory'],
      ['customUrlMatchersPlugin', 'custom-url-matchers'],
    ],
    modules: [
      ...new Set([
        ...HEADLESS,
        ...MEMORY_LOCATION,
        // The plugin installs the url rules itself, without their entry.
        ...URL_RULES.filter((name) => name !== 'url-rules.js'),
        ...CUSTOM_URL_MATCHERS,
      ]),
    ],
    ceiling: { min: 40.25, gzip: 15 },
  },
  {
    label:
      'headless + memory location + url rules + views + custom url matchers',
    imports: [
      ['UIRouter', 'index'],
      ['memoryLocationPlugin', 'location-memory'],
      ['urlRulesPlugin', 'url-rules'],
      ['viewsPlugin', 'views'],
      ['customUrlMatchersPlugin', 'custom-url-matchers'],
    ],
    modules: [
      ...new Set([
        ...HEADLESS,
        ...MEMORY_LOCATION,
        ...URL_RULES,
        ...VIEWS,
        ...CUSTOM_URL_MATCHERS,
      ]),
    ],
    ceiling: { min: 45.25, gzip: 17 },
  },
  {
    label: 'compat',
    imports: [['UIRouter', 'compat']],
    modules: COMPAT,
    // Url rules, lazy load and tracePlugin enter a compat bundle only through its location plugins; the trace singleton is the entry's own.
    ceiling: { min: 28.75, gzip: 10.5 },
  },
  {
    label: 'compat + memory location',
    imports: [
      ['UIRouter', 'compat'],
      ['memoryLocationPlugin', 'compat'],
    ],
    modules: COMPAT,
    ceiling: { min: 52.75, gzip: 19.75 },
  },
  {
    label: 'compat + hash location',
    imports: [
      ['UIRouter', 'compat'],
      ['hashLocationPlugin', 'compat'],
    ],
    modules: COMPAT,
    ceiling: { min: 54.25, gzip: 20.25 },
  },
  {
    label: 'compat + push-state location',
    imports: [
      ['UIRouter', 'compat'],
      ['pushStateLocationPlugin', 'compat'],
    ],
    modules: COMPAT,
    ceiling: { min: 54.25, gzip: 20.25 },
  },
  {
    label: 'compat + navigation location',
    imports: [
      ['UIRouter', 'compat'],
      ['navigationLocationPlugin', 'compat'],
    ],
    modules: COMPAT,
    ceiling: { min: 59, gzip: 21.75 },
  },
  {
    label: 'headless + transition status',
    imports: [
      ['UIRouter', 'index'],
      ['trackTransitionStatus', 'transition-status'],
    ],
    modules: [...HEADLESS, ...TRANSITION_STATUS],
    ceiling: { min: 23, gzip: 8.5 },
  },
  {
    label: 'transition-status',
    imports: [['trackTransitionStatus', 'transition-status']],
    modules: TRANSITION_STATUS,
    ceiling: { min: 0.5, gzip: 0.5 },
  },
  {
    label: 'url-matcher',
    imports: [
      ['urlMatcherFactory', 'url-matcher'],
      ['exec', 'url-matcher'],
      ['format', 'url-matcher'],
      ['compare', 'url-matcher'],
    ],
    modules: ['url-matcher.js', 'url-format.js', 'compiled-param.js'],
    ceiling: { min: 7.25, gzip: 3.5 },
  },
];

const probeDir = mkdtempSync(path.join(tmpdir(), 'ui-router-runtime-'));

after(() => rmSync(probeDir, { recursive: true, force: true }));

const probe = ({ label, imports }: Combination): string => {
  const file = path.join(probeDir, `${label.replace(/\W+/g, '-')}.ts`);

  writeFileSync(
    file,
    imports
      .map(
        ([name, entry]) =>
          `export { ${name} } from ${JSON.stringify(path.join(distDir, `${entry}.js`))};`,
      )
      .join('\n'),
  );

  return file;
};

for (const bundler of bundlers) {
  describe(`bundle size (${bundler})`, () => {
    for (const combination of COMBINATIONS) {
      const { label, modules, ceiling } = combination;

      it(`bundles ${label} from its own modules only, under ${ceiling.min} / ${ceiling.gzip} KiB`, async (t) => {
        const file = probe(combination);

        const { inputs } = await bundleEntry(file, bundler, {
          annotations: false,
          define: PRODUCTION_DEFINE,
        });

        assert.deepEqual(
          new Set(
            inputs
              .map((input) => basename(input))
              .filter((name) => name !== basename(file)),
          ),
          new Set(modules),
        );

        const { entry } = await bundleEntry(file, bundler, {
          minify: true,
          define: PRODUCTION_DEFINE,
        });

        const gzip = gzipSync(entry.code).byteLength;

        t.diagnostic(`${label}: ${entry.bytes} B minified, ${gzip} B gzip`);
        assert.ok(
          entry.bytes <= ceiling.min * KIB,
          `${label}: ${entry.bytes} B minified, over ${ceiling.min} KiB`,
        );
        assert.ok(
          gzip <= ceiling.gzip * KIB,
          `${label}: ${gzip} B gzip, over ${ceiling.gzip} KiB`,
        );
      });
    }
  });
}
