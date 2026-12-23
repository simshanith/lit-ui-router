// The app-side plugins of the build-environment fixture, shared by its config file and vite-prerender-build.test.ts.
import type { Plugin, UserConfig } from 'vite';

const STATE = 'virtual:server-state';

const FROM_ROLLUP_OPTIONS = 'virtual:from-rollup-options';

/** One line per lifecycle hook a plugin ran, as `hook environment`. */
export type HookLog = string[];

/** Replaces the token in `stamped.ts` with what a `transform` hook sees for the module. */
const stamp: Plugin = {
  name: 'fixture-stamp',
  transform(code, id, options) {
    if (!id.endsWith('/stamped.ts')) return undefined;

    const stamped = code.replace(
      '__STAMP__',
      [
        this.environment.name,
        this.environment.mode,
        this.environment.config.command,
        `ssr ${String(options?.ssr)}`,
        `watch ${String(this.meta.watchMode)}`,
      ].join(' '),
    );

    // `map: null`: the prerender environment builds with source maps, and Rolldown warns about a transform that says nothing of its own.
    return { code: stamped, map: null };
  },
};

/** Applies to server environments only, and serves the state its `buildStart` set. */
const serverState = (hooks: HookLog): Plugin => {
  let started = false;

  return {
    name: 'fixture-server-state',
    applyToEnvironment: (environment) =>
      environment.config.consumer === 'server',
    buildStart() {
      started = true;
      hooks.push(`buildStart ${this.environment.name}`);
    },
    resolveId: (id) => (id === STATE ? `\0${id}` : undefined),
    load: (id) =>
      id === `\0${STATE}`
        ? `export const started = ${String(started)};`
        : undefined,
    closeBundle() {
      hooks.push(`closeBundle ${this.environment.name}`);
    },
  };
};

/** Configured under `build.rollupOptions.plugins`, not `plugins`. */
const fromRollupOptions: Plugin = {
  name: 'fixture-rollup-options',
  resolveId: (id) => (id === FROM_ROLLUP_OPTIONS ? `\0${id}` : undefined),
  load: (id) =>
    id === `\0${FROM_ROLLUP_OPTIONS}`
      ? `export const source = 'build.rollupOptions.plugins';`
      : undefined,
};

/** The fixture's config, less `serverRouterPlugin`: `hooks` collects the lifecycle hooks that ran. */
export const rowsConfig = (hooks: HookLog = []): UserConfig => ({
  define: { __ROWS_DEFINE__: JSON.stringify('from define') },
  // eslint-disable-next-line typescript/no-deprecated -- the row is the key Vite 7 reads and Vite 8 aliases
  build: { rollupOptions: { plugins: [fromRollupOptions] } },
  plugins: [stamp, serverState(hooks)],
});
