/**
 * Core's `ViewService` and transition view hooks for the modular runtime
 * (#2636): view targeting, matching, activation and `sync()`. Installing
 * `viewsPlugin` is the only way this module enters a bundle.
 *
 * @internal
 * @module
 */

import { addListener, removeFrom } from './globals.ts';
import type { HookResult } from './hook-registry.ts';
import { isString } from './params.ts';
import type { PathNode } from './path.ts';
import { when } from './promise.ts';
import type { UIRouter, UIRouterPlugin } from './router.ts';
import type { Transition } from './transition.ts';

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
  /** Activates a `ViewConfig` (delegates to `activateViewConfig`). */
  _activateViewConfig(viewConfig: ViewConfig): void;
  /** Deactivates a `ViewConfig` (delegates to `deactivateViewConfig`). */
  _deactivateViewConfig(viewConfig: ViewConfig): void;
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
      _activateViewConfig: (viewConfig) => this.activateViewConfig(viewConfig),
      _deactivateViewConfig: (viewConfig) =>
        this.deactivateViewConfig(viewConfig),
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
      const vcSegments = (vc.$uiViewName ?? '').split('.');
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
    const type = decl.$type;
    const factory = type !== undefined ? this.#factories.get(type) : undefined;

    if (!factory)
      throw new Error(
        `ViewService: No view config factory registered for type ${String(type)}`,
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
    // oxlint-disable-next-line unicorn/no-array-for-each -- core's live-array dispatch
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

  /**
   * @internal Populates `node.transition` and entering `node.views` during
   * `Transition` construction, right after `onCreate` hooks, as core's
   * `Transition.applyViewConfigs` does.
   */
  _apply(transition: Transition): void {
    if (this.#router._disposed) return;

    const to = transition.treeChanges('to');

    for (const node of to) node.transition = transition;

    const entering = new Set(
      transition.treeChanges('entering').map((node) => node.state),
    );

    for (let index = 0; index < to.length; index++) {
      const node = to[index];

      if (!entering.has(node.state)) continue;

      const decls = Object.values(node.state.views ?? {});
      const subPath = to.slice(0, index + 1);
      node.views = decls.flatMap((decl) =>
        this.createViewConfig(subPath, decl),
      );
    }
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

/**
 * Installs `router.viewService` and wires view creation, loading (`onFinish`)
 * and activation/deactivation (`onSuccess`) into `router.transitionService`.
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
  const viewService = new ViewService(router);
  viewService._pluginapi._rootViewContext(router.stateRegistry.root());
  router.viewService = viewService;

  const loadViews = (trans: Transition): HookResult => {
    const entering = trans.views('entering');

    if (entering.length === 0) return undefined;

    return Promise.all(entering.map((view) => when(view.load()))).then(
      () => undefined,
    );
  };

  const activateViews = (trans: Transition): void => {
    const entering = trans.views('entering');
    const exiting = trans.views('exiting');

    if (entering.length === 0 && exiting.length === 0) return;

    for (const config of exiting) viewService.deactivateViewConfig(config);

    for (const config of entering) viewService.activateViewConfig(config);

    viewService.sync();
  };

  const unLoad = router.transitionService.onFinish({}, loadViews);
  const unActivate = router.transitionService.onSuccess({}, activateViews);

  // Release references to evicted transitions so retained ViewConfig paths don't leak them.
  const unEvict = router.globals.transitionHistory.onEvict((evicted) => {
    for (const node of evicted.treeChanges('to')) node.transition = null;
  });

  return {
    name: 'runtime.views',
    viewService,
    _disposeRank: 1,
    dispose() {
      unLoad();
      unActivate();
      unEvict();
      viewService.dispose();
    },
  };
}
