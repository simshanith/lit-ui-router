/**
 * The modular runtime's headless router (#2636): the state tree, globals,
 * transition service and `StateService`. Location, url compilation, url
 * sync and url rules arrive through `router.plugin()` from their own
 * modules, so a headless router's bundle holds none of them.
 *
 * @internal
 * @module
 */
/* oxlint-disable anti-slop/no-unknown-parameters, anti-slop/no-unknown-returns -- an error handler takes, and an onInvalid callback returns, core's untyped (`any`) values */

import { Glob } from './glob.ts';
import { Queue, UIRouterGlobals } from './globals.ts';
import { buildConfigParams, isString, Param, parametersOf } from './params.ts';
import { PathNode, paramValues } from './path.ts';
import type { Path } from './path.ts';
import { rejectWith, silenceUncaught, when } from './promise.ts';
import { Rejection, RejectType } from './rejection.ts';
import { StateRegistry } from './state-tree.ts';
import type {
  StateDeclaration,
  StateObject,
  StateOrName,
} from './state-tree.ts';
import { TargetState } from './target-state.ts';
import type { RawParams, TransitionOptions } from './target-state.ts';
import type { Transition, TransitionRunOptions } from './transition.ts';
import { defaultTransOpts, TransitionService } from './transition-service.ts';
import type { UrlMatcherFactory } from './url-matcher-factory.ts';
import type {
  LocationConfig,
  LocationServices,
  UrlService,
} from './url-service.ts';

// The one console method the default error handler calls; ES2022 has no console.
declare const console: { error(...data: unknown[]): void };

export type ErrorHandler = (error: unknown) => void;

/** What `transitionTo` returns: its promise, carrying the transition it started. */
export type TransitionPromise = Promise<StateDeclaration> & {
  transition?: Transition;
};

// What core's default handler logs: the failure, and its stack or its detail's stack when it has one.
const loggedArgs = (error: unknown): unknown[] => {
  if (error instanceof Error && error.stack) return [error, error.stack];

  if (!(error instanceof Rejection)) return [error];

  const { detail } = error;

  // Core logs any detail's truthy `stack`, Error or not.
  const stack: unknown =
    detail instanceof Object && 'stack' in detail ? detail.stack : undefined;

  return stack ? [error.toString(), stack] : [error.toString()];
};

/**
 * The default error handler: what core's logs, in one `console.error` call.
 * Not `reportError`, which reports an uncaught error; core only logs.
 */
const logError: ErrorHandler = (error) => {
  console.error(...loggedArgs(error));
};

// Core's `defaults`: only the default keys, the caller's value where it set one.
const withDefaults = <T extends object>(
  options: T | undefined,
  defaults: T,
): T => {
  const result = { ...defaults };

  if (options)
    for (const key of Object.keys(result))
      if (key in options)
        // SAFETY: `key in options` held just above; T's keys are the defaults'.
        result[key as keyof T] = options[key as keyof T];

  return result;
};

/** `href` options: core's `HrefOptions`. */
export interface HrefOptions {
  relative?: StateOrName;
  lossy?: boolean;
  inherit?: boolean;
  absolute?: boolean;
}

/** An `onInvalid` callback: core's `OnInvalidCallback`, without the injector. */
export type OnInvalidCallback = (
  toState: TargetState,
  fromState: TargetState,
) => unknown;

// Core's PathUtils.makeTargetState: the path's last state, with every node's param values.
const pathTarget = (registry: StateRegistry, path: Path): TargetState =>
  new TargetState(registry, path.at(-1)!.state, paramValues(path), {});

// The states both paths start with: core's `ancestors`.
const commonAncestors = (first: StateObject, second: StateObject) => {
  const common: StateObject[] = [];

  for (const [index, state] of first.path.entries()) {
    if (state !== second.path[index]) break;
    common.push(state);
  }

  return common;
};

// Core's StateParams.$inherit: the shared ancestors' inheriting params' current values, then the new ones.
const inheritedParams = (
  current: RawParams,
  newParams: RawParams,
  $current: StateObject,
  $to: StateObject,
): RawParams => {
  const inherited: RawParams = {};

  for (const ancestor of commonAncestors($current, $to))
    for (const { id, inherit } of parametersOf(ancestor, { inherit: false }))
      if (inherit && !Object.hasOwn(inherited, id)) {
        const value: unknown = current[id];
        inherited[id] = value;
      }

  return { ...inherited, ...newParams };
};

// Core's is()/includes() check: the given values against the current ones.
const paramsMatch = (
  state: StateObject,
  params: RawParams,
  current: RawParams,
): boolean => {
  const schema = parametersOf(state).filter(({ id }) =>
    Object.hasOwn(params, id),
  );

  return Param.equals(schema, Param.values(schema, params), current);
};

/** Core's `StateService`, without `lazyLoad`. Its methods are bound, as core's. */
export class StateService {
  readonly #router: UIRouter;
  #defaultErrorHandler: ErrorHandler = logError;
  #invalidCallbacks: OnInvalidCallback[] = [];

  constructor(router: UIRouter) {
    this.#router = router;

    // Core binds every method, so `const { go } = router.stateService` works.
    this.go = this.go.bind(this);
    this.transitionTo = this.transitionTo.bind(this);
    this.target = this.target.bind(this);
    this.href = this.href.bind(this);
    this.is = this.is.bind(this);
    this.includes = this.includes.bind(this);
    this.get = this.get.bind(this);
    this.reload = this.reload.bind(this);
    this.onInvalid = this.onInvalid.bind(this);
    this.defaultErrorHandler = this.defaultErrorHandler.bind(this);
    this.getCurrentPath = this.getCurrentPath.bind(this);
  }

  /** The transition in flight. */
  get transition(): Transition | null | undefined {
    return this.#router.globals.transition;
  }

  /** The current state's param values. */
  get params(): RawParams {
    return this.#router.globals.params;
  }

  /** The current state's declaration. */
  get current(): StateDeclaration {
    return this.#router.globals.current;
  }

  /** The current state. */
  get $current(): UIRouterGlobals['$current'] {
    return this.#router.globals.$current;
  }

  /**
   * Sets, and returns, the handler `transitionTo` passes a failure to: every
   * one but IGNORED, ABORTED and a redirect, so a plain SUPERSEDED reaches it.
   */
  defaultErrorHandler(handler?: ErrorHandler): ErrorHandler {
    return (this.#defaultErrorHandler = handler || this.#defaultErrorHandler);
  }

  /**
   * A target, with `options.reloadState` set from `options.reload`: true
   * reloads from the root. Throws for an unknown reload state.
   */
  target(
    identifier: StateOrName,
    params?: RawParams,
    options: TransitionOptions = {},
  ): TargetState {
    const { reload } = options;
    const registry = this.#router.stateRegistry;

    if (reload instanceof Object && !reload.name)
      throw new Error('Invalid reload state object');

    options.reloadState =
      reload === true
        ? registry.root()
        : registry.matcher.find(
            // '' is the root's name: core reloads from it.
            reload === false ? undefined : reload,
            options.relative ?? undefined,
          );

    if (reload && !options.reloadState) {
      // As core: a string names itself, anything else its `name`, so a number reads 'undefined'.
      // SAFETY: an untyped caller may pass any truthy value; Object() boxes a primitive.
      const { name } = Object(reload) as { name?: unknown };

      throw new Error(
        `No such reload state '${String(isString(reload) ? reload : name)}'`,
      );
    }

    // SAFETY: the options carry transitions; TargetState keeps them opaque.
    return new TargetState(registry, identifier, params, options);
  }

  /**
   * Adds a callback for a target that names no registered state. A callback
   * may return a target (or a promise of one) to go to instead; the first
   * that does wins. Returns the deregister function.
   */
  onInvalid(callback: OnInvalidCallback): () => void {
    this.#invalidCallbacks.push(callback);

    return () => {
      const index = this.#invalidCallbacks.indexOf(callback);

      if (index >= 0) this.#invalidCallbacks.splice(index, 1);
    };
  }

  /** Goes to the state, relative to the current one, inheriting its params. */
  go(
    to: StateOrName,
    params?: RawParams,
    options?: TransitionOptions,
  ): TransitionPromise {
    const goDefaults: TransitionOptions = {
      ...defaultTransOpts,
      relative: this.$current,
      inherit: true,
    };

    return this.transitionTo(to, params, withDefaults(options, goDefaults));
  }

  /** Reloads the current state, or from the given state down. */
  reload(reloadState?: StateOrName): TransitionPromise {
    return this.transitionTo(this.current, this.params, {
      reload: reloadState === undefined ? true : reloadState,
      inherit: false,
      notify: false,
    });
  }

  /**
   * Whether the state is the current one, with these param values if given;
   * undefined for an unknown state.
   */
  is(
    stateOrName: StateOrName,
    params?: RawParams,
    options?: { relative?: StateOrName },
  ): boolean | undefined {
    const { relative } = withDefaults(options, { relative: this.$current });

    const state = this.#router.stateRegistry.matcher.find(
      stateOrName,
      relative,
    );

    if (!state) return undefined;

    if (this.$current !== state) return false;

    return !params || paramsMatch(state, params, this.params);
  }

  /**
   * Whether the current state is the state or a descendant (a glob name
   * matches the current name), with these param values if given; undefined
   * for an unknown state.
   */
  includes(
    stateOrName: StateOrName,
    params?: RawParams,
    options?: { relative?: StateOrName },
  ): boolean | undefined {
    const { relative } = withDefaults(options, { relative: this.$current });
    const glob = isString(stateOrName) && Glob.fromString(stateOrName);
    let identifier = stateOrName;

    if (glob) {
      if (!glob.matches(this.$current.name)) return false;
      identifier = this.$current.name;
    }

    const state = this.#router.stateRegistry.matcher.find(identifier, relative);

    if (!state) return undefined;

    if (!this.$current.includes[state.name]) return false;

    return !params || paramsMatch(state, params, this.params);
  }

  /**
   * The url for the state and params, or null when it has none or no url
   * plugin is installed. With url rules alone it's the formatted path; a
   * location plugin adds its base and hash prefix.
   */
  href(
    stateOrName: StateOrName,
    params?: RawParams | null,
    options?: HrefOptions,
  ): string | null {
    const { relative, lossy, inherit, absolute } = withDefaults<HrefOptions>(
      options,
      { lossy: true, inherit: true, absolute: false, relative: this.$current },
    );

    const state = this.#router.stateRegistry.matcher.find(
      stateOrName,
      relative,
    );

    if (!state) return null;

    const values = inherit
      ? inheritedParams(this.params, params || {}, this.$current, state)
      : params || {};

    const nav = lossy ? state.navigable : state;

    if (!nav?.url) return null;

    const { urlService, locationConfig } = this.#router;

    // Without a location there is no url shape: the bare path.
    return urlService && locationConfig
      ? urlService._href(nav.url, values, { absolute: Boolean(absolute) })
      : nav.url.format(values);
  }

  /** Every registered declaration. */
  get(): StateDeclaration[];
  /** The registered declaration, resolved relative to `base` or the current state; null when unknown. */
  get(stateOrName: StateOrName, base?: StateOrName): StateDeclaration | null;
  get(
    ...args: [stateOrName?: StateOrName, base?: StateOrName]
  ): StateDeclaration[] | StateDeclaration | null {
    const registry = this.#router.stateRegistry;

    if (args.length === 0) return registry.get();

    return registry.get(args[0], args[1] || this.$current);
  }

  /** The last successful transition's `to` path, else the root's. */
  getCurrentPath(): Path {
    const latest = this.#router.globals.successfulTransitions.peekTail();

    return latest
      ? latest.treeChanges().to
      : [new PathNode(this.#router.stateRegistry.root())];
  }

  /**
   * Starts a transition and follows its redirects. Resolves with the final
   * target's declaration, or the current one when ignored; rejects otherwise.
   */
  transitionTo(
    to: StateOrName,
    toParams: RawParams = {},
    options: TransitionOptions = {},
  ): TransitionPromise {
    const router = this.#router;
    const { globals } = router;
    const getCurrent = () => globals.transition;

    // SAFETY: `current` is replaced just below, and `redirectedFrom` is only ever a Transition.
    const runOptions = Object.assign(
      withDefaults(options as TransitionRunOptions, defaultTransOpts),
      { current: getCurrent },
    );

    const ref = this.target(to, toParams, runOptions);
    const currentPath = this.getCurrentPath();

    // Core then rejects a target that exists but isn't valid; here one that exists is always valid.
    if (!ref.exists()) return this.#handleInvalidTarget(currentPath, ref);

    if (runOptions.supercede === false && getCurrent())
      return Rejection.ignored(
        'Another transition is in progress and supercede has been set to false in TransitionOptions for the transition. So the transition was ignored in favour of the existing one in progress.',
      ).toPromise();

    const rejected =
      (trans: Transition) =>
      (error: unknown): Promise<StateDeclaration> => {
        if (error instanceof Rejection) {
          const isLatest = globals.lastStartedTransitionId <= trans.$id;

          if (error.type === RejectType.IGNORED) {
            // Puts back a url the ignored transition's sync changed.
            if (isLatest) router.urlService?._update();

            return when(globals.current);
          }

          const { detail } = error;

          if (
            error.type === RejectType.SUPERSEDED &&
            error.redirected &&
            detail instanceof TargetState
          ) {
            const redirect = trans.redirect(detail);

            return redirect.run().catch(rejected(redirect));
          }

          if (error.type === RejectType.ABORTED) {
            if (isLatest) router.urlService?._update();

            return rejectWith(error);
          }
        }

        this.defaultErrorHandler()(error);

        return rejectWith(error);
      };

    const transition = router.transitionService.create(currentPath, ref);
    const promise = transition.run().catch(rejected(transition));
    void silenceUncaught(promise);

    return Object.assign(promise, { transition });
  }

  /** Restores the default error handler and drops the onInvalid callbacks. */
  dispose(): void {
    this.defaultErrorHandler(() => undefined);
    this.#invalidCallbacks = [];
  }

  // Core's _handleInvalidTargetState: each onInvalid callback in turn, until one redirects.
  #handleInvalidTarget(
    fromPath: Path,
    toState: TargetState,
  ): Promise<StateDeclaration> {
    const { globals, stateRegistry } = this.#router;
    const fromState = pathTarget(stateRegistry, fromPath);
    const latestThing = () => globals.transitionHistory.peekTail();
    const latest = latestThing();
    const callbacks = new Queue([...this.#invalidCallbacks]);

    const checkForRedirect = (
      result: unknown,
    ): Promise<StateDeclaration> | undefined => {
      if (!(result instanceof TargetState)) return undefined;

      // Recreated, in case the state is defined by now.
      const target = this.target(
        result.identifier(),
        result.params(),
        result.options(),
      );

      if (!target.valid()) return Rejection.invalid(target.error()).toPromise();

      if (latestThing() !== latest) return Rejection.superseded().toPromise();

      return this.transitionTo(
        target.identifier(),
        target.params(),
        target.options(),
      );
    };

    const invokeNext = (): Promise<StateDeclaration> => {
      const callback = callbacks.dequeue();

      if (callback === undefined)
        return Rejection.invalid(toState.error()).toPromise();

      return when(callback(toState, fromState))
        .then(checkForRedirect)
        .then((result) => result || invokeNext());
    };

    return invokeNext();
  }
}

let nextId = 0;

/** What `router.plugin()` installs: core's `UIRouterPlugin`. */
export interface UIRouterPlugin {
  /** The plugin name. */
  name: string;
  /** Called when the router is disposed. */
  dispose?(router: UIRouter): void;
  /** @internal A built-in's dispose slot; see {@link DisposeRank}. */
  _disposeRank?: DisposeRank;
}

/**
 * @internal Core's dispose order, whatever the install order: 0 the
 * router's services, 1 the url service and its rules, and 2 (the default)
 * plugins, the location among them, as installed.
 */
export type DisposeRank = 0 | 1 | 2;

/** A plugin's constructor or factory; `plugin()` calls it with `new`, as core does. */
export type PluginFactory<T extends UIRouterPlugin, O> =
  | (new (router: UIRouter, options: O) => T)
  | ((router: UIRouter, options: O) => T);

interface Disposable {
  dispose?(router: UIRouter): void;
  _disposeRank?: DisposeRank;
}

/**
 * The headless router: core's state tree, globals, transition service and
 * state service. A location or url rules plugin installs
 * `urlMatcherFactory` (compiling state urls) and `urlService`; a location
 * plugin also sets `locationService` and `locationConfig`, and the url
 * rules plugin adds `urlService.rules`.
 */
export class UIRouter {
  /** A unique id for the router. */
  readonly $id: number = nextId++;
  /** @internal Set by `dispose()`; hooks still queued reject ABORTED. */
  _disposed = false;
  /** Router-wide state: the current state, params and transition. */
  readonly globals: UIRouterGlobals = new UIRouterGlobals();
  /** Set by a location or url rules plugin: compiles state urls. */
  urlMatcherFactory?: UrlMatcherFactory;
  /** @internal Compiles a state's params (and url once a url plugin installs). */
  _compileState: (state: StateObject) => void = buildConfigParams;
  /** Registers and looks up states. */
  readonly stateRegistry: StateRegistry = new StateRegistry((state) => {
    this._compileState(state);
  });

  /** Registers global transition hooks. */
  readonly transitionService: TransitionService = new TransitionService(this);
  /** Starts transitions and reads the current state. */
  readonly stateService: StateService = new StateService(this);
  /** Set by a location or url rules plugin. */
  urlService?: UrlService;
  /** Set by a location plugin. */
  locationService?: LocationServices;
  /** Set by a location plugin. */
  locationConfig?: LocationConfig;
  readonly #disposables: Disposable[] = [];
  readonly #services: ReadonlySet<Disposable> = new Set<Disposable>([
    this.globals,
    this.stateService,
    this.stateRegistry,
    this.transitionService,
  ]);
  // Null-prototype, as a plugin name like `constructor` is a key.
  // SAFETY: an empty object; only plugin() adds to it.
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- plugins by name, as core's _plugins
  readonly #plugins: Record<string, UIRouterPlugin> = Object.create(
    null,
  ) as Record<string, UIRouterPlugin>;

  constructor() {
    this.globals.$current = this.stateRegistry.root();
    this.globals.current = this.globals.$current.self;

    this.#disposables.push(...this.#services);
  }

  /** Registers an object whose `dispose(router)` runs when the router is disposed. */
  disposable(disposable: Disposable): void {
    this.#disposables.push(disposable);
  }

  /**
   * Installs a plugin: calls it with the router and options, then keeps it
   * by name and disposes it with the router. Returns the plugin.
   */
  plugin<T extends UIRouterPlugin, O = Record<string, never>>(
    plugin: PluginFactory<T, O>,
    // SAFETY: core passes {} when no options are given.
    options: O = {} as O,
  ): T {
    // SAFETY: as core, a plugin function is called with `new`; a function declaration or class allows it.
    const Plugin = plugin as new (router: UIRouter, options: O) => T;
    const instance = new Plugin(this, options);

    if (!instance.name)
      throw new Error(
        // oxlint-disable-next-line typescript/no-base-to-string -- core's message stringifies the instance
        `Required property \`name\` missing on plugin: ${String(instance)}`,
      );

    this.#disposables.push(instance);
    this.#plugins[instance.name] = instance;

    return instance;
  }

  /** The installed plugin by name. */
  getPlugin(pluginName: string): UIRouterPlugin | undefined;
  /** Every installed plugin. */
  getPlugin(): UIRouterPlugin[];
  getPlugin(
    pluginName?: string,
  ): UIRouterPlugin | UIRouterPlugin[] | undefined {
    return pluginName
      ? this.#plugins[pluginName]
      : Object.values(this.#plugins);
  }

  /**
   * Disposes one disposable, or else the router: queued hooks reject, and
   * every service and plugin lets go of its state, in the order they were
   * added. A disposable that throws stays for the next call, as in core.
   */
  dispose(disposable?: Disposable): void {
    if (disposable?.dispose) {
      disposable.dispose(this);

      return;
    }

    this._disposed = true;

    const rank = (each: Disposable) =>
      this.#services.has(each) ? 0 : (each._disposeRank ?? 2);

    // A stable sort: each rank keeps its install order.
    const ordered = [...this.#disposables].sort((a, b) => rank(a) - rank(b));

    for (const each of ordered) {
      try {
        each.dispose?.(this);
        const index = this.#disposables.indexOf(each);

        if (index >= 0) this.#disposables.splice(index, 1);
      } catch {
        // As core: one failing disposable doesn't stop the rest.
      }
    }
  }
}
