/**
 * Core's `Trace` for the modular runtime (#2636), as a plugin: the category
 * switches, and console lines built from public transition hooks and the
 * view service's sync listener. Installing `tracePlugin` is the only way this
 * module enters a bundle, so the headless router carries none of it.
 *
 * @internal
 * @module
 */

import type { HookMatchCriteria, HookResult } from './hook-registry.ts';
import { isString } from './params.ts';
import { paramValues } from './path.ts';
import type { Path } from './path.ts';
import { Rejection, stringify } from './rejection.ts';
import type { Resolvable } from './resolve-context.ts';
import type { UIRouter, UIRouterPlugin } from './router.ts';
import type { StateDeclaration } from './state-tree.ts';
import type { RawParams } from './target-state.ts';
import type { Transition } from './transition.ts';
import type {
  ActiveUIView,
  ViewConfig,
  ViewContext,
  ViewTuple,
} from './view-service.ts';

// The HOOK warning ships in dist/development only: see the README's builds section.
const DEV = import.meta.env?.DEV !== false;

// The console methods trace writes with; ES2022 has no console.
declare const console: {
  log(message: string | readonly object[]): void;
  table?(rows: readonly object[]): void;
  warn(message: string): void;
};

const log = (message: string): void => {
  console.log(message);
};

// As core's safeConsole: a console with no table() logs the rows.
const table = (rows: readonly object[]): void => {
  if (console.table) console.table(rows);
  else console.log(rows);
};

/** Core's `Category` enum: each trace category's name and number. */
export const Category = {
  /** Each path a transition fetches resolvables for, and each value. */
  RESOLVE: 0,
  /** Each transition's start and its success or rejection. */
  TRANSITION: 1,
  /** Core's hook invocations. The runtime logs nothing under it yet. */
  HOOK: 2,
  /** What a `ui-view` reports: the config it takes, and its renderer's events. */
  UIVIEW: 3,
  /** View configs activated and removed, `ui-view`s registered, and each sync's pairing. */
  VIEWCONFIG: 4,
} as const;

/** A category number: one of the {@link Category} values. */
export type Category = (typeof Category)[keyof typeof Category];

/** One of core's category names. */
export type CategoryName = keyof typeof Category;

/**
 * A category as `enable()`, `disable()` and `enabled()` take it: one of
 * core's names or numbers, or a name added with `registerCategory()`.
 */
export type TraceCategory =
  | Category
  | CategoryName
  | (string & Record<never, never>);

const CORE_NAMES: readonly string[] = Object.keys(Category);

const nameOf = (category: TraceCategory): string =>
  isString(category) ? category : CORE_NAMES[category];

const withoutEmptyHash = (params: RawParams) => {
  if (params['#'] != null) return params;
  const { '#': _hash, ...rest } = params;

  return rest;
};

/** @internal Core's `Transition#toString()`, which `./compat` installs. */
export const transitionString = (trans: Transition): string => {
  const fromParams = stringify(
    withoutEmptyHash(paramValues(trans.treeChanges('from'))),
  );

  const toParams = stringify(withoutEmptyHash(trans.params()));
  const toValid = trans.valid() ? '' : '(X) ';

  return `Transition#${trans.$id}( '${trans.$from().name}'${fromParams} -> ${toValid}'${trans.$to().name}'${toParams} )`;
};

const contextName = ({ name }: ViewContext): string => name || '(root)';

const uiViewString = (uiView: ActiveUIView | undefined): string => {
  if (!uiView) return 'ui-view (defunct)';

  return `[ui-view#${uiView.id} ${uiView.$type}:${uiView.fqn} (${uiView.name}@${contextName(uiView.creationContext)})]`;
};

const viewConfigString = ({ $id, viewDecl }: ViewConfig): string =>
  `[View#${$id} from '${contextName(viewDecl.$context!)}' state]: target ui-view: '${viewDecl.$uiViewName}@${viewDecl.$uiViewContextAnchor}'`;

// Core prints a context as StateObject#fqn does: its ancestors' names, joined.
const contextFqn = ({ name, parent }: ViewContext): string => {
  const prefix = parent ? contextFqn(parent) : '';

  return prefix ? `${prefix}.${name}` : name;
};

// Core's maxLength(200, …).
const clip = (text: string): string =>
  text.length > 200 ? `${text.slice(0, 197)}...` : text;

/**
 * The trace switches and the lines a view layer writes: core's `Trace`.
 * {@link tracePlugin} makes one for its router, or takes one to share.
 *
 * @example
 * ```ts
 * import { UIRouter } from 'ui-router-runtime';
 * import { Trace, tracePlugin } from 'ui-router-runtime/trace';
 *
 * const trace = new Trace();
 * trace.enable('TRANSITION');
 *
 * // Two routers, one set of switches.
 * new UIRouter().plugin(tracePlugin, { trace });
 * new UIRouter().plugin(tracePlugin, { trace });
 * ```
 */
export class Trace {
  readonly #names: string[] = [...CORE_NAMES];
  readonly #enabled = new Set<string>();

  #set(on: boolean, categories: readonly TraceCategory[]): void {
    for (const name of categories.length
      ? categories.map(nameOf)
      : this.#names) {
      if (DEV && on && categories.length && name === 'HOOK')
        console.warn(
          'The HOOK trace category logs nothing on ui-router-runtime yet',
        );

      if (on) this.#enabled.add(name);
      else this.#enabled.delete(name);
    }
  }

  /** Turns the categories on; with none given, every one, registered ones included. */
  enable(...categories: TraceCategory[]): void {
    this.#set(true, categories);
  }

  /** Turns the categories off; with none given, every one. */
  disable(...categories: TraceCategory[]): void {
    this.#set(false, categories);
  }

  /** Whether the category is on. */
  enabled(category: TraceCategory): boolean {
    return this.#enabled.has(nameOf(category));
  }

  /**
   * Adds a category beyond core's five, so `enable()` and `disable()` with
   * no argument cover it. Core has no counterpart: its categories are fixed.
   */
  registerCategory(name: string): void {
    if (!this.#names.includes(name)) this.#names.push(name);
  }

  /** Logs a `ui-view`'s event under `UIVIEW`, as core's renderers do. */
  traceUIViewEvent(
    event: string,
    viewData: ActiveUIView | undefined,
    extra = '',
  ): void {
    // Through enabled(), so a tracer derived from this one can answer for it.
    if (this.enabled('UIVIEW'))
      log(`ui-view: ${event.padEnd(30)} ${uiViewString(viewData)}${extra}`);
  }

  /** Logs the view config a `ui-view` takes, under `UIVIEW`. */
  traceUIViewConfigUpdated(
    viewData: ActiveUIView | undefined,
    context: string | ViewContext,
  ): void {
    this.traceUIViewEvent(
      'Updating',
      viewData,
      ` with ViewConfig from context='${isString(context) ? context : contextFqn(context)}'`,
    );
  }
}

declare module './router.js' {
  interface UIRouter {
    /** Set by `tracePlugin`: the router's trace switches. It stays once the plugin is disposed, as core's does. */
    trace?: Trace;
  }
}

/** {@link tracePlugin}'s options. */
export interface TracePluginOptions {
  /** A tracer to share with other routers; each router gets its own without it. */
  trace?: Trace;
}

/** What {@link tracePlugin} returns. */
export interface TracePlugin extends UIRouterPlugin {
  /** The router's trace switches. */
  trace: Trace;
}

const TRACE_PLUGIN = 'runtime.trace';

// A disposed plugin stays the router's by name: installing again registers fresh hooks.
const disposed = new WeakSet<TracePlugin>();

// Ahead of every hook an app registers, as core logs outside its hooks.
const FIRST = 1e9;

// Core's ignored hook's priority; its invalid hook is the only one after it.
const IGNORED_PRIORITY = -9999;

// Core's RESOLVE_HOOK_PRIORITY: the resolve hooks' slots.
const RESOLVE_PRIORITY = 1000;

const RESOLVE_PHASES = [
  ['onStart', 'EAGER'],
  ['onEnter', 'LAZY'],
  ['onFinish', 'LAZY'],
] as const;

const noop = (): undefined => undefined;

const stateNames = (path: Path): string =>
  path.map(({ state }) => state.name || '(root)').join();

const SYNC_UIVIEW = 'uiview component fqn';

const SYNC_CONFIG = 'view config state (view name)';

const fqnOf = ({ uiView }: ViewTuple): string => uiView?.fqn ?? '';

/**
 * Installs core's trace on the router: sets `router.trace`, and logs
 * transitions (`TRANSITION`), resolves (`RESOLVE`, with `resolvesPlugin`) and
 * view configs and syncs (`VIEWCONFIG`, with `viewsPlugin`) to the console,
 * under core's category names. Every category starts off, and a transition
 * gets hooks only for the categories on when it is created. The first install
 * on a router decides its tracer: a later one returns the same plugin.
 *
 * @example
 * ```ts
 * import { UIRouter } from 'ui-router-runtime';
 * import { tracePlugin } from 'ui-router-runtime/trace';
 *
 * const router = new UIRouter();
 * const { trace } = router.plugin(tracePlugin);
 *
 * trace.enable('TRANSITION');
 * router.stateRegistry.register({ name: 'home' });
 * await router.stateService.go('home');
 * ```
 */
// A `function` declaration, not an arrow: `plugin()` calls it with `new`.
export function tracePlugin(
  router: UIRouter,
  options: TracePluginOptions = {},
): TracePlugin {
  // SAFETY: only tracePlugin installs under this name.
  const installed = router.getPlugin(TRACE_PLUGIN) as TracePlugin | undefined;

  if (installed && !disposed.has(installed)) {
    if (DEV && options.trace && options.trace !== installed.trace)
      console.warn(
        'tracePlugin is already installed on this router: its tracer stays, and the `trace` option is ignored',
      );

    return installed;
  }

  const trace = options.trace ?? new Trace();
  const { transitionService } = router;
  const seen = new WeakSet<Resolvable>();
  const registered = new Set<ActiveUIView>();
  let offSync: (() => void) | undefined;

  router.trace = trace;

  const label = (trans: Transition) => `Transition #${trans.$id}-${router.$id}`;

  // As core, a category turned off stops its lines at once.
  const put = (category: CategoryName, message: string): void => {
    if (trace.enabled(category)) log(message);
  };

  // Core's stringify(trans): the transition's toString(), quoted.
  const quoted = (trans: Transition) => `"${transitionString(trans)}"`;

  const synced = (tuples: ViewTuple[]): void => {
    const uiViews = router.viewService!._pluginapi._registeredUIViews();

    for (const uiView of uiViews)
      if (!registered.has(uiView)) {
        registered.add(uiView);

        put('VIEWCONFIG', `VIEWCONFIG: -> Registering ${uiViewString(uiView)}`);
      }

    for (const uiView of registered)
      if (!uiViews.includes(uiView)) {
        registered.delete(uiView);

        put(
          'VIEWCONFIG',
          `VIEWCONFIG: <- Deregistering ${uiViewString(uiView)}`,
        );
      }

    if (trace.enabled('VIEWCONFIG'))
      table(
        [...tuples]
          .sort((a, b) => fqnOf(a).localeCompare(fqnOf(b)))
          .map(({ uiView, viewConfig }) => ({
            [SYNC_UIVIEW]: uiView?.fqn,
            [SYNC_CONFIG]:
              viewConfig &&
              `${viewConfig.viewDecl.$context!.name}: (${viewConfig.viewDecl.$name})`,
          })),
      );
  };

  // The views plugin may install after this one.
  const watchSyncs = () => {
    offSync ??= router.viewService?._pluginapi._onSync(synced);
  };

  watchSyncs();

  const resolvablesOf = (trans: Transition): Resolvable[] =>
    trans.treeChanges('to').flatMap((node) => node.resolvables ?? []);

  const resolves = () =>
    trace.enabled('RESOLVE') && router.getPlugin('runtime.resolves');

  // Logs each value the transition fetched since the last call, now or once it settles.
  const traceResolved = (trans: Transition): undefined => {
    for (const resolvable of resolvablesOf(trans)) {
      const { promise } = resolvable;

      if (!promise || seen.has(resolvable)) continue;

      seen.add(resolvable);

      const report = () => {
        // Core nulls resolveFn once it has run; a value given as data never ran.
        if (!resolvable.resolveFn)
          put(
            'RESOLVE',
            `${label(trans)}:               <- Resolved  ${resolvable.toString()} to: ${clip(stringify(resolvable.data))}`,
          );
      };

      if (resolvable.resolved) report();
      else promise.then(report, noop);
    }

    return undefined;
  };

  const traceTransition = (trans: Transition): void => {
    // Ahead of core's ignored and invalid checks, which end BEFORE: where core logs the start.
    trans.onBefore(
      {},
      (): HookResult => {
        if (trans.ignored())
          put('TRANSITION', `${label(trans)}: Ignored  <> ${quoted(trans)}`);
        else if (trans.valid())
          put('TRANSITION', `${label(trans)}: Started  -> ${quoted(trans)}`);

        return undefined;
      },
      { priority: IGNORED_PRIORITY + 1 },
    );
  };

  const traceResolves = (trans: Transition): void => {
    // What an earlier transition fetched is not this one's to report.
    for (const resolvable of resolvablesOf(trans))
      if (resolvable.promise) seen.add(resolvable);

    for (const [event, when] of RESOLVE_PHASES) {
      trans[event](
        {},
        (_trans: Transition, state?: StateDeclaration | null): HookResult => {
          const to = trans.treeChanges('to');

          // A state hook fetches for the path down to its state.
          const path = state
            ? to.slice(0, to.findIndex((node) => node.state.self === state) + 1)
            : to;

          put(
            'RESOLVE',
            `${label(trans)}:         Resolving ${stateNames(path)} (${when})`,
          );

          return undefined;
        },
        { priority: RESOLVE_PRIORITY + 1 },
      );
      trans[event]({}, traceResolved, { priority: RESOLVE_PRIORITY - 1 });
    }
  };

  // Logs an end as its hooks are matched, where core does: an aborted transition, or a disposed router's, runs none of them.
  const atEnd = (report: () => void): HookMatchCriteria => ({
    to: () => {
      try {
        report();
      } catch (error) {
        // As a hook's own throw.
        router.stateService.defaultErrorHandler()(Rejection.normalize(error));
      }

      return true;
    },
  });

  // Each transition gets hooks for the categories on as it is created, so one that is off adds no step to it.
  const created = (trans: Transition): undefined => {
    watchSyncs();

    const transition = trace.enabled('TRANSITION');
    const fetches = resolves();

    if (transition) traceTransition(trans);

    if (fetches) traceResolves(trans);

    if (transition || fetches)
      trans.onError(
        atEnd(() => {
          if (fetches) traceResolved(trans);

          if (transition)
            put(
              'TRANSITION',
              `${label(trans)}: <- Rejected ${quoted(trans)}, reason: ${String(trans.error())}`,
            );
        }),
        noop,
      );

    if (transition || fetches || trace.enabled('VIEWCONFIG'))
      trans.onSuccess(
        atEnd(() => {
          traceResolved(trans);

          if (transition)
            put(
              'TRANSITION',
              `${label(trans)}: <- Success  ${quoted(trans)}, final state: ${trans.$to().name}`,
            );
        }),
        (): HookResult => {
          if (trace.enabled('VIEWCONFIG') && router.viewService) {
            for (const config of trans.views('exiting'))
              log(`VIEWCONFIG: <- Removing ${viewConfigString(config)}`);

            for (const config of trans.views('entering'))
              log(`VIEWCONFIG: -> Registering ${viewConfigString(config)}`);
          }

          return undefined;
        },
        { priority: FIRST },
      );

    return undefined;
  };

  // First too: an onCreate hook that aborts the transition keeps the later ones from running.
  const deregister = transitionService.onCreate({}, created, {
    priority: FIRST,
  });

  const plugin: TracePlugin = {
    name: TRACE_PLUGIN,
    trace,
    dispose() {
      // plugin() lists an instance once per install, so a router's dispose can call this again.
      if (disposed.has(plugin)) return;

      disposed.add(plugin);
      deregister();
      offSync?.();
    },
  };

  return plugin;
}
