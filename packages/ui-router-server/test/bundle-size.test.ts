import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path, { basename } from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

import { bundleEntry, bundlers, DEVELOPMENT_DEFINE } from '@tools/bundle-probe';
import { readPackageProbe } from '@tools/bundle-probe/entries';

// Entries derive from the exports map — new exports join the report without
// touching this file. Peers are the consumer's own installs; externalizing
// them prices only this package's code in the reported entries. The URL matcher
// is bundled with NO externals: its dependency-free claim must hold with
// nothing supplied from outside. Size is governed by the codecov
// bundle_analysis check, so entry sizes are reported as diagnostics, not
// gated. (History: the URL matcher once targeted the 10,240 B CloudFront
// Functions ceiling; that adapter line is abandoned and the number survives
// only as context in the diagnostics.)
const { declared, entries } = readPackageProbe(
  fileURLToPath(new URL('..', import.meta.url)),
);

const matcher = entries.find((entry) => entry.label === 'url-matcher');

const reported = entries.filter((entry) => entry !== matcher);

const root = entries.find((entry) => entry.label === 'index');

assert.ok(root, 'expected a root export');

const rootBuilds = [
  { build: 'production', file: root.file },
  {
    build: 'development',
    file: root.file.replace(/index\.js$/, 'development/index.js'),
  },
];

// Each module a handler bundles beside the root entry, as its entry label and dist file stem.
const COMPANIONS = [
  { label: 'fetch', stem: 'fetch' },
  { label: 'connect', stem: 'connect' },
  { label: 'hono', stem: 'hono' },
  { label: 'url-pattern/server', stem: 'url-pattern-server' },
] as const;

const probeDir = mkdtempSync(path.join(tmpdir(), 'server-router-'));

after(() => rmSync(probeDir, { recursive: true, force: true }));

// One module importing both, as a handler does: no export of either may be shaken away.
const combined = (file: string, stem: string): string => {
  const entry = path.join(
    probeDir,
    `${basename(path.dirname(file))}-${stem}.ts`,
  );

  const imported = (target: string): string => JSON.stringify(target);

  writeFileSync(
    entry,
    [
      `export * from ${imported(file)};`,
      `export * from ${imported(path.join(path.dirname(file), `${stem}.js`))};`,
    ].join('\n'),
  );

  return entry;
};

const gzipBytes = (code: string): number => gzipSync(code).byteLength;

const distDir = fileURLToPath(new URL('../dist/', import.meta.url));

// The modules the headless runtime router bundles (#2636): no location, url service or url rules.
const HEADLESS = [
  'runtime-glob.js',
  'runtime-globals.js',
  'runtime-hook-registry.js',
  'runtime-params.js',
  'runtime-path.js',
  'runtime-promise.js',
  'runtime-rejection.js',
  'runtime-router.js',
  'runtime-state-tree.js',
  'runtime-target-state.js',
  'runtime-transition-hook.js',
  'runtime-transition-service.js',
  'runtime-transition.js',
  'runtime-url-matcher.js',
  'state-url.js',
  'url-matcher.js',
];

// Each plugin combination's imports, and the module set it must bundle to exactly.
const RUNTIME_COMBINATIONS = [
  { label: 'headless', imports: [['UIRouter', 'runtime-router']], adds: [] },
  {
    label: 'headless + memory location',
    imports: [
      ['UIRouter', 'runtime-router'],
      ['memoryLocationPlugin', 'runtime-location'],
    ],
    adds: ['runtime-location.js', 'runtime-url-service.js', 'url-parts.js'],
  },
  {
    label: 'headless + url rules',
    imports: [
      ['UIRouter', 'runtime-router'],
      ['urlRulesPlugin', 'runtime-url-rules'],
    ],
    adds: ['runtime-url-rules.js', 'runtime-url-service.js'],
  },
  {
    label: 'headless + memory location + url rules',
    imports: [
      ['UIRouter', 'runtime-router'],
      ['memoryLocationPlugin', 'runtime-location'],
      ['urlRulesPlugin', 'runtime-url-rules'],
    ],
    adds: [
      'runtime-location.js',
      'runtime-url-rules.js',
      'runtime-url-service.js',
      'url-parts.js',
    ],
  },
] as const;

const runtimeProbe = (
  label: string,
  imports: readonly (readonly [string, string])[],
): string => {
  const probe = path.join(probeDir, `runtime-${label.replace(/\W+/g, '-')}.ts`);

  writeFileSync(
    probe,
    imports
      .map(
        ([name, module]) =>
          `export { ${name} } from ${JSON.stringify(path.join(distDir, `${module}.js`))};`,
      )
      .join('\n'),
  );

  return probe;
};

for (const bundler of bundlers) {
  describe(`bundle size (${bundler})`, () => {
    it('bundles the URL matcher from zero node_modules inputs', async (t) => {
      assert.ok(matcher, 'expected a url-matcher export');

      const { entry, inputs } = await bundleEntry(matcher.file, bundler, {
        minify: true,
      });

      t.diagnostic(
        `url-matcher: ${entry.bytes} B minified, ${gzipBytes(entry.code)} B gzip`,
      );
      const deps = inputs.filter((input) => input.includes('node_modules'));
      assert.deepEqual(deps, [], 'url-matcher pulled in dependencies');
    });

    it('bundles the ssr client without the server half', async () => {
      const client = entries.find((entry) => entry.label === 'ssr/client');
      assert.ok(client, 'expected an ssr/client export');

      const { inputs } = await bundleEntry(client.file, bundler, {
        external: declared,
      });

      const server = inputs.filter((input) =>
        /[/\\](ssr|dehydrate)\.js$/.test(input),
      );

      assert.deepEqual(server, [], 'ssr/client pulled in the server entry');
      assert.ok(
        inputs.some((input) => input.endsWith('resolve-payload.js')),
        'expected the shared payload module among the inputs',
      );
    });

    it('bundles the ssr entry without the prerender loop or the resolver', async () => {
      const ssr = entries.find((entry) => entry.label === 'ssr');
      assert.ok(ssr, 'expected an ssr export');

      const { inputs } = await bundleEntry(ssr.file, bundler, {
        external: declared,
      });

      const loop = inputs.filter((input) =>
        /[/\\](prerender|index|server-router)\.js$/.test(input),
      );

      assert.deepEqual(loop, [], 'ssr pulled in the prerender loop');
    });

    it('keeps URLPattern code out of the entries that take a string table', async () => {
      for (const label of [
        'index',
        'redirects',
        'headless',
        'fetch',
        'connect',
        'hono',
        'url-matcher',
        'strategies/simulate',
      ]) {
        const entry = entries.find((candidate) => candidate.label === label);
        assert.ok(entry, `expected a ${label} export`);

        const { inputs } = await bundleEntry(entry.file, bundler, {
          external: declared,
        });

        assert.deepEqual(
          inputs.filter((input) => /[/\\]url-pattern[^/\\]*\.js$/.test(input)),
          [],
          `${label} pulled in URLPattern code`,
        );
      }
    });

    it('bundles the url-pattern declarations and client plugin without the server compiler', async () => {
      const server =
        /[/\\](url-pattern-server|url-matcher|redirects|regexp-slash)\.js$/;

      for (const [label, own] of [
        ['url-pattern', ['url-pattern.js']],
        [
          'url-pattern/client',
          [
            'url-pattern-client.js',
            'url-pattern.js',
            'slash-policies.js',
            'trailing-slash.js',
          ],
        ],
      ] as const) {
        const entry = entries.find((candidate) => candidate.label === label);
        assert.ok(entry, `expected a ${label} export`);

        const { inputs } = await bundleEntry(entry.file, bundler, {
          external: declared,
        });

        assert.deepEqual(
          inputs.filter((input) => server.test(input)),
          [],
          `${label} pulled in the server compiler`,
        );
        assert.deepEqual(
          new Set(inputs.map((input) => input.split(/[/\\]/).pop())),
          new Set(own),
        );
      }
    });

    // The plugin rides along on purpose: urlPatternCompiler.plugin serves the simulate strategy.
    it('bundles the url-pattern compiler from the declarations, the plugin and the matcher tier only', async () => {
      const entry = entries.find(
        (candidate) => candidate.label === 'url-pattern/server',
      );

      assert.ok(entry, 'expected a url-pattern/server export');

      const { inputs } = await bundleEntry(entry.file, bundler, {
        external: declared,
      });

      assert.deepEqual(
        new Set(inputs.map((input) => input.split(/[/\\]/).pop())),
        new Set([
          'url-pattern-server.js',
          'url-pattern-client.js',
          'url-pattern.js',
          'slash-policies.js',
          'trailing-slash.js',
          'url-matcher.js',
          'regexp-slash.js',
        ]),
      );
    });

    it('bundles urlPatternMatcherCompiler alone without the client plugin', async () => {
      const entry = entries.find(
        (candidate) => candidate.label === 'url-pattern/server',
      );

      assert.ok(entry, 'expected a url-pattern/server export');

      for (const [name, plugin] of [
        ['urlPatternCompiler', true],
        ['urlPatternMatcherCompiler', false],
      ] as const) {
        const probe = path.join(probeDir, `${name}.ts`);

        writeFileSync(
          probe,
          `export { ${name} } from ${JSON.stringify(entry.file)};`,
        );

        const { chunks } = await bundleEntry(probe, bundler, {
          external: declared,
        });

        const code = chunks.map((chunk) => chunk.code).join('\n');

        assert.equal(
          code.includes('url-pattern-client.js') ||
            /\bUrlPatternMatcher\b/.test(code),
          plugin,
          `${name} ${plugin ? 'lost' : 'bundled'} the client plugin`,
        );
      }
    });

    // A single-file bundler inlines every import(), so nothing the root entry, an adapter or the url-pattern compiler reaches may import core.
    for (const { build, file } of rootBuilds) {
      for (const companion of [undefined, ...COMPANIONS]) {
        const probe = companion ? `root + ${companion.label}` : 'root';

        it(`bundles ${probe} (${build}) into one chunk without @uirouter/core`, async () => {
          const entry = companion ? combined(file, companion.stem) : file;

          const { chunks, inputs } = await bundleEntry(entry, bundler, {
            annotations: false,
            define: DEVELOPMENT_DEFINE,
          });

          assert.deepEqual(
            inputs.filter((input) => input.includes('@uirouter/core')),
            [],
          );

          assert.deepEqual(
            chunks.map((chunk) => chunk.name),
            [basename(entry).replace(/\.ts$/, '.js')],
          );
          assert.doesNotMatch(chunks[0]?.code ?? '', /@uirouter\/core/);
        });
      }
    }

    // Client tree-shaking is the runtime's goal: a plugin's module enters a bundle only when it is imported.
    for (const { label, imports, adds } of RUNTIME_COMBINATIONS) {
      it(`bundles the runtime router's ${label} combination from its own modules only`, async (t) => {
        const probe = runtimeProbe(label, imports);

        const { inputs } = await bundleEntry(probe, bundler, {
          annotations: false,
          define: DEVELOPMENT_DEFINE,
        });

        assert.deepEqual(
          new Set(
            inputs
              .map((input) => basename(input))
              .filter((name) => name !== basename(probe)),
          ),
          new Set([...HEADLESS, ...adds]),
        );

        const { entry } = await bundleEntry(probe, bundler, { minify: true });

        t.diagnostic(
          `runtime ${label}: ${entry.bytes} B minified, ${gzipBytes(entry.code)} B gzip`,
        );
      });
    }

    it('reports the remaining entry sizes (visibility, not a gate)', async (t) => {
      for (const { label, file } of reported) {
        const { entry } = await bundleEntry(file, bundler, {
          minify: true,
          external: declared,
        });

        t.diagnostic(
          `${label}: ${entry.bytes} B minified, ${gzipBytes(entry.code)} B gzip`,
        );
      }
    });
  });
}
