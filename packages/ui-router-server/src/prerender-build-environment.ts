/**
 * The build-environment loader: the prerender script and its preloads built
 * as separate entries by a Vite build environment, so the worker imports the
 * chunks node can load. `serverRouterPlugin` registers the environment and
 * calls in here from its two triggers; the run half takes what this returns.
 *
 * A prototype: reached only through the loader switch in `./vite.ts`.
 *
 * @internal
 */

import { nodeConditions } from '#node-conditions';

import type { PrerenderModules } from './prerender-run.ts';

// Built at runtime so no node: or vite specifier enters the static module graph.
const NODE_FS = 'node:fs/promises';

const NODE_PATH = 'node:path';

const NODE_URL = 'node:url';

const VITE = 'vite';

// Inside the project, outside node_modules: node resolves a chunk's bare imports and its package scope from here.
const BUNDLE_ROOT = '.ui-router-server';

const INPUT_PREFIX = 'ui-router-server:prerender/';

const ENTRY_INPUT = 'entry';

interface NodeFsPromises {
  rm(path: string, options: { recursive: true; force: true }): Promise<void>;
  rmdir(path: string): Promise<void>;
}

interface NodePath {
  dirname(path: string): string;
  isAbsolute(path: string): boolean;
  resolve(...paths: string[]): string;
}

interface NodeUrl {
  pathToFileURL(path: string): { href: string };
}

interface NodeImportMeta {
  resolve(specifier: string): string;
}

/** The sliver of a Rollup or Rolldown output chunk the loader reads. */
interface OutputChunk {
  type: 'chunk' | 'asset';
  name?: string | undefined;
  fileName: string;
  isEntry?: boolean;
}

interface BuildOutput {
  output: readonly OutputChunk[];
}

/** What a watching build returns in place of its output. */
interface BuildWatcher {
  close(): Promise<void>;
}

/** The sliver of Vite's `BuildEnvironment` the loader reads. @internal */
export interface PrerenderBuildEnvironment {
  name: string;
  isBuilt: boolean;
  config: {
    root: string;
    build: { outDir: string };
  };
}

/** The sliver of Vite's `ViteBuilder` the loader drives. @internal */
export interface PrerenderBuilder {
  environments: Record<string, PrerenderBuildEnvironment | undefined>;
  build(
    environment: PrerenderBuildEnvironment,
  ): Promise<BuildOutput | readonly BuildOutput[] | BuildWatcher>;
}

/** The build's inline config again, with the keys the plugin's own builder sets. */
interface PrerenderBuilderConfig {
  builder: Record<string, never>;
  logLevel: string;
  customLogger: object;
  build: { watch: null };
}

interface ViteBuilderApi {
  createLogger(level: string): object;
  createBuilder(
    inlineConfig: PrerenderBuilderConfig,
    useLegacyBuilder: false,
  ): Promise<PrerenderBuilder>;
}

/** The modules a build produced, and the directory to remove once they ran. @internal */
export interface BuiltPrerenderModules extends PrerenderModules {
  /** Removes the bundle directory. */
  dispose(): Promise<void>;
}

// SAFETY: the build step runs under node, whose `import.meta` has `resolve`.
const resolveHere = (specifier: string): string =>
  (import.meta as ImportMeta & NodeImportMeta).resolve(specifier);

// SAFETY: these specifiers name node's modules, whose members take these shapes.
const node = async () =>
  (await Promise.all([
    import(NODE_FS),
    import(NODE_PATH),
    import(NODE_URL),
  ])) as [NodeFsPromises, NodePath, NodeUrl];

const inputName = (index: number, count: number): string =>
  index === count - 1 ? ENTRY_INPUT : `preload-${String(index)}`;

/**
 * The environment's inputs, by chunk name: one per preload, then the script.
 *
 * @internal
 */
export const prerenderInputs = (moduleCount: number): Record<string, string> =>
  Object.fromEntries(
    Array.from({ length: moduleCount }, (_, index) => [
      inputName(index, moduleCount),
      `${INPUT_PREFIX}${String(index)}`,
    ]),
  );

let builds = 0;

/** Vite's own key for an environment's class, under `build`. */
type CreateEnvironment = (name: string, config: never) => Promise<object>;

type OptionValue =
  | Options
  | CreateEnvironment
  | string
  | boolean
  | readonly string[]
  | null
  | undefined;

/** A config object as the plugin reads the user's: any keys, values read only where a default has one. */
interface Options {
  [key: string]: OptionValue;
}

/** The environment's entry in Vite's config: the defaults the user left unset, under what the loader owns. @internal */
export interface PrerenderEnvironmentOptions {
  consumer: 'server';
  resolve: Options;
  build: Options;
}

const isOptions = (value: OptionValue): value is Options =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const nested = (options: Options, key: string): Options => {
  const value = options[key];

  return isOptions(value) ? value : {};
};

// The defaults the user's config leaves unset: Vite merges a plugin's config over the user's, so a default the user set must stay out of it.
const unset = (defaults: Options, user: Options): Options =>
  Object.fromEntries(
    Object.entries(defaults).flatMap(([key, value]) => {
      const set = user[key];

      if (set === undefined) return [[key, value]];

      return isOptions(value) && isOptions(set)
        ? [[key, unset(value, set)]]
        : [];
    }),
  );

/**
 * The environment `serverRouterPlugin` registers for a build: one entry per
 * preload, then the script, so the worker and not the bundler orders them.
 * `user` is what the config already has under the environment's name; its
 * values win over the defaults here, and lose to what the loader owns.
 *
 * @internal
 */
export const prerenderEnvironmentOptions = (
  moduleCount: number,
  createEnvironment: CreateEnvironment,
  user: { resolve?: object; build?: object } = {},
): PrerenderEnvironmentOptions => {
  const defaults: Options = {
    // Every bare import loads from node at run time, under node's own `--conditions`.
    resolve: {
      external: true,
      mainFields: [],
      conditions: ['node', ...nodeConditions()],
    },
    build: {
      copyPublicDir: false,
      // The worker maps stack traces back to the app's sources.
      sourcemap: true,
      rollupOptions: {
        // Every module the script imports evaluates, as it would under node: a package's `sideEffects` drops none.
        treeshake: false,
        output: { chunkFileNames: 'chunks/[name]-[hash].mjs' },
      },
    },
  };

  // SAFETY: `user` is the environment's own entry in Vite's config, whose values are objects, arrays and primitives.
  const set = unset(defaults, user as Options);
  const build = nested(set, 'build');
  const rollupOptions = nested(build, 'rollupOptions');

  builds += 1;

  return {
    consumer: 'server',
    resolve: nested(set, 'resolve'),
    build: {
      ...build,
      // One directory per resolved config: builds of one root can overlap, in one process or several.
      outDir: `${BUNDLE_ROOT}/${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}-${String(builds)}`,
      emptyOutDir: true,
      rollupOptions: {
        ...rollupOptions,
        input: prerenderInputs(moduleCount),
        output: {
          ...nested(rollupOptions, 'output'),
          format: 'es',
          // `.mjs`: the chunks are ES modules whatever package scope the directory is in.
          entryFileNames: '[name].mjs',
        },
      },
      // Vite's own key for an environment's class: the caller learns from it that a build set the environment up.
      createEnvironment,
    },
  };
};

/**
 * Resolves one of the environment's inputs: a path to the file itself, a
 * bare specifier to a module that imports it, so it stays external.
 *
 * @internal
 */
export const resolvePrerenderInput = async (
  id: string,
  modules: readonly string[],
  root: string,
): Promise<string | undefined> => {
  if (!id.startsWith(INPUT_PREFIX)) return undefined;

  const specifier = modules[Number(id.slice(INPUT_PREFIX.length))];

  if (specifier === undefined) return undefined;

  const [, path] = await node();

  return specifier.startsWith('.') || path.isAbsolute(specifier)
    ? path.resolve(root, specifier)
    : `\0${id}`;
};

/** Loads the module {@link resolvePrerenderInput} made for a bare specifier. @internal */
export const loadPrerenderInput = (
  id: string,
  modules: readonly string[],
): string | undefined => {
  if (!id.startsWith(`\0${INPUT_PREFIX}`)) return undefined;

  const specifier = modules[Number(id.slice(INPUT_PREFIX.length + 1))];

  return specifier === undefined
    ? undefined
    : `import ${JSON.stringify(specifier)};\n`;
};

const isBuildOutput = (
  built: BuildOutput | readonly BuildOutput[] | BuildWatcher,
): built is BuildOutput | readonly BuildOutput[] =>
  Array.isArray(built) || 'output' in built;

/**
 * Builds the prerender environment and returns its entry chunks in import
 * order, as `file:` URLs.
 *
 * @throws when the environment's build fails, or leaves out an entry
 *
 * @internal
 */
export const buildPrerenderModules = async (
  builder: PrerenderBuilder,
  environment: PrerenderBuildEnvironment,
  moduleCount: number,
): Promise<BuiltPrerenderModules> => {
  const [fs, path, { pathToFileURL }] = await node();
  const { root, build } = environment.config;
  const bundleDir = path.resolve(root, build.outDir);

  const dispose = async (): Promise<void> => {
    await fs.rm(bundleDir, { recursive: true, force: true });
    // The shared parent goes with its last bundle; another build's keeps it.
    await fs.rmdir(path.dirname(bundleDir)).catch(() => {});
  };

  try {
    const built = await builder.build(environment);

    if (!isBuildOutput(built))
      throw new Error(
        'serverRouterPlugin: prerender: the build returned a watcher',
      );

    const outputs: readonly BuildOutput[] = Array.isArray(built)
      ? built
      : [built];

    const entries = new Map(
      outputs
        .flatMap(({ output }) => output)
        .flatMap((chunk): [string | undefined, string][] =>
          chunk.type === 'chunk' && chunk.isEntry
            ? [[chunk.name, chunk.fileName]]
            : [],
        ),
    );

    const modules = Array.from({ length: moduleCount }, (_, index) => {
      const name = inputName(index, moduleCount);
      const fileName = entries.get(name);

      if (fileName === undefined)
        throw new Error(
          `serverRouterPlugin: prerender: the build wrote no '${name}' entry`,
        );

      return pathToFileURL(path.resolve(bundleDir, fileName)).href;
    });

    return { modules, sourceMaps: true, dispose };
  } catch (error) {
    await dispose();

    throw error;
  }
};

/**
 * A builder of the plugin's own, for a build that set up the client
 * environment only: the build's inline config again, as an app build, with
 * nothing built until {@link buildPrerenderModules} asks.
 *
 * @internal
 */
export const createPrerenderBuilder = async (
  inlineConfig: { build?: object | undefined },
  logLevel: string | undefined,
): Promise<PrerenderBuilder> => {
  // SAFETY: `VITE` resolves to the peer `vite`, whose builder API takes these shapes on the peer range.
  const vite = (await import(resolveHere(VITE))) as ViteBuilderApi;

  // Quieter than the build that owns the terminal, and silent when it is.
  const quiet =
    logLevel === 'silent' || logLevel === 'error' ? logLevel : 'warn';

  // Silent while the config resolves: the build already printed its warnings.
  const logger = vite.createLogger('silent');

  const builder = await vite.createBuilder(
    {
      ...inlineConfig,
      builder: {},
      // Vite's build reporter reads the level from the config, not from the logger.
      logLevel: quiet,
      customLogger: logger,
      // A watching client build still prerenders once per rebuild, from its own `closeBundle`.
      build: { ...inlineConfig.build, watch: null },
    },
    false,
  );

  Object.assign(logger, vite.createLogger(quiet));

  return builder;
};
