#!/usr/bin/env node
// Per-route transfer sizes of the built sample apps, as a Markdown table, and the ceilings that gate them.
// Usage: node tooling/route-sizes.ts [--check] [--json | --json-out <path>]
import { readFileSync } from 'node:fs';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';

import { jsonOutput, writeJsonOutput } from '@tools/cli/json-output.ts';
import { stateTable } from 'sample-app-routes/state-table';
import type { Manifest } from 'vite';

import { type AppBuild, apps, DEVTOOLS_CEILING } from './route-sizes.config.ts';
import { lazyModules, loadPlan } from './route-sizes.core.ts';

export interface Size {
  readonly raw: number;
  readonly gzip: number;
  readonly brotli: number;
}

export interface RouteSize extends Size {
  /** `shell`, a lazy module's name, `every module`, or `devtools`. */
  readonly route: string;
}

export interface AppSizes {
  readonly app: string;
  readonly routes: readonly RouteSize[];
}

const KIB = 1024;

const kib = (bytes: number) => (bytes / KIB).toFixed(1);

function measure(dist: URL, files: Iterable<string>): Size {
  const total = { raw: 0, gzip: 0, brotli: 0 };

  // Each file is a response of its own, so each compresses on its own.
  for (const file of files) {
    const bytes = readFileSync(new URL(file, dist));

    total.raw += bytes.length;
    total.gzip += gzipSync(bytes, { level: 9 }).length;
    total.brotli += brotliCompressSync(bytes, {
      params: { [constants.BROTLI_PARAM_QUALITY]: 11 },
    }).length;
  }

  return total;
}

export function measureApp(build: AppBuild): AppSizes {
  const dist = new URL(`../../${build.dist}/`, import.meta.url);

  // SAFETY: vite wrote this file in the build being measured, so vite's own type describes it
  const manifest = JSON.parse(
    readFileSync(new URL('.vite/manifest.json', dist), 'utf8'),
  ) as Manifest;

  const plan = loadPlan(manifest, lazyModules(stateTable), build);

  return {
    app: build.app,
    routes: [...plan].map(([route, files]) => ({
      route,
      ...measure(dist, files),
    })),
  };
}

/** One row per route, one column per app, each cell gzip / brotli in KiB. */
export function markdownTable(sizes: readonly AppSizes[]): string {
  const routes = [
    ...new Set(sizes.flatMap(({ routes }) => routes.map((r) => r.route))),
  ];

  const row = (cells: readonly string[]) => `| ${cells.join(' | ')} |`;

  return [
    row(['Route', ...sizes.map(({ app }) => app)]),
    row(['---', ...sizes.map(() => '---:')]),
    ...routes.map((route) =>
      row([
        route,
        ...sizes.map((size) => {
          const cell = size.routes.find((r) => r.route === route);

          return cell ? `${kib(cell.gzip)} / ${kib(cell.brotli)}` : '—';
        }),
      ]),
    ),
  ].join('\n');
}

/** Each of the app's gated rows over its gzip ceiling. */
export function overCeiling(
  { app, routes }: AppSizes,
  ceilings: Readonly<Record<string, number>>,
): string[] {
  return routes.flatMap(({ route, gzip }) => {
    const ceiling = ceilings[route];

    return ceiling !== undefined && gzip > ceiling * KIB
      ? [`${app}: ${route} is ${kib(gzip)} KiB gzip, over ${ceiling}`]
      : [];
  });
}

const main = async (): Promise<void> => {
  const argv = process.argv.slice(2);
  const output = jsonOutput(argv);
  const sizes = apps.map(measureApp);

  await writeJsonOutput(output, `${JSON.stringify(sizes, null, 2)}\n`);

  if (output.kind !== 'stdout') console.log(markdownTable(sizes));

  if (!argv.includes('--check')) return;

  const failures = apps.flatMap((build) =>
    overCeiling(measureApp(build), {
      ...build.ceilings,
      devtools: DEVTOOLS_CEILING,
    }),
  );

  if (failures.length === 0) return;

  console.error(
    [
      ...failures,
      'Trim the route, or raise its ceiling in tooling/route-sizes.config.ts and say why in the commit.',
    ].join('\n'),
  );
  process.exitCode = 1;
};

if (import.meta.main) await main();
