import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

import { bundleEntry, bundlers, DEVELOPMENT_DEFINE } from '@tools/bundle-probe';
import { readPackageProbe } from '@tools/bundle-probe/entries';

// Entries derive from the exports map — new exports join the report without
// touching this file. Peers are the consumer's own installs; externalizing
// them prices only this package's code in the reported entries. The matcher
// is bundled with NO externals: its dependency-free claim must hold with
// nothing supplied from outside. Size is governed by the codecov
// bundle_analysis check, so entry sizes are reported as diagnostics, not
// gated. (History: the matcher once targeted the 10,240 B CloudFront
// Functions ceiling; that adapter line is abandoned and the number survives
// only as context in the diagnostics.)
const { declared, entries } = readPackageProbe(
  fileURLToPath(new URL('..', import.meta.url)),
);

const matcher = entries.find((entry) => entry.label === 'matcher');

const reported = entries.filter((entry) => entry !== matcher);

const gzipBytes = (code: string): number => gzipSync(code).byteLength;

for (const bundler of bundlers) {
  describe(`bundle size (${bundler})`, () => {
    it('bundles the matcher tier from zero node_modules inputs', async (t) => {
      assert.ok(matcher, 'expected a matcher export');

      const { entry, inputs } = await bundleEntry(matcher.file, bundler, {
        minify: true,
      });

      t.diagnostic(
        `matcher: ${entry.bytes} B minified, ${gzipBytes(entry.code)} B gzip`,
      );
      const deps = inputs.filter((input) => input.includes('node_modules'));
      assert.deepEqual(deps, [], 'matcher tier pulled in dependencies');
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
        /[/\\](prerender|index)\.js$/.test(input),
      );

      assert.deepEqual(loop, [], 'ssr pulled in the prerender loop');
    });

    it('keeps URLPattern code out of the entries that take a string table', async () => {
      for (const label of [
        'index',
        'redirects',
        'simulate',
        'fetch',
        'matcher',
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
        ['url-pattern/client', ['url-pattern-client.js', 'url-pattern.js']],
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

    // A single-file bundler inlines every import(), so the entry must have none that reaches core.
    it('bundles matcher-router into one chunk that never imports @uirouter/core', async () => {
      const router = entries.find((entry) => entry.label === 'matcher-router');
      assert.ok(router, 'expected a matcher-router export');

      const { chunks } = await bundleEntry(router.file, bundler, {
        external: declared,
        annotations: false,
        define: DEVELOPMENT_DEFINE,
      });

      assert.deepEqual(
        chunks.map((chunk) => chunk.name),
        ['matcher-router.js'],
      );
      assert.deepEqual(chunks[0]?.externalImports, []);
      assert.doesNotMatch(chunks[0]?.code ?? '', /@uirouter\/core/);
    });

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
