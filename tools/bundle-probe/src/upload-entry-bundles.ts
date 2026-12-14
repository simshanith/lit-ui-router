#!/usr/bin/env node
// Codecov bundle series per exported entry: rolldown (the vite-8-era
// consumer bundler) emits each entry minified with declared dependencies and
// peers external into .cache/bundle-stats/ (gitignored, outside dist/ — build
// outputs must never carry probe machinery), then the shared uploader ships one
// <prefix>-<label>-esm series per entry. Entries and labels derive from the
// exports map (see entries.ts); the optional prefix argument overrides the
// package name (series continuity). CODECOV_TOKEN unset stays the uploader's
// clean skip.
// Usage (from the package dir): upload-entry-bundles [prefix]
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { uploadBundleStats } from '@tools/build_and_test/src/upload-bundle-stats.ts';

import { bundleEntry, PRODUCTION_DEFINE } from './bundle.ts';
import type { PackageEntry } from './entries.ts';
import { readPackageProbe } from './entries.ts';

const CONCURRENCY = 4;

// Flat directory per entry: Codecov walks buildDir recursively, so nested
// labels like `ssr` and `ssr/client` would collide when uploaded concurrently.
export function entryStatsDir(
  statsRoot: string,
  index: number,
  label: string,
): string {
  return path.join(
    statsRoot,
    `${String(index)}-${label.replaceAll('/', '__')}`,
  );
}

async function uploadEntry(
  entry: PackageEntry,
  index: number,
  declared: string[],
  statsRoot: string,
  prefix: string,
): Promise<void> {
  const { label, file } = entry;

  let chunks;

  try {
    // annotations:false keeps registration side-effect modules in the measured
    // bytes, the same graph check-bundle-inputs probes.
    ({ chunks } = await bundleEntry(file, 'rolldown', {
      minify: true,
      external: declared,
      annotations: false,
      // Production define: the series tracks the bytes consumers ship. A
      // package with a `development` export condition emits a second, larger
      // build; it is deliberately not a separate series — nobody ships it, so
      // a size budget on it would be noise.
      define: PRODUCTION_DEFINE,
    }));
  } catch (error) {
    throw new Error(`failed to bundle entry "${label}" (${file})`, {
      cause: error,
    });
  }

  const dir = entryStatsDir(statsRoot, index, label);
  await mkdir(dir, { recursive: true });

  for (const chunk of chunks) {
    await writeFile(path.join(dir, chunk.name), chunk.code);
  }

  const uploaded = await uploadBundleStats({
    bundleName: `${prefix}-${label}-esm`,
    buildDir: dir,
    noManifest: true,
  });

  if (!uploaded) {
    throw new Error(`failed to prepare bundle stats for entry "${label}"`);
  }
}

const main = async (): Promise<void> => {
  const packageDir = process.cwd();

  const { name, declared, entries } = readPackageProbe(packageDir);

  const prefix = process.argv[2] ?? name;

  const statsRoot = path.join(packageDir, '.cache', 'bundle-stats');

  await rm(statsRoot, { recursive: true, force: true });

  console.log(
    `[bundle-probe] ${name}: uploading exported entries [${entries
      .map((entry) => entry.label)
      .join(', ')}] as ${prefix}-<label>-esm.`,
  );

  const queue = entries.map((entry, index) => ({ entry, index }));

  const worker = async (): Promise<void> => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      await uploadEntry(next.entry, next.index, declared, statsRoot, prefix);
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, entries.length) }, () =>
      worker(),
    ),
  );
};

if (import.meta.main) await main();
