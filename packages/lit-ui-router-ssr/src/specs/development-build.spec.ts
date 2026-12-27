import path from 'node:path';

import { bundleEntry, bundlers, DEVELOPMENT_DEFINE } from '@tools/bundle-probe';
import { describe, expect, it } from 'vitest';

// check:bundle probes each export's `default` target alone, and a router import used only by a development warning folds out of that one.

const packageDir = path.resolve(import.meta.dirname, '../..');

const routers = ['@uirouter/core', 'ui-router-runtime'];

const routersIn = async (
  file: string,
  bundler: (typeof bundlers)[number],
): Promise<string[]> => {
  const { inputs } = await bundleEntry(path.join(packageDir, file), bundler, {
    annotations: false,
    external: [
      'lit',
      '@lit-labs/ssr',
      '@lit-labs/ssr-client',
      '@oxc-project/runtime',
    ],
    define: DEVELOPMENT_DEFINE,
  });

  return routers.filter((name) =>
    inputs.some((id) => id.includes(`/${name}/`)),
  );
};

describe.each(bundlers)(
  'the development build of each entry (%s)',
  (bundler) => {
    it.each(['index', 'client', 'register'])(
      'loads neither router from %s',
      async (entry) => {
        expect(
          await routersIn(`dist/development/${entry}.js`, bundler),
        ).toEqual([]);
      },
    );

    it('finds a router where there is one, so the probe can see them', async () => {
      expect(
        await routersIn(
          'node_modules/lit-ui-router/dist/development/pure.js',
          bundler,
        ),
      ).toEqual(['@uirouter/core']);
    });
  },
);
