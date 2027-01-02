import type { LoadRules } from './route-sizes.core.ts';

export interface AppBuild extends LoadRules {
  readonly app: string;
  /** The vite output, relative to `apps/`. */
  readonly dist: string;
  /**
   * gzip KiB ceilings. Every route falls between the shell and every module, so these two bound them
   * all. A raise gives its reason in the commit, not in a comment.
   */
  readonly ceilings: {
    readonly shell: number;
    readonly 'every module': number;
  };
}

/** gzip KiB the default-on devtools and telemetry may add to a route. */
export const DEVTOOLS_CEILING = 53;

// Both flags, enable-devtools and enable-otel, default to on.
const devtools = [
  'ui-router-devtools/dist/plugin.js',
  'ui-router-devtools/dist/lit-ui-router.js',
  '/app/global/telemetry.ts',
];

const optional = [
  '@api-viewer/docs/lib/api-docs.js',
  'urlpattern-polyfill/index.js',
  '/app/global/otlpExport.ts',
  'ui-router-devtools/dist/session-schema.js',
  'ui-router-devtools/dist/element/map.js',
  'ui-router-devtools/dist/element/seek.js',
  'ui-router-devtools/dist/element/timeline.js',
  'ui-router-devtools/dist/element/viewmap.js',
];

const onCore: LoadRules = {
  boot: ['sample-app-shared/src/main.ts'],
  devtools,
  optional: [...optional, 'ui-router-visualizer.esm.js'],
};

export const apps: readonly AppBuild[] = [
  {
    app: 'vanilla',
    dist: 'sample-app-lit-vanilla/dist/vanilla',
    ...onCore,
    ceilings: { shell: 79, 'every module': 88 },
  },
  {
    app: 'signals',
    dist: 'sample-app-lit-signals/dist',
    ...onCore,
    ceilings: { shell: 82, 'every module': 92 },
  },
  {
    app: 'mobx',
    dist: 'sample-app-lit-mobx/dist',
    ...onCore,
    ceilings: { shell: 91, 'every module': 100 },
  },
  {
    app: 'effect',
    dist: 'sample-app-lit-effect/dist',
    ...onCore,
    ceilings: { shell: 121, 'every module': 130 },
  },
  {
    app: 'runtime',
    dist: 'sample-app-lit-runtime/dist',
    boot: ['sample-app-shared/src/boot.ts', 'src/router.config.runtime.ts'],
    devtools,
    optional,
    ceilings: { shell: 77, 'every module': 86 },
  },
];
