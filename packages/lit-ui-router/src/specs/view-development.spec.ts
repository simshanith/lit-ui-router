import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { bundleEntry, bundlers, DEVELOPMENT_DEFINE } from '@tools/bundle-probe';
import { describe, expect, it } from 'vitest';

// check:bundle probes each export's `default` target alone, and a router import used only by a development warning folds out of that one.

const packageDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..',
);

// SAFETY: every entry this spec names publishes a development build, and ./view claims what it is free of
const { exports: entries, bundleProbe } = JSON.parse(
  readFileSync(path.join(packageDir, 'package.json'), 'utf8'),
) as {
  exports: Record<string, { development: string }>;
  bundleProbe: Record<'./view', { free: string[] }>;
};

const { free } = bundleProbe['./view'];

const claimedModules = async (
  subpath: './pure' | './runtime/pure' | './view',
  bundler: (typeof bundlers)[number],
) => {
  const { inputs } = await bundleEntry(
    path.join(packageDir, entries[subpath].development),
    bundler,
    {
      annotations: false,
      external: ['lit', '@oxc-project/runtime'],
      define: DEVELOPMENT_DEFINE,
    },
  );

  return inputs.filter((id) => free.some((name) => id.includes(`/${name}/`)));
};

describe.each(bundlers)(
  'the development build of each entry (%s)',
  (bundler) => {
    it('loads nothing lit-ui-router/view claims to be free of', async () => {
      expect(await claimedModules('./view', bundler)).toEqual([]);
    });

    it.each(['./pure', './runtime/pure'] as const)(
      'loads one from %s, so the probe can see them',
      async (subpath) => {
        expect(await claimedModules(subpath, bundler)).not.toEqual([]);
      },
    );
  },
);
