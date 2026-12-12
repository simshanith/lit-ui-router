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
// its byte ceiling. A trim that earns a lower ceiling lowers it here.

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

const URL_FORMAT = [
  'url-service.js',
  'url-matcher-factory.js',
  'state-url.js',
  'url-format.js',
];

const MEMORY_LOCATION = [
  'location-memory.js',
  'memory-location.js',
  'location-utils.js',
  'url-parts.js',
  ...URL_FORMAT,
];

const PUSH_STATE_LOCATION = [
  'location-push-state.js',
  'push-state-location.js',
  'browser-location.js',
  'location-utils.js',
  'url-parts.js',
  ...URL_FORMAT,
];

const NAVIGATION_LOCATION = [
  'location-navigation.js',
  'navigation-location.js',
  'push-state-location.js',
  'browser-location.js',
  'location-utils.js',
  'url-parts.js',
  ...URL_FORMAT,
];

const URL_RULES = ['url-rules.js', 'rules.js', 'url-matcher.js', ...URL_FORMAT];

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
    ceiling: { min: 28, gzip: 10.25 },
  },
  {
    label: 'headless + memory location',
    imports: [
      ['UIRouter', 'index'],
      ['memoryLocationPlugin', 'location-memory'],
    ],
    modules: [...HEADLESS, ...MEMORY_LOCATION],
    ceiling: { min: 38, gzip: 14 },
  },
  {
    label: 'headless + url rules',
    imports: [
      ['UIRouter', 'index'],
      ['urlRulesPlugin', 'url-rules'],
    ],
    modules: [...HEADLESS, ...URL_RULES],
    ceiling: { min: 41.75, gzip: 15.5 },
  },
  {
    label: 'headless + memory location + url rules',
    imports: [
      ['UIRouter', 'index'],
      ['memoryLocationPlugin', 'location-memory'],
      ['urlRulesPlugin', 'url-rules'],
    ],
    modules: [...HEADLESS, ...MEMORY_LOCATION, ...URL_RULES],
    ceiling: { min: 43.25, gzip: 16 },
  },
  {
    label: 'headless + push-state location',
    imports: [
      ['UIRouter', 'index'],
      ['pushStateLocationPlugin', 'location-push-state'],
    ],
    modules: [...HEADLESS, ...PUSH_STATE_LOCATION],
    ceiling: { min: 39.75, gzip: 14.75 },
  },
  {
    label: 'headless + push-state location + url rules',
    imports: [
      ['UIRouter', 'index'],
      ['pushStateLocationPlugin', 'location-push-state'],
      ['urlRulesPlugin', 'url-rules'],
    ],
    modules: [...HEADLESS, ...PUSH_STATE_LOCATION, ...URL_RULES],
    ceiling: { min: 45, gzip: 16.75 },
  },
  {
    label: 'headless + navigation location',
    imports: [
      ['UIRouter', 'index'],
      ['navigationLocationPlugin', 'location-navigation'],
    ],
    modules: [...HEADLESS, ...NAVIGATION_LOCATION],
    ceiling: { min: 44.25, gzip: 16 },
  },
  {
    label: 'headless + navigation location + url rules',
    imports: [
      ['UIRouter', 'index'],
      ['navigationLocationPlugin', 'location-navigation'],
      ['urlRulesPlugin', 'url-rules'],
    ],
    modules: [...HEADLESS, ...NAVIGATION_LOCATION, ...URL_RULES],
    ceiling: { min: 49.5, gzip: 18 },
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
    ceiling: { min: 8.5, gzip: 4 },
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
