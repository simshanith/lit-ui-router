/**
 * The Vite plugin: the Connect adapter (see `./connect`) wired into Vite's
 * dev and preview middleware stacks, both of which are Connect-shaped. It is
 * the honest-status upgrade of Vite's built-in SPA fallback — `vite dev` and
 * `vite preview` answer the same 302s and mount-owned 404s the production
 * worker does, so a mounted app has dev/prod routing parity from one mounts
 * table.
 *
 * With {@link ServerRouterPluginOptions.prerender | prerender}, `vite build`
 * also emits the static site: after the client build it starts a
 * `worker_thread` whose Vite `ModuleRunner` bridges back to a server
 * `DevEnvironment` in Vite's process over a `MessagePort` — forwarding the
 * user plugins that apply to it (`resolveId`, `load`, `transform`), `resolve.alias`,
 * `define`, and `base` while keeping all module evaluation isolated in the
 * worker — and hands the prerender script the output directory, the built
 * `index.html` and a writer over `node:fs`.
 *
 * Dependency-free like the tiers it fronts: the structural types below
 * declare the sliver of Vite's plugin surface the plugin touches, so Vite
 * stays a peer this package imports only lazily, inside the build step. The
 * returned object is a structural subset of Vite's `Plugin` — spread it
 * straight into `plugins: [...]`.
 */

import { nodeConditions, prerenderLoader } from '#node-conditions';

import {
  checkUndeclaredBase,
  normalizeBase,
  pathOf,
  stripBase,
  withBase,
} from './base-path.ts';
import { createConnectMiddleware } from './connect.ts';
import type {
  ConnectAdapterOptions,
  ConnectMiddleware,
  ConnectNext,
  ConnectRequest,
  ConnectResponse,
} from './connect.ts';
import type { ServerRouter, Verdict } from './server-router.ts';
import type { FileWriter, PrerenderResult } from './prerender.ts';
import {
  buildPrerenderModules,
  createPrerenderBuilder,
  loadPrerenderInput,
  prerenderEnvironmentOptions,
  prerenderInputs,
  resolvePrerenderInput,
} from './prerender-build-environment.ts';
import type {
  PrerenderBuildEnvironment,
  PrerenderBuilder,
} from './prerender-build-environment.ts';
import { runPrerenderModules } from './prerender-run.ts';
import type { PrerenderModules } from './prerender-run.ts';
import type {
  InvokeError as ErrorLike,
  InvokePayload,
  InvokeResult,
  RunnerInvokeRequest,
  RunnerInvokeResponse,
  RunnerPort,
} from './prerender-thread.ts';
import { fileFor, pageSubpath } from './site-paths.ts';

/** The sliver of Vite's dev/preview server the plugin uses: the Connect stack. */
export interface ViteMiddlewareServer {
  /** Vite's Connect stack; the plugin `use`s the adapter into it. */
  middlewares: {
    /** Appends middleware to the stack, in call order. */
    use(middleware: ConnectMiddleware): void;
  };
}

/** The sliver of Vite's user config the plugin reads before it resolves. */
export interface ViteUserConfig {
  /** The public base path, as configured or passed with `--base`. */
  base?: string;
  /** The user's plugins as configured, nested and promised ones included; only these are forwarded to the prerender environment. */
  plugins?: readonly (object | false | null | undefined)[];
  /** The environments by name. The plugin reads the prerender script's, and returns it with its own settings in. */
  environments?: Record<string, ViteEnvironmentOptions>;
}

/** The sliver of one environment's options the plugin reads and returns. */
export interface ViteEnvironmentOptions {
  /** `'server'` for the prerender script's environment. */
  consumer?: 'client' | 'server';
  /** How the environment resolves imports; what the config sets wins over the plugin's defaults. */
  resolve?: object;
  /** How the environment builds; what the config sets wins over the plugin's defaults, and loses to the entries the plugin owns. */
  build?: object;
}

/** The sliver of a bundler's input options the plugin's `options` hook reads and returns. */
export interface ViteInputOptions {
  /** The build's entries. */
  input?: string | string[] | Record<string, string>;
}

/** The sliver of Vite's `ViteBuilder` the plugin's `buildApp` hook drives. */
export interface ViteAppBuilder {
  /** The build's environments by name; a plain `vite build` has the client's alone. */
  environments: Record<string, ViteAppEnvironment | undefined>;
  /** Builds one environment. */
  build(environment: ViteAppEnvironment): Promise<object>;
}

/** The sliver of a Vite `BuildEnvironment` the `buildApp` hook reads. */
export interface ViteAppEnvironment {
  /** The environment's name. */
  name: string;
  /** Whether a hook or Vite has built it already. */
  isBuilt: boolean;
  /** The environment's resolved config. */
  config: ViteResolvedConfig;
}

/** The sliver of Vite's `ConfigEnv` the plugin reads. */
export interface ViteConfigEnv {
  /** `'build'` for `vite build`; the prerender environment is registered only then. */
  command: 'build' | 'serve';
}

/** One normalized entry from Vite's `resolve.alias`, carried over to the prerender environment. */
export interface ViteAlias {
  /** The prefix or pattern matched against an import specifier. */
  find: string | RegExp;
  /** The replacement path or specifier. */
  replacement: string;
}

/** The sliver of a resolved Vite plugin forwarded to the prerender environment. */
export interface ViteResolvedPlugin {
  /** The plugin name. */
  name: string;
  /** Ordering relative to Vite's core plugins. */
  enforce?: 'pre' | 'post';
  /** Module resolution hook (function or object form). */
  resolveId?: object;
  /** Module loading hook (function or object form). */
  load?: object;
  /** Module transform hook (function or object form). */
  transform?: object;
  /** Picks the environments the plugin runs in, or the plugins that replace it there; asked about the prerender environment too. */
  applyToEnvironment?: object;
}

/** The sliver of Vite's resolved config the plugin reads. */
export interface ViteResolvedConfig {
  /** The project root; the prerender entry and `build.outDir` resolve against it. */
  root: string;
  /** The public base path; the middleware strips it and the prerender writes it into rules lines. */
  base: string;
  /** `'build'` for `vite build`; the build step runs only then. */
  command: 'build' | 'serve';
  /** The mode, passed on to the module runner that loads the prerender entry. */
  mode: string;
  /** Build options: where the client build writes, and whether it is an SSR build. */
  build: {
    /** The client build's output directory, as configured. */
    outDir: string;
    /** Truthy for `vite build --ssr`, which the build step skips. */
    ssr: boolean | string;
  };
  /** Vite's logger; the build step reports what it wrote. */
  logger: {
    /** Logs one line at info level. */
    info(message: string): void;
  };
  /** The resolved plugins; the user plugins that apply to the prerender environment run there with `resolveId`, `load` and `transform`. */
  plugins?: readonly ViteResolvedPlugin[];
  /** Resolve options carried over to the prerender environment, such as `alias`. */
  resolve?: {
    /** Normalized alias entries. */
    alias?: readonly ViteAlias[];
  };
  /** Global constant replacements carried over to the prerender environment. */
  define?: object;
  /** The config the build was started with; the plugin's own builder starts from it again. */
  inlineConfig?: {
    /** The inline build options, `watch` among them. */
    build?: object | undefined;
  };
  /** The build's log level; the plugin's own builder is no louder. */
  logLevel?: string | undefined;
}

/** The sliver of Vite's plugin context the build step reads. */
export interface ViteBuildContext {
  /** The environment being built; the build step runs for `client` only. */
  environment?: {
    /** The environment's name. */
    name: string;
    /** The environment's own resolved config; under `buildApp` each environment has its own. */
    config: ViteResolvedConfig;
    /** The config the environments share; its `plugins` are not yet filtered for one environment. */
    getTopLevelConfig(): ViteResolvedConfig;
  };
}

/** What the plugin hands the prerender script's default export after `vite build`. */
export interface PrerenderBuild {
  /** Vite's resolved output directory, absolute. */
  outDir: string;
  /** Vite's resolved `base`, the url path `outDir` is served at. */
  base: string;
  /** The built `index.html` as a string, read before any page is written. */
  shellHtml: string;
  /** Writes a file over `node:fs`, creating its directory. */
  write: FileWriter;
}

/**
 * The prerender script's default export: calls a `prerender()` — this
 * package's from `ui-router-server/prerender`, or `lit-ui-router-ssr`'s —
 * with the build's values and returns its result. Spread `build` first to
 * let the script override any of them.
 */
export type PrerenderEntry = (
  build: PrerenderBuild,
) => PrerenderResult | Promise<PrerenderResult>;

/**
 * Types a prerender script's default export as a {@link PrerenderEntry}. It
 * returns `entry` unchanged, as Vite's `defineConfig` returns its config.
 *
 * @example
 * ```ts
 * import { prerender, type PrerenderOptions } from 'ui-router-server/prerender';
 * import { definePrerender } from 'ui-router-server/vite';
 *
 * declare const { mounts, paths, render }: PrerenderOptions;
 *
 * export default definePrerender((site) => prerender({ ...site, mounts, paths, render }));
 * ```
 */
export function definePrerender(entry: PrerenderEntry): PrerenderEntry {
  return entry;
}

/** Options for {@link serverRouterPlugin}: the Connect adapter's, plus the build step; the base comes from Vite's config. */
export interface ServerRouterPluginOptions extends ConnectAdapterOptions {
  /** Checked against Vite's resolved `base`, which the router's `base` sets when Vite's is unset; a different value throws. */
  base?: string;
  /**
   * Prerenders the app after `vite build`. `entry` names the prerender
   * script, resolved against Vite's root, whose default export is a
   * {@link PrerenderEntry}; a string is shorthand for `{ entry }`. The script
   * runs in a `worker_thread` of its own, after any
   * {@link PrerenderOptions.preload | preload} modules, so nothing it installs
   * reaches Vite's process. It loads with the build's root, mode, `base`,
   * `resolve.alias` and `define`, and through the app's Vite plugins; no
   * option loads it without them. `node_modules` dependencies still load from
   * node.
   *
   * The script has a server environment of its own, so a plugin's
   * `applyToEnvironment` is asked about it; match it with
   * `environment.config.consumer === 'server'` alone. Which lifecycle hooks run
   * for it, and on which copy of a plugin, can change in a minor release: set
   * up plugin state on first use in `resolveId`, `load`, or `transform`, and
   * key it by `this.environment`.
   *
   * `vite preview` then serves each page the build wrote, `404.html` for
   * a path the `otherwise` rule sends to a 404 state, and the shell for any
   * other status'd shell, while redirects and plain 404s still answer
   * through the middleware. A
   * {@link ConnectAdapterOptions.serveShell | serveShell} passed here
   * replaces that.
   *
   * @see https://lit-ui-router.dev/guides/prerender-with-vite
   */
  prerender?: string | PrerenderOptions;
}

/** The object form of {@link ServerRouterPluginOptions.prerender}. */
export interface PrerenderOptions {
  /** The prerender entry module, such as `./src/prerender.ts`. */
  entry: string;
  /**
   * Modules the worker loads, in order, before the entry, such as a DOM shim
   * or a renderer's element registrations. A relative path resolves against
   * Vite's root; a bare specifier resolves as the entry's imports do.
   */
  preload?: readonly string[];
  /**
   * The name of the Vite environment the script loads in. Set it to configure
   * that environment under Vite's `environments[name]`; a plugin still matches
   * the environment by `environment.config.consumer === 'server'`, never by
   * name. Vite allows letters, digits, `_` and `$`.
   *
   * @defaultValue `'ui_router_server_prerender'`
   */
  environment?: string;
}

/** A structural subset of Vite's `Plugin` — assignable into `plugins: [...]`. */
export interface ServerRouterPlugin {
  /** The plugin name Vite reports in errors and logs. */
  name: string;
  /** Sets Vite's `base` from the router's when the config leaves it unset; throws when the two differ. */
  config(
    config: ViteUserConfig,
    env?: ViteConfigEnv,
  ): ViteUserConfig | undefined;
  /**
   * Reads the root, the base, the output directory and the logger. Under a
   * base the router doesn't declare, resolves it and throws when a mount
   * already carries it.
   */
  configResolved(config: ViteResolvedConfig): Promise<void>;
  /** Installs the middleware into `vite dev`, synchronously so it lands in the PRE position. */
  configureServer(server: ViteMiddlewareServer): void;
  /** Installs the same middleware into `vite preview`, serving the prerendered pages when there are any. */
  configurePreviewServer(server: ViteMiddlewareServer): void;
  /** Gives the prerender environment its own entries alone; every other environment's options are left alone. */
  options(
    this: ViteBuildContext,
    options: ViteInputOptions,
  ): ViteInputOptions | undefined;
  /** Resolves the prerender environment's own entries; every other id is left alone. */
  resolveId(this: ViteBuildContext, id: string): Promise<string | undefined>;
  /** Loads the entry that keeps a bare preload external. */
  load(id: string): string | undefined;
  /** Runs the prerender entry after an app build's environments, the prerender script's among them. */
  buildApp: {
    /** After every other plugin's `buildApp`. */
    order: 'post';
    /** Builds what no other hook has, then runs the script. */
    handler(builder: ViteAppBuilder): Promise<void>;
  };
  /** Runs the prerender entry once the client build has written its output. */
  closeBundle: {
    /** After every other plugin's `closeBundle`. */
    order: 'post';
    /** Not alongside them. */
    sequential: true;
    /** The build step; a no-op without {@link ServerRouterPluginOptions.prerender | prerender}. */
    handler(this: ViteBuildContext, error?: Error): Promise<void>;
  };
}

type ShellVerdict = Extract<Verdict, { kind: 'shell' }>;

// Built at runtime so no node: or vite specifier enters the static module graph.
const NODE_FS = 'node:fs/promises';

const NODE_PATH = 'node:path';

const NODE_UTIL = 'node:util';

const NODE_WORKER_THREADS = 'node:worker_threads';

const VITE = 'vite';

const VITE_MODULE_RUNNER = 'vite/module-runner';

// Vite's default `resolve.externalConditions`.
const EXTERNAL_CONDITIONS = ['node', 'module-sync'];

const PRERENDER_ENVIRONMENT = 'ui_router_server_prerender';

// Test scaffolding, not an option: `build` loads the script through a Vite build environment instead of the module runner.
const usesBuildEnvironment = (): boolean => prerenderLoader() === 'build';

// Typed structurally so src never pulls in @types/node or vite.
interface NodeFsPromises {
  readFile(path: string, encoding: string): Promise<string>;
  stat(path: string): Promise<{ isFile(): boolean }>;
}

interface NodePath {
  isAbsolute(path: string): boolean;
  resolve(...paths: string[]): string;
  sep: string;
}

interface ParentRunnerPort {
  on(event: 'message', listener: (message: RunnerInvokeRequest) => void): void;
  postMessage(message: RunnerInvokeResponse): void;
  close(): void;
}

interface NodeMessageChannel {
  port1: ParentRunnerPort;
  port2: RunnerPort;
}

interface NodeWorkerThreads {
  MessageChannel: new () => NodeMessageChannel;
}

// Any value: a plugin can throw what is not an error.
type Thrown = NonNullable<unknown> | null | undefined;

interface NodeUtil {
  inspect(value: Thrown): string;
}

interface NodeImportMeta {
  resolve(specifier: string): string;
}

interface RunnerConfig {
  root: string;
  mode: string;
  base: string;
  configFile: false;
  customLogger: object;
  plugins: ViteResolvedPlugin[];
  resolve: { alias: readonly ViteAlias[] };
  define: object | undefined;
  environments: Record<
    string,
    {
      consumer: 'server';
      dev: { moduleRunnerTransform: true };
      resolve: {
        external: true;
        mainFields: string[];
        conditions: string[];
        externalConditions: string[];
      };
    }
  >;
}

interface ResolvedRunnerConfig {
  root: string;
}

interface PrerenderDevEnvironment {
  init(): Promise<void>;
  close(): Promise<void>;
  fetchModule(...args: InvokePayload['data']['data']): Promise<object>;
  hot: {
    handleInvoke(payload: InvokePayload): Promise<InvokeResult>;
  };
}

interface ViteEnvironmentApi {
  createLogger(level: 'silent' | 'warn'): object;
  resolveConfig(
    inlineConfig: RunnerConfig,
    command: 'serve',
  ): Promise<ResolvedRunnerConfig>;
  createServerHotChannel(): object;
  DevEnvironment: new (
    name: string,
    config: ResolvedRunnerConfig,
    context: { hot: false; transport: object },
  ) => PrerenderDevEnvironment;
}

// SAFETY: the build step runs under node, whose `import.meta` has `resolve`.
const resolveHere = (specifier: string): string =>
  (import.meta as ImportMeta & NodeImportMeta).resolve(specifier);

// SAFETY: `NODE_FS` names `node:fs/promises`, whose members take these shapes.
const nodeFs = async () => (await import(NODE_FS)) as NodeFsPromises;

// SAFETY: `NODE_PATH` names `node:path`, whose `resolve` takes this shape.
const nodePath = async () => (await import(NODE_PATH)) as NodePath;

const NOT_FOUND_FILE = '404.html';

const fileUrl = (mount: string, file: string): string =>
  `${mount.replace(/\/+$/, '')}/${file}`;

// The emitted file for this shell, if the build wrote one; the mount's shell otherwise.
const previewShell =
  (
    config: () => ViteResolvedConfig | undefined,
    base: string,
    shellPath: (mount: string) => string,
  ) =>
  (
    mount: string,
    req: ConnectRequest,
    _res: ConnectResponse,
    next: ConnectNext,
    verdict: ShellVerdict,
  ): void => {
    const url = stripBase(base, req.url ?? '/') ?? '/';
    const pathname = pathOf(url);

    // A status'd shell other than a 404, such as a malformed url's 400, has no page of its own.
    const file =
      verdict.status === undefined
        ? fileFor(pageSubpath(mount, pathname))
        : verdict.status === 404
          ? NOT_FOUND_FILE
          : undefined;

    if (file === undefined) {
      req.url = withBase(base, shellPath(mount));
      next();

      return;
    }

    const resolved = config();

    const emitted = async (): Promise<boolean> => {
      if (resolved === undefined) return false;

      const [{ stat }, { resolve, sep }] = await Promise.all([
        nodeFs(),
        nodePath(),
      ]);

      const outDir = resolve(resolved.root, resolved.build.outDir);
      const target = resolve(outDir, file);

      // A request path with `..` segments names nothing the build wrote.
      if (!target.startsWith(outDir + sep)) return false;

      return stat(target).then(
        (stats) => stats.isFile(),
        () => false,
      );
    };

    // The static layer cuts a url at `#` or `?` and never decodes `%23` or `%3F`: such a name gets the shell.
    const addressable = !/[#?]/.test(file);

    emitted().then((found) => {
      req.url = withBase(
        base,
        found && addressable
          ? fileUrl(mount, encodeURI(file))
          : shellPath(mount),
      );
      next();
    }, next);
  };

// SAFETY: `NODE_WORKER_THREADS` names node's own module, which has this shape.
const nodeWorker = async () =>
  (await import(NODE_WORKER_THREADS)) as NodeWorkerThreads;

// SAFETY: `NODE_UTIL` names node's own module, which has this shape.
const nodeUtil = async () => (await import(NODE_UTIL)) as NodeUtil;

type FalsyPlugin = false | null | undefined;

// Vite's `PluginOption`: plugins, nested and promised.
type PluginOption =
  | ViteResolvedPlugin
  | FalsyPlugin
  | PluginOption[]
  | Promise<ViteResolvedPlugin | FalsyPlugin | PluginOption[]>;

type ApplyToEnvironment = (
  this: ViteResolvedPlugin,
  environment: { name: string },
) => true | Promise<boolean> | PluginOption;

// Only the module hooks: the build already ran the lifecycle hooks, and `config.plugins` already applied `apply`.
const moduleHooks = ({
  name,
  enforce,
  resolveId,
  load,
  transform,
}: ViteResolvedPlugin): ViteResolvedPlugin => ({
  name,
  enforce,
  resolveId,
  load,
  transform,
});

const flattenPlugins = async (
  option: PluginOption,
): Promise<ViteResolvedPlugin[]> => {
  const settled = await option;

  if (Array.isArray(settled))
    return (await Promise.all(settled.map(flattenPlugins))).flat();

  return settled ? [settled] : [];
};

// Shared by every instance: under `buildApp` Vite resolves the config per environment, and puts one resolve's `sharedDuringBuild` plugin into the others.
const userPlugins = new WeakSet<ViteResolvedPlugin>();

const forwardPlugin = (
  plugin: ViteResolvedPlugin,
  name: string,
): ViteResolvedPlugin => {
  if (!plugin.applyToEnvironment) return moduleHooks(plugin);

  // SAFETY: the plugin comes from Vite's resolved config, whose `applyToEnvironment` has this type on the peer range.
  const applyToEnvironment = plugin.applyToEnvironment as ApplyToEnvironment;

  return {
    ...moduleHooks(plugin),
    // Vite also asks about the `client` and `ssr` environments of the prerender config, which nothing uses.
    applyToEnvironment: async (environment: { name: string }) => {
      if (environment.name !== name) return false;

      const applied = await applyToEnvironment.call(plugin, environment);

      return (
        applied === true || (await flattenPlugins(applied)).map(moduleHooks)
      );
    },
  };
};

const forwardPlugins = (
  plugins: readonly ViteResolvedPlugin[] = [],
  name: string,
): ViteResolvedPlugin[] =>
  plugins.flatMap((plugin) =>
    userPlugins.has(plugin) ? [forwardPlugin(plugin, name)] : [],
  );

// Runs resolve/load/transform in the parent Vite process without evaluating app code there.
const createPrerenderEnvironment = async (
  config: ViteResolvedConfig,
  plugins: ViteResolvedConfig['plugins'],
  base: string,
  name: string,
): Promise<PrerenderDevEnvironment> => {
  // SAFETY: `VITE` resolves to the peer `vite`, whose Environment API takes these shapes on the peer range.
  const vite = (await import(resolveHere(VITE))) as ViteEnvironmentApi;
  const conditions = nodeConditions();
  // Silent while the config resolves: the build already printed its warnings.
  const logger = vite.createLogger('silent');

  const inlineConfig: RunnerConfig = {
    root: config.root,
    mode: config.mode,
    base,
    configFile: false,
    customLogger: logger,
    plugins: forwardPlugins(plugins, name),
    resolve: { alias: config.resolve?.alias ?? [] },
    define: config.define,
    environments: {
      [name]: {
        consumer: 'server',
        dev: { moduleRunnerTransform: true },
        // Externals resolve with node's own `--conditions`, so node's imports and the runner's share one copy of each dependency.
        resolve: {
          external: true,
          mainFields: [],
          conditions: ['node', ...conditions],
          externalConditions: [...EXTERNAL_CONDITIONS, ...conditions],
        },
      },
    },
  };

  const resolved = await vite.resolveConfig(inlineConfig, 'serve');

  Object.assign(logger, vite.createLogger('warn'));

  // `createServerHotChannel()` sets `skipFsCheck: true`, matching `createRunnableDevEnvironment`.
  const environment = new vite.DevEnvironment(name, resolved, {
    hot: false,
    transport: vite.createServerHotChannel(),
  });

  await environment.init();

  return environment;
};

const isErrorLike = (thrown: Thrown): thrown is ErrorLike =>
  typeof thrown === 'object' &&
  thrown !== null &&
  'message' in thrown &&
  typeof thrown.message === 'string';

// A plugin can set an error's properties to anything, a symbol included.
const readString = (
  read: () => string | symbol | undefined,
): string | undefined => {
  try {
    const value = read();

    return value === undefined ? undefined : String(value);
  } catch {
    return undefined;
  }
};

// Answers the worker's `vite:invoke` requests from the parent's `DevEnvironment`; every request gets a reply, or the runner's import never settles.
const bridgePort = (
  port: ParentRunnerPort,
  environment: PrerenderDevEnvironment,
  inspect: NodeUtil['inspect'],
): void => {
  const fail = (id: number, thrown: Thrown): void => {
    try {
      const error: ErrorLike = isErrorLike(thrown)
        ? thrown
        : new Error(`a plugin threw ${inspect(thrown)}`);

      const { name, message, stack, cause } = error;

      port.postMessage({
        id,
        response: { error: { ...error, name, message, stack, cause } },
      });
    } catch {
      // SAFETY: every read below goes through `readString`, which takes any value or a throw.
      const error = thrown as Partial<ErrorLike>;

      // A property the clone rejects, or one that throws when read: only strings always cross.
      port.postMessage({
        id,
        response: {
          error: {
            name: readString(() => error.name),
            message:
              readString(() => error.message) ??
              'a plugin threw a value that cannot be read',
            stack: readString(() => error.stack),
          },
        },
      });
    }
  };

  const answer = async ({
    id,
    payload,
  }: RunnerInvokeRequest): Promise<void> => {
    try {
      port.postMessage({
        id,
        // Not through handleInvoke, whose error envelope drops `cause`.
        response:
          payload.data.name === 'fetchModule'
            ? { result: await environment.fetchModule(...payload.data.data) }
            : await environment.hot.handleInvoke(payload),
      });
    } catch (error) {
      fail(id, error);
    }
  };

  port.on('message', (request) => void answer(request));
};

const summary = (result: PrerenderResult, outDir: string): string => {
  const delegated =
    result.delegated.length > 0
      ? `, ${String(result.delegated.length)} delegated paths left to the server`
      : '';

  return `ui-router-server/vite: prerendered ${String(result.pages.length)} files and ${String(result.rules.length)} rules into ${outDir}${delegated}`;
};

/** The object form of the option, with its defaults in. */
interface PrerenderPlan {
  entry: string;
  /** The preloads, then the entry: the order the worker imports them in. */
  modules: readonly string[];
  environment: string;
}

/** What a loader hands the run half, and how to let go of it afterwards. */
interface LoadedPrerender {
  modules: PrerenderModules;
  dispose(): Promise<void>;
}

type PrerenderLoader = (base: string) => Promise<LoadedPrerender>;

// The dev-style loader: the worker's `ModuleRunner` fetches each module from a `DevEnvironment` here.
const runnerLoader =
  (
    plan: PrerenderPlan,
    config: ViteResolvedConfig,
    plugins: ViteResolvedConfig['plugins'],
  ): PrerenderLoader =>
  async (base) => {
    const [path, { MessageChannel }, { inspect }] = await Promise.all([
      nodePath(),
      nodeWorker(),
      nodeUtil(),
    ]);

    const environment = await createPrerenderEnvironment(
      config,
      plugins,
      base,
      plan.environment,
    );

    const { port1, port2 } = new MessageChannel();

    bridgePort(port1, environment, inspect);

    const local = (id: string): string =>
      id.startsWith('.') || path.isAbsolute(id)
        ? path.resolve(config.root, id)
        : id;

    return {
      modules: {
        modules: plan.modules.map(local),
        runner: { moduleRunner: resolveHere(VITE_MODULE_RUNNER), port: port2 },
      },
      dispose: async () => {
        port1.close();
        await environment.close();
      },
    };
  };

interface AggregateLike {
  errors?: readonly Thrown[];
}

// Rolldown rejects with an aggregate whose first member is the plugin's error; Rollup rejects with the error itself.
const buildFailure = (thrown: Thrown): Error => {
  // SAFETY: only `errors` is read, and a value without a first member falls through to `thrown`.
  const { errors } = (thrown ?? {}) as AggregateLike;
  const first = errors?.[0] ?? thrown;

  const message = isErrorLike(first)
    ? first.message
    : 'the build threw a value that is not an error';

  return new Error(`serverRouterPlugin: prerender failed: ${message}`, {
    cause: first,
  });
};

// The build-environment loader: Vite bundles each module, and the worker imports the chunks.
const buildLoader =
  (
    plan: PrerenderPlan,
    builder: PrerenderBuilder,
    environment: PrerenderBuildEnvironment,
  ): PrerenderLoader =>
  async () => {
    try {
      const { dispose, ...modules } = await buildPrerenderModules(
        builder,
        environment,
        plan.modules.length,
      );

      return { modules, dispose };
    } catch (error) {
      throw buildFailure(error);
    }
  };

// Load, then run: the worker gets modules it can import, whichever loader made them.
const runPrerender = async (
  plan: PrerenderPlan,
  config: ViteResolvedConfig,
  load: PrerenderLoader,
): Promise<void> => {
  const base = normalizeBase(config.base, 'serverRouterPlugin: prerender');
  const [fs, path] = await Promise.all([nodeFs(), nodePath()]);
  const outDir = path.resolve(config.root, config.build.outDir);

  const shellHtml = await fs.readFile(
    path.resolve(outDir, 'index.html'),
    'utf8',
  );

  const loaded = await load(base);
  let result: PrerenderResult;

  try {
    result = await runPrerenderModules(loaded.modules, {
      entry: path.resolve(config.root, plan.entry),
      outDir,
      base,
      shellHtml,
    });
  } finally {
    await loaded.dispose();
  }

  if (result.warnings.length > 0)
    throw new Error(
      `serverRouterPlugin: prerender: no route matched ${result.warnings.join(', ')}`,
    );

  config.logger.info(summary(result, outDir));
};

// The inline configs of builds that set the prerender environment up: their `buildApp` hook runs the script, not `closeBundle`.
const appBuilds = new WeakSet();

interface ViteBuildEnvironmentApi {
  BuildEnvironment: new (name: string, config: ViteResolvedConfig) => object;
}

// Vite calls this for an app build only; a build of the client alone never sets the environment up.
const createEnvironment = async (
  name: string,
  config: ViteResolvedConfig,
): Promise<object> => {
  // SAFETY: `VITE` resolves to the peer `vite`, whose `BuildEnvironment` takes these arguments on the peer range.
  const vite = (await import(resolveHere(VITE))) as ViteBuildEnvironmentApi;

  if (config.inlineConfig) appBuilds.add(config.inlineConfig);

  return new vite.BuildEnvironment(name, config);
};

// A build of the client alone, `vite build` without `--app` and every `build()` call: the script's environment gets a builder of the plugin's own.
const prerenderAfterClientBuild = async (
  plan: PrerenderPlan,
  config: ViteResolvedConfig,
  top: ViteResolvedConfig,
): Promise<void> => {
  const { inlineConfig = {} } = top;

  // An app build set the environment up: its `buildApp` hook runs the script.
  if (appBuilds.has(inlineConfig)) return;

  const builder = await createPrerenderBuilder(inlineConfig, top.logLevel);
  const environment = builder.environments[plan.environment];

  if (!environment)
    throw new Error(
      `serverRouterPlugin: prerender: the '${plan.environment}' environment is missing from the build's config`,
    );

  await runPrerender(plan, config, buildLoader(plan, builder, environment));
};

/**
 * Wraps a {@link ServerRouter} as a Vite plugin. The middleware installs in the
 * PRE position — synchronously inside `configureServer`, before Vite adds
 * its own middlewares — which is exactly where `connect-history-api-fallback`
 * sits and the only position that beats Vite's always-200 HTML fallback: a
 * redirect answers 302 and a mount-owned miss answers 404 before Vite can
 * serve `index.html`. The adapter's `shouldHandle` still lets module and
 * asset fetches pass untouched, essential under Vite where a mount's module
 * URLs share paths with its routes.
 *
 * `serveShell` defaults to rewriting `req.url` to the mount base and
 * `next()`ing into Vite's HTML/transform layer (dev) or `sirv` (preview);
 * point {@link ConnectAdapterOptions.shellPath} at the mount's actual HTML entry
 * when it isn't served at the base.
 *
 * With {@link ServerRouterPluginOptions.prerender | prerender}, `vite build`
 * runs the entry after the client build and fails when a listed path matches
 * no route.
 *
 * @throws from the build step when the entry has no default export function,
 * the built `index.html` is missing, or a listed path matches no route
 *
 * @example
 * ```ts
 * import type { ServerRouter } from 'ui-router-server';
 * import { serverRouterPlugin } from 'ui-router-server/vite';
 * import { defineConfig } from 'vite';
 *
 * declare const router: ServerRouter;
 *
 * export default defineConfig({
 *   plugins: [serverRouterPlugin(router, { prerender: { entry: './src/prerender.ts' } })],
 * });
 * ```
 */
export function serverRouterPlugin(
  router: ServerRouter,
  options: ServerRouterPluginOptions = {},
): ServerRouterPlugin {
  const { prerender, base: passed, ...adapter } = options;

  const job =
    // oxlint-disable-next-line anti-slop/no-runtime-typeof -- the option's own union: a string is shorthand for `{ entry }`
    typeof prerender === 'string' ? { entry: prerender } : prerender;

  const plan: PrerenderPlan | undefined = job && {
    entry: job.entry,
    modules: [...(job.preload ?? []), job.entry],
    environment: job.environment ?? PRERENDER_ENVIRONMENT,
  };

  // Built now so a misconfigured router throws at plugin construction; the base arrives later.
  createConnectMiddleware(router, adapter);
  let resolved: ViteResolvedConfig | undefined;
  let configured: PluginOption[] | undefined;

  const siteBase = (): string =>
    normalizeBase(resolved?.base ?? router.base, 'serverRouterPlugin');

  const served = (): ConnectMiddleware =>
    createConnectMiddleware(router, { ...adapter, base: siteBase() });

  const preview = (): ConnectMiddleware => {
    if (job === undefined || adapter.serveShell !== undefined) return served();
    const base = siteBase();

    return createConnectMiddleware(router, {
      ...adapter,
      base,
      serveShell: previewShell(
        () => resolved,
        base,
        adapter.shellPath ?? ((mount) => mount),
      ),
    });
  };

  return {
    name: 'ui-router-server',
    config({ base, plugins, environments: userEnvironments }, env) {
      // SAFETY: these are Vite's `PluginOption`s, which `object` covers in the public type.
      configured = plugins as PluginOption[] | undefined;

      const environments =
        plan !== undefined && env?.command === 'build' && usesBuildEnvironment()
          ? {
              [plan.environment]: prerenderEnvironmentOptions(
                plan.modules.length,
                createEnvironment,
                userEnvironments?.[plan.environment],
              ),
            }
          : undefined;

      const declared = router.base;

      if (declared !== undefined && base !== undefined) {
        if (base !== declared && `${base}/` !== declared)
          throw new Error(
            `serverRouterPlugin: Vite's base '${base}' differs from the router's base '${declared}'; set one of them`,
          );
      }

      const added: ViteUserConfig = {};

      if (declared !== undefined && base === undefined) added.base = declared;

      if (environments) added.environments = environments;

      return Object.keys(added).length > 0 ? added : undefined;
    },
    async configResolved(config) {
      resolved = config;

      for (const each of await flattenPlugins(configured))
        userPlugins.add(each);

      if (!config.base.startsWith('/')) return;

      if (
        passed !== undefined &&
        normalizeBase(passed, 'serverRouterPlugin') !== siteBase()
      )
        throw new Error(
          `serverRouterPlugin: the base option '${passed}' differs from Vite's base '${config.base}'; set Vite's base`,
        );

      await checkUndeclaredBase(router, config.base, 'serverRouterPlugin');
    },
    configureServer(server) {
      server.middlewares.use(served());
    },
    configurePreviewServer(server) {
      server.middlewares.use(preview());
    },
    options(inputOptions) {
      // Vite merges a top-level `input` object into the environment's, and the client's entries are not the script's.
      return plan && this.environment?.name === plan.environment
        ? { ...inputOptions, input: prerenderInputs(plan.modules.length) }
        : undefined;
    },
    async resolveId(id) {
      const root = this.environment?.config.root;

      return plan === undefined || root === undefined
        ? undefined
        : resolvePrerenderInput(id, plan.modules, root);
    },
    load(id) {
      return plan && loadPrerenderInput(id, plan.modules);
    },
    buildApp: {
      order: 'post',
      async handler(app) {
        const environment = plan && app.environments[plan.environment];
        const client = app.environments.client;

        // A plain `vite build` calls this hook too, with the client environment alone.
        if (!plan || !environment || !client) return;

        const all = Object.values(app.environments).filter(
          (each) => each !== undefined,
        );

        // Vite builds every environment itself only while no hook has built one, and this hook is about to.
        const untouched = all.every((each) => !each.isBuilt);

        for (const each of untouched ? all : [client])
          if (each !== environment && !each.isBuilt) await app.build(each);

        await runPrerender(
          plan,
          client.config,
          // SAFETY: Vite's builder resolves `build` with the bundler's output, or with a watcher.
          buildLoader(plan, app as PrerenderBuilder, environment),
        );
      },
    },
    closeBundle: {
      order: 'post',
      sequential: true,
      async handler(error) {
        const environment = this.environment;

        if (environment && environment.name !== 'client') return;
        // Under `buildApp`, `configResolved` last saw another environment's config.
        const config = environment?.config ?? resolved;

        if (plan === undefined || !config || error) return;

        if (config.command !== 'build' || config.build.ssr) return;

        const top = environment?.getTopLevelConfig() ?? config;

        if (!usesBuildEnvironment()) {
          // The client environment's own list leaves out plugins that apply to server environments.
          await runPrerender(
            plan,
            config,
            runnerLoader(plan, config, top.plugins),
          );

          return;
        }

        await prerenderAfterClientBuild(plan, config, top);
      },
    },
  };
}
