#!/usr/bin/env node
// Uploads bundle stats to Codecov from the built dist/ (turbo codecov:bundle,
// uncached) so the upload runs even when the vite build is a cache replay.
// Usage: node upload-bundle-stats.ts <bundle-name> [build-dir=dist] [--no-manifest]
// <bundle-name> must match the former @codecov/vite-plugin's <name>-<format>
// naming (e.g. sample-app-lit-vanilla-esm) or the codecov size series restarts.
// --no-manifest: for dirs no vite manifest describes (worker/library bundles);
// uploads every asset except sourcemaps and wrangler's outdir README.
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { createAndUploadReport } from '@codecov/bundle-analyzer';
import type { Manifest } from 'vite';

// The slice of the analyzer's Output we summarise. It types `beforeReportUpload`
// but is re-exported by neither the analyzer nor its bundler-plugin-core.
type UploadedAsset = { name: string; size: number };

export interface UploadBundleStatsOptions {
  bundleName: string;
  buildDir?: string;
  noManifest?: boolean;
}

/** Uploads one bundle's stats to Codecov; returns false only on a missing/unreadable Vite manifest. */
export async function uploadBundleStats({
  bundleName,
  buildDir = 'dist',
  noManifest = false,
}: UploadBundleStatsOptions): Promise<boolean> {
  if (!process.env.CODECOV_TOKEN) {
    console.log(
      `[codecov] CODECOV_TOKEN unset; skipping ${bundleName} bundle stats upload.`,
    );

    return true;
  }

  const manifestPath = path.resolve(buildDir, '.vite', 'manifest.json');

  // Provenance filter: report only what rollup emitted (vite build.manifest),
  // not publicDir copies or vite-plugin-static-copy files. The emitted html
  // itself is not a manifest entry, so allow it explicitly; .vite/manifest.json
  // is absent from its own emit list and falls out automatically.
  // `buildDir` is relative to the cwd, but a bare relative import specifier
  // resolves against this module — hence the file URL.
  const readEmittedAssets = async (): Promise<Set<string> | null> => {
    if (noManifest) return null;

    // SAFETY: vite wrote this file in the same build, so vite's own type describes it
    const { default: manifest } = (await import(
      pathToFileURL(manifestPath).href,
      {
        with: { type: 'json' },
      }
    )) as { default: Manifest };

    const emitted = new Set(['index.html']);

    for (const entry of Object.values(manifest)) {
      emitted.add(entry.file);

      for (const file of entry.css ?? []) emitted.add(file);

      for (const file of entry.assets ?? []) emitted.add(file);
    }

    return emitted;
  };

  let emitted: Set<string> | null;

  try {
    emitted = await readEmittedAssets();
  } catch (error) {
    // A missing or unparseable manifest means build.manifest regressed in the
    // vite config; silently uploading an empty report would be worse than failing.
    console.error(
      `[codecov] ${bundleName}: cannot read ${manifestPath}:`,
      error,
    );

    return false;
  }

  // Manifest membership when a manifest describes the dir; manifest-less mode
  // ships everything but sourcemaps and wrangler's outdir README.
  const isReportable = (name: string): boolean => {
    if (emitted) return emitted.has(name);

    return !name.endsWith('.map') && name !== 'README.md';
  };

  let uploaded: UploadedAsset[] = [];

  try {
    await createAndUploadReport(
      [buildDir],
      {
        bundleName,
        uploadToken: process.env.CODECOV_TOKEN,
        gitService: 'github',
        telemetry: false,
        enableBundleAnalysis: true,
      },
      {
        // Membership in the manifest-derived set, not name patterns.
        // (The analyzer's own ignorePatterns matches the absolute paths it
        // feeds micromatch unreliably; likely an upstream bug.)
        // Capturing the assets here is what the summary below reports, so the
        // uploaded payload and the summary cannot drift.
        beforeReportUpload: (report) => {
          report.assets = report.assets?.filter((asset) =>
            isReportable(asset.name),
          );
          uploaded = report.assets ?? [];

          return Promise.resolve(report);
        },
      },
    );
    const total = uploaded.reduce((sum, asset) => sum + asset.size, 0);
    console.log(
      `[codecov] Uploaded ${bundleName} bundle stats: ${uploaded.length} assets, ${total} bytes.`,
    );
  } catch (error) {
    // Availability of codecov must not gate CI (parity with the former
    // in-build plugin, which swallowed upload errors).
    console.error(`[codecov] ${bundleName} bundle stats upload failed:`, error);
  }

  return true;
}

const main = async (): Promise<void> => {
  const args = process.argv.slice(2);
  const noManifest = args.includes('--no-manifest');

  const [bundleName, buildDir = 'dist'] = args.filter(
    (arg) => arg !== '--no-manifest',
  );

  if (!bundleName) {
    console.error(
      'usage: upload-bundle-stats.ts <bundle-name> [build-dir] [--no-manifest]',
    );
    process.exitCode = 1;

    return;
  }

  const ok = await uploadBundleStats({ bundleName, buildDir, noManifest });

  if (!ok) process.exitCode = 1;
};

if (import.meta.main) await main();
