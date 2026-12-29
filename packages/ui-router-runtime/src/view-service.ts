/**
 * Core's `ViewService`, transition view hooks and `StateRegistry.decorator()`
 * for the modular runtime (#2636): view targeting, matching, activation and
 * `sync()`. Installing `viewsPlugin` is the only way this module enters a
 * bundle, so the headless router carries none of it.
 *
 * @internal
 * @module
 */
/* oxlint-disable anti-slop/no-unknown-returns -- StateRegistry.decorator() builders return arbitrary per-property values */

import { addListener, removeFrom } from './globals.ts';
import type {
  HookResult,
  PathTypeName,
  TransitionStateHookFn,
} from './hook-registry.ts';
import { isString } from './params.ts';
import type { PathNode } from './path.ts';
import { when } from './promise.ts';
import type { UIRouter, UIRouterPlugin } from './router.ts';
import type { StateObject } from './state-tree.ts';
import type { Transition } from './transition.ts';
import type { UrlDecorator } from './url-matcher-factory.ts';

/** A state-property builder registered with `StateRegistry.decorator`: core's `BuilderFunction`. */
export type BuilderFunction = (
  state: StateObject,
  parent: (state: StateObject) => unknown,
) => unknown;

declare module './state-tree.js' {
  interface StateDeclaration {
    /** Named view declarations, built by a `'views'` decorator. */
    views?: Record<string, _ViewDeclaration> | null;
  }

  interface StateObject {
    /** Built view declarations by view name, set by a `'views'` decorator. */
    views?: Record<string, _ViewDeclaration>;
  }

  interface StateRegistry {
    /**
     * Core's `decorator()`, installed by {@link viewsPlugin}: registers a
     * builder for a `StateObject` property (such as `'views'`), chained after
     * that property's earlier builders, and returns its deregister function.
     * The deregister removes this builder only, where core's removes the last
     * one registered when this one is the first.
     */
    decorator(name: string, func: BuilderFunction): () => void;
    /**
     * The builders for `name`: the function when there is one (a built-in
     * property's own builder included), an array when more, else `undefined`.
     */
    decorator(name: string): BuilderFunction | BuilderFunction[] | undefined;
  }
}

declare module './path.js' {
  interface PathNode {
    /** View configs created for this entering node; set by `viewsPlugin`. */
    views?: ViewConfig[];
    /**
     * @internal The transition that created this node, set by `viewsPlugin`;
     * `null` once that transition leaves `globals.successfulTransitions`.
     */
    _transition?: Transition | null;
  }
}

declare module './router.js' {
  interface UIRouter {
    /** Set by `viewsPlugin`: matches active view configs to registered `ui-view`s. */
    viewService?: ViewService;
    /** @internal Set by `viewsPlugin`: runs the `'url'` decorators over url compilation's built-in builder. */
    _decorateUrl?: UrlDecorator;
  }
}

declare module './transition.js' {
  interface Transition {
    /** Core's `views()`, installed by {@link viewsPlugin}: the view configs along `pathname`, optionally only `state`'s. */
    views(pathname?: PathTypeName, state?: StateObject): ViewConfig[];
  }
}

/**
 * A state or context node in a view context hierarchy: core's `ViewContext`.
 * `StateObject` satisfies this interface structurally.
 */
export interface ViewContext {
  /** The context's state name (`''` for the root context). */
  name: string;
  /** The parent context, or `null`/`undefined` for the root. */
  parent?: ViewContext | null;
}

/**
 * Normalized metadata common to every framework's view declaration: core's `_ViewDeclaration`.
 */
export interface _ViewDeclaration {
  /** The raw key from `StateDeclaration.views`, e.g. `'$default'` or `'header@app'`. */
  $name?: string;
  /** The normalized target `ui-view` name or dotted path, e.g. `'$default'` or `'foo.bar'`. */
  $uiViewName?: string;
  /** The normalized anchor context name for `$uiViewName`, e.g. `''` or `'app'`. */
  $uiViewContextAnchor?: string;
  /** Renderer/framework identifier matched against `ActiveUIView.$type`, e.g. `'lit'`. */
  $type?: string;
  /** The state context that declared this view. */
  $context?: ViewContext;
}

/**
 * A view declaration bound to a transition's path: core's `ViewConfig`.
 */
export interface ViewConfig {
  /** Unique identifier for this view config instance. */
  $id: number;
  /** The normalized view declaration from `state.views`. */
  viewDecl: _ViewDeclaration;
  /** The path nodes from the root to the state that owns this view. */
  path: PathNode[];
  /** Whether the view config has finished loading. */
  loaded: boolean;
  /** Loads any async prerequisites for this view before activation. */
  load(): Promise<ViewConfig>;
}

/**
 * A registered `ui-view` viewport: core's `ActiveUIView`.
 */
export interface ActiveUIView {
  /** Renderer/framework identifier matched against `ViewConfig.viewDecl.$type`, e.g. `'lit'`. */
  $type: string;
  /** Unique numeric identifier for this viewport instance. */
  id: number;
  /** The viewport's short name, e.g. `'$default'` or `'header'`. */
  name: string;
  /** The viewport's fully qualified name from the root viewport, e.g. `'$default.header'`. */
  fqn: string;
  /** The `ViewConfig` currently loaded into this viewport, if any. */
  config: ViewConfig | undefined;
  /** The state context in which this viewport was created. */
  creationContext: ViewContext;
  /** Called by `ViewService.sync()` with the matched config, or `undefined` to clear it. */
  configUpdated: (config: ViewConfig | undefined) => void;
}

/**
 * Creates one or more `ViewConfig`s from a path and normalized declaration: core's `ViewConfigFactory`.
 */
export type ViewConfigFactory = (
  path: PathNode[],
  decl: _ViewDeclaration,
) => ViewConfig | ViewConfig[];

/**
 * One entry reported to `_onSync` listeners: either a registered `ui-view` with its
 * matched `ViewConfig` (or `undefined`), or an active `ViewConfig` no `ui-view` matched.
 */
export type ViewTuple =
  | {
      /** The registered viewport. */
      uiView: ActiveUIView;
      /** The matched view config, or `undefined` when nothing matched. */
      viewConfig: ViewConfig | undefined;
    }
  | {
      /** Absent when no registered viewport matched `viewConfig`. */
      uiView: undefined;
      /** The unmatched active view config. */
      viewConfig: ViewConfig;
    };

/** Listener invoked by `ViewService.sync()` with every paired and unmatched tuple. */
export type ViewSyncListener = (viewTuples: ViewTuple[]) => void;

/** Plugin-facing API exposed at `viewService._pluginapi`: core's `ViewServicePluginAPI`. */
export interface ViewServicePluginAPI {
  /** Gets or sets the root view context. */
  _rootViewContext(context?: ViewContext): ViewContext | undefined;
  /** Registers a factory that builds `ViewConfig`s for declarations of `viewType`. */
  _viewConfigFactory(viewType: string, factory: ViewConfigFactory): void;
  /** Finds a registered `ui-view` by `${router.$id}.${uiView.id}`. */
  _registeredUIView(id: string): ActiveUIView | undefined;
  /** Returns the live array of registered `ui-view`s. */
  _registeredUIViews(): ActiveUIView[];
  /** Returns the live array of active `ViewConfig`s. */
  _activeViewConfigs(): ViewConfig[];
  /** Subscribes to `sync()` results; returns a deregister function. */
  _onSync(listener: ViewSyncListener): () => void;
}

/** Normalized target returned by {@link ViewService.normalizeUIViewTarget}. */
export interface NormalizedUIViewTarget {
  /** The target `ui-view` name or dotted path, e.g. `'$default'` or `'foo.bar'`. */
  uiViewName: string;
  /** The anchor state name, e.g. `''` (root) or `'parent'`. */
  uiViewContextAnchor: string;
}

const contextDepth = (context: ViewContext | null | undefined): number => {
  let depth = 1;

  for (let current = context; current?.parent; current = current.parent)
    depth++;

  return depth;
};

const uiViewDepth = (uiView: ActiveUIView): number =>
  uiView.fqn.split('.').length * 10000 + contextDepth(uiView.creationContext);

const viewConfigDepth = (config: ViewConfig): number =>
  contextDepth(config.viewDecl.$context);

/**
 * Pairs registered `ui-view`s with active `ViewConfig`s: core's `ViewService`.
 * Installed onto `router.viewService` by {@link viewsPlugin}.
 */
export class ViewService {
  readonly #router: UIRouter;
  readonly #uiViews: ActiveUIView[] = [];
  readonly #viewConfigs: ViewConfig[] = [];
  readonly #listeners: ViewSyncListener[] = [];
  readonly #factories = new Map<string, ViewConfigFactory>();
  #rootContext: ViewContext | undefined;

  /** Plugin-facing API for framework renderers and observers. */
  readonly _pluginapi: ViewServicePluginAPI;

  constructor(router: UIRouter) {
    this.#router = router;
    this._pluginapi = {
      _rootViewContext: (context) => {
        if (context) this.#rootContext = context;

        return this.#rootContext;
      },
      _viewConfigFactory: (viewType, factory) => {
        this.#factories.set(viewType, factory);
      },
      _registeredUIView: (id) =>
        this.#uiViews.find((view) => `${this.#router.$id}.${view.id}` === id),
      _registeredUIViews: () => this.#uiViews,
      _activeViewConfigs: () => this.#viewConfigs,
      _onSync: (listener) => addListener(this.#listeners, listener),
    };
  }

  /**
   * Normalizes a raw view name from `state.views` into its target `uiViewName`
   * and `uiViewContextAnchor`, handling `@` anchors, `^` relative paths, `.`
   * self-anchors and `!` root-absolute targets.
   */
  static normalizeUIViewTarget(
    context: ViewContext,
    rawViewName = '',
  ): NormalizedUIViewTarget {
    const viewAtContext = rawViewName.split('@');
    let uiViewName = viewAtContext[0] || '$default';

    let uiViewContextAnchor = isString(viewAtContext[1])
      ? viewAtContext[1]
      : '^';

    // Relative view-name sugar: "^.^.foo.bar" -> anchor "^.^", name "foo.bar".
    const relativeViewNameSugar = /^(\^(?:\.\^)*)\.(.*$)/.exec(uiViewName);

    if (relativeViewNameSugar) {
      uiViewContextAnchor = relativeViewNameSugar[1];
      uiViewName = relativeViewNameSugar[2];
    }

    if (uiViewName.startsWith('!')) {
      uiViewName = uiViewName.slice(1);
      uiViewContextAnchor = '';
    }

    if (/^(\^(?:\.\^)*)$/.test(uiViewContextAnchor)) {
      let anchor: ViewContext | null | undefined = context;

      for (const _ of uiViewContextAnchor.split('.')) anchor = anchor!.parent;

      uiViewContextAnchor = anchor!.name;
    } else if (uiViewContextAnchor === '.') {
      uiViewContextAnchor = context.name;
    }

    return { uiViewName, uiViewContextAnchor };
  }

  /**
   * Returns a predicate testing whether a `ViewConfig` targets `uiView` given
   * the map of currently registered views keyed by FQN.
   */
  static matches(
    uiViewsByFqn: Record<string, ActiveUIView | undefined>,
    uiView: ActiveUIView,
  ): (viewConfig: ViewConfig) => boolean {
    return (viewConfig) => {
      if (uiView.$type !== viewConfig.viewDecl.$type) return false;

      const vc = viewConfig.viewDecl;
      // As core's: a declaration no 'views' builder normalized throws here.
      const vcSegments = vc.$uiViewName!.split('.');
      const uivSegments = uiView.fqn.split('.');

      if (vcSegments.length > uivSegments.length) return false;

      const offset = uivSegments.length - vcSegments.length;

      for (let index = 0; index < vcSegments.length; index++)
        if (vcSegments[index] !== uivSegments[offset + index]) return false;

      const fqnToFirstSegment = uivSegments.slice(0, offset + 1).join('.');
      const uiViewContext = uiViewsByFqn[fqnToFirstSegment]?.creationContext;

      return vc.$uiViewContextAnchor === uiViewContext?.name;
    };
  }

  /** Creates `ViewConfig`(s) for `decl` using the factory registered for `decl.$type`. */
  createViewConfig(path: PathNode[], decl: _ViewDeclaration): ViewConfig[] {
    const factory = this.#factories.get(decl.$type!);

    if (!factory)
      throw new Error(
        `ViewService: No view config factory registered for type ${String(decl.$type)}`,
      );

    const configs = factory(path, decl);

    return Array.isArray(configs) ? configs : [configs];
  }

  /** Adds a `ViewConfig` to the active set; call {@link sync} to apply it. */
  activateViewConfig(viewConfig: ViewConfig): void {
    this.#viewConfigs.push(viewConfig);
  }

  /** Removes a `ViewConfig` from the active set; call {@link sync} to unpair it. */
  deactivateViewConfig(viewConfig: ViewConfig): void {
    removeFrom(this.#viewConfigs, viewConfig);
  }

  /**
   * Matches active `ViewConfig`s to registered `ui-view`s (outermost view first,
   * deepest matching config winning), calls each view's `configUpdated`, and
   * notifies `_onSync` listeners.
   */
  sync(): void {
    // SAFETY: an empty null-prototype object; only the loop below adds ActiveUIView entries.
    const uiViewsByFqn = Object.create(null) as Record<
      string,
      ActiveUIView | undefined
    >;

    for (const view of this.#uiViews) uiViewsByFqn[view.fqn] = view;

    const uiViewTuples: {
      uiView: ActiveUIView;
      viewConfig: ViewConfig | undefined;
    }[] = this.#uiViews
      .sort((left, right) => uiViewDepth(left) - uiViewDepth(right))
      .map((uiView) => {
        const matching = this.#viewConfigs.filter(
          ViewService.matches(uiViewsByFqn, uiView),
        );

        if (matching.length > 1)
          matching.sort(
            (left, right) => viewConfigDepth(right) - viewConfigDepth(left),
          );

        return { uiView, viewConfig: matching[0] };
      });

    const matched = new Set(uiViewTuples.map((tuple) => tuple.viewConfig));

    const unmatchedTuples: ViewTuple[] = this.#viewConfigs
      .filter((config) => !matched.has(config))
      .map((viewConfig) => ({ uiView: undefined, viewConfig }));

    for (const tuple of uiViewTuples) {
      // A parent view's update may deregister child views mid-sync; skip removed ones.
      if (this.#uiViews.includes(tuple.uiView))
        tuple.uiView.configUpdated(tuple.viewConfig);
    }

    const allTuples: ViewTuple[] = [...uiViewTuples, ...unmatchedTuples];

    // Live forEach, as core's: a listener removed mid-dispatch is skipped.
    this.#listeners.forEach((listener) => listener(allTuples));
  }

  /** Registers a `ui-view`, immediately syncs, and returns its deregister function. */
  registerUIView(uiView: ActiveUIView): () => void {
    this.#uiViews.push(uiView);
    this.sync();

    return () => {
      removeFrom(this.#uiViews, uiView);
    };
  }

  /** Fully qualified names of all currently registered `ui-view`s. */
  available(): string[] {
    return this.#uiViews.map((view) => view.fqn);
  }

  /**
   * Fully qualified names of registered `ui-view`s currently holding a config.
   * (Core 6.1.x checked the legacy `$config` property; the runtime checks `config`
   * and returns `fqn`s to match `available()`.)
   */
  active(): string[] {
    return this.#uiViews
      .filter((view) => Boolean(view.config))
      .map((view) => view.fqn);
  }

  /** Clears registered views, active view configs, factories and sync listeners. */
  dispose(): void {
    this.#uiViews.length = 0;
    this.#viewConfigs.length = 0;
    this.#listeners.length = 0;
    this.#factories.clear();
    this.#rootContext = undefined;
  }
}

/** What {@link viewsPlugin} returns. */
export interface ViewsPlugin extends UIRouterPlugin {
  /** The router's view service. */
  viewService: ViewService;
}

const propsOf = (state: StateObject) =>
  // SAFETY: StateObject is decorated by property name, as core's StateBuilder does.
  // oxlint-disable-next-line anti-slop/no-chained-type-assertions, anti-slop/no-unsafe-dictionary-type -- builders write any property of a state
  state as unknown as Record<string, unknown>;

// Core's built-in builders, in its build order; 'views' has none.
const BUILT_INS = [
  'name',
  'self',
  'parent',
  'data',
  'url',
  'navigable',
  'params',
  'views',
  'path',
  'includes',
  'resolvables',
];

// Set by a builder or a plugin only: what a declaration calls by these names is not theirs.
const BUILT = ['views', 'resolvables'];

const STATE_HOOKS = [
  ['onExit', 'exiting'],
  ['onRetain', 'retained'],
  ['onEnter', 'entering'],
] as const;

const rank = (key: string) => {
  const index = BUILT_INS.indexOf(key);

  return index < 0 ? BUILT_INS.length : index;
};

const URL_RANK = rank('url');

const noop = (): undefined => undefined;

const VIEWS_PLUGIN = 'runtime.views';

/** Core's `Transition.views()`. */
function transitionViews(
  this: Transition,
  pathname: PathTypeName = 'entering',
  state?: StateObject,
): ViewConfig[] {
  return this.treeChanges(pathname).flatMap((node) =>
    !state || node.state === state ? (node.views ?? []) : [],
  );
}

/**
 * Installs `router.viewService`, `stateRegistry.decorator()` and
 * `Transition.views()`, and wires view creation (`create()`), loading
 * (`onFinish`) and activation (`onSuccess`) into `router.transitionService`.
 *
 * @example
 * ```ts nocheck
 * router.plugin(viewsPlugin);
 * router.viewService._pluginapi._viewConfigFactory('lit', factory);
 * router.stateRegistry.decorator('views', viewsBuilder);
 * ```
 */
// A `function` declaration, not an arrow: `plugin()` calls it with `new`.
export function viewsPlugin(router: UIRouter): ViewsPlugin {
  // A second install keeps the first: its view service holds the registered factories.
  // SAFETY: only viewsPlugin installs under this name.
  const installed = router.getPlugin(VIEWS_PLUGIN) as ViewsPlugin | undefined;

  if (installed) return installed;

  const { globals, stateRegistry, transitionService } = router;
  const viewService = new ViewService(router);
  viewService._pluginapi._rootViewContext(stateRegistry.root());
  router.viewService = viewService;

  const decorators = new Map<string, BuilderFunction[]>();

  const buildersOf = (name: string) => {
    let list = decorators.get(name);

    if (!list) {
      // A built-in property's own builder: the value the registry built, or builds now.
      const builtIn: BuilderFunction = (state, parent) =>
        parent(state) ?? propsOf(state)[name];

      list = BUILT_INS.includes(name) && name !== 'views' ? [builtIn] : [];
      decorators.set(name, list);
    }

    return list;
  };

  // SAFETY: the arrow implements both of decorator()'s overloads.
  stateRegistry.decorator = ((name: string, func?: BuilderFunction) => {
    const list = buildersOf(name);

    if (!func) return list[1] ? [...list] : list[0];

    // As core, a builder that isn't a function registers nothing.
    // oxlint-disable-next-line anti-slop/no-runtime-typeof -- untyped callers pass any value, as core guards
    if (typeof func !== 'function') return undefined;

    return addListener(list, func);
  }) as typeof stateRegistry.decorator;

  const build = (
    key: string,
    state: StateObject,
    builtIn: (state: StateObject) => unknown = noop,
  ) =>
    decorators
      .get(key)!
      .reduce<(state: StateObject) => unknown>(
        (parent, step) => (current) => step(current, parent),
        builtIn,
      )(state);

  // Url compilation runs the 'url' builders itself, ahead of the params it builds from their url.
  router._decorateUrl = (state, builtIn) =>
    decorators.has('url') ? build('url', state, builtIn) : builtIn(state);

  // The properties core builds ahead of the url (`early`) run before the state compiles, the rest after.
  const decorate = (state: StateObject, early: boolean) => {
    const props = propsOf(state);
    const { self } = state;

    // Core's StateObject inherits its declaration, so builders read any declared property.
    if (early)
      for (const [key, value] of Object.entries(self))
        if (!(key in state) && !BUILT.includes(key)) props[key] = value;

    for (const key of [...decorators.keys()].sort(
      (a, b) => rank(a) - rank(b),
    )) {
      const builders = decorators.get(key)!;

      if (
        !builders.length ||
        rank(key) < URL_RANK !== early ||
        (key === 'url' && router.urlMatcherFactory)
      )
        continue;

      // Core's 'views' builders read the declaration's views off the state.
      if (key === 'views') props.views = self.views;

      props[key] = build(key, state);
    }
  };

  // Builders run as each state compiles, so a throw leaves it unregistered, as core's; a later url plugin's compile is wrapped too.
  let compile = router._compileState;

  Object.defineProperty(router, '_compileState', {
    configurable: true,
    get: () => (state: StateObject) => {
      if (decorators.size) decorate(state, true);

      compile(state);

      if (decorators.size) decorate(state, false);
    },
    set: (next: (state: StateObject) => void) => {
      compile = next;
    },
  });

  // Core's applyViewConfigs, after every onCreate hook: a factory's throw escapes create(), as core's.
  const applyViews = (trans: Transition): void => {
    const { to, retained, retainedWithToParams, entering } =
      trans.treeChanges();

    for (const node of to) node._transition = trans;

    retainedWithToParams.forEach((node, index) => {
      node.views = retained[index].views;
    });

    for (const node of entering) {
      // By state, as core: a plugin's reactivated nodes sit between the retained and the entering ones.
      const end = to.findIndex(({ state }) => state === node.state) + 1;
      const subPath = to.slice(0, end);

      node.views = Object.values(node.state.views ?? {}).flatMap((decl) =>
        viewService.createViewConfig(subPath, decl),
      );
    }
  };

  const { create } = transitionService;

  transitionService.create = (fromPath, targetState) => {
    const trans = create.call(transitionService, fromPath, targetState);
    const proto = Reflect.getPrototypeOf(trans)!;

    // The class of the router's own transitions, whichever build of the runtime it came from.
    if (!Object.hasOwn(proto, 'views'))
      Object.defineProperty(proto, 'views', {
        value: transitionViews,
        writable: true,
        configurable: true,
      });

    applyViews(trans);

    return trans;
  };

  const loadViews = (trans: Transition): HookResult => {
    const views = trans.views('entering');

    if (views.length === 0) return undefined;

    return Promise.all(views.map((view) => when(view.load()))).then(noop);
  };

  const activateViews = (trans: Transition): HookResult => {
    const entering = trans.views('entering');
    const exiting = trans.views('exiting');

    if (entering.length === 0 && exiting.length === 0) return undefined;

    for (const config of exiting) viewService.deactivateViewConfig(config);

    for (const config of entering) viewService.activateViewConfig(config);

    viewService.sync();

    return undefined;
  };

  // Core reads a state's onEnter, onExit and onRetain off its StateObject, so a decorated one wins: swap the built-ins in place.
  const deregisterFns = transitionService._deregisterHookFns;

  for (const [name, path] of STATE_HOOKS) {
    const hooks = transitionService.getHooks(name);
    const before = [...hooks];
    deregisterFns[name]();
    const index = before.findIndex((hook) => !hooks.includes(hook));

    // The app removed the built-in already.
    if (index < 0) continue;

    // A builder's undefined shadows the declaration's hook, as on core's StateObject.
    const hookOf = (state: StateObject) =>
      // SAFETY: a decorated state hook is a hook function, as the declaration's is.
      (name in state ? propsOf(state)[name] : state.self[name]) as
        | TransitionStateHookFn
        | undefined;

    Object.assign(deregisterFns, {
      [name]: transitionService[name](
        { [path]: (state: StateObject) => Boolean(hookOf(state)) },
        (trans, state) =>
          hookOf(state.$$state!())!.call(undefined, trans, state),
      ),
    });
    hooks.splice(index, 0, hooks.pop()!);
  }

  // Core registers these at construction: first among their priority, ahead of any hook the app registered earlier.
  const first = (name: 'onFinish' | 'onSuccess', deregister: () => void) => {
    const hooks = transitionService.getHooks(name);
    hooks.unshift(hooks.pop()!);

    return deregister;
  };

  const deregisters = [
    first('onFinish', transitionService.onFinish({}, loadViews)),
    first('onSuccess', transitionService.onSuccess({}, activateViews)),
    // Core's treeChangesCleanup: release a transition once a later one succeeds.
    globals.successfulTransitions.onEvict((evicted) => {
      for (const node of evicted.treeChanges('to')) node._transition = null;
    }),
  ];

  return {
    name: VIEWS_PLUGIN,
    viewService,
    _disposeRank: 1,
    dispose() {
      for (const deregister of deregisters) deregister();

      Object.defineProperty(router, '_compileState', {
        value: compile,
        writable: true,
        configurable: true,
        enumerable: true,
      });
      Reflect.deleteProperty(stateRegistry, 'decorator');
      router._decorateUrl = undefined;
      Reflect.deleteProperty(transitionService, 'create');
      viewService.dispose();
    },
  };
}
