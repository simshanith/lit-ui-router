import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { defineConfig, devices } from '@playwright/test';

import type {
  AppFeature,
  LocationPlugin,
} from './src/playwright/app/fixtures.ts';

// sample-app-lit-runtime has no docs mount yet, so this suite serves its build
// with `vite preview` instead of the docs worker, and runs on its own config.

const app = fileURLToPath(
  new URL('../sample-app-lit-runtime/', import.meta.url),
);

const vite = join(
  dirname(
    createRequire(join(app, 'package.json')).resolve('vite/package.json'),
  ),
  'bin/vite.js',
);

const port = Number(process.env.RUNTIME_E2E_PORT ?? 4177);

const baseURL = `http://localhost:${port}/app-runtime/`;

// The alpha's gaps: a spec tagged with one skips, giving this reason.
const omits = {
  '@sticky-states':
    'sticky states and DSR are @uirouter/core plugins, out of the runtime alpha (#2846)',
} satisfies Partial<Record<AppFeature, string>>;

const chrome = devices['Desktop Chrome'];

// One project per location plugin: the runtime ships each one separately.
const lanes = {
  runtime: '',
  'runtime-pushstate': 'pushState',
  'runtime-hash': 'hash',
} satisfies Record<string, LocationPlugin>;

export default defineConfig<{
  locationPlugin: LocationPlugin;
  omits: Partial<Record<AppFeature, string>>;
}>({
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  workers: process.env.E2E_WORKERS
    ? Number(process.env.E2E_WORKERS)
    : undefined,
  reporter: 'list',
  use: {
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: `${JSON.stringify(process.execPath)} ${JSON.stringify(vite)} preview --port ${port} --strictPort`,
    cwd: app,
    url: baseURL,
    reuseExistingServer: false,
  },
  projects: Object.entries(lanes).map(([name, locationPlugin]) => ({
    name,
    testDir: './src/playwright/app',
    outputDir: `test-results/${name}`,
    use: { ...chrome, baseURL, locationPlugin, omits },
  })),
});
