import type { RouterParams } from '@repo/router-types';

/**
 * An active view config, by its id.
 *
 * Experimental: names and shape may change.
 */
export interface ActiveViewConfig {
  /** The config's id. */
  readonly $id: number;
}

/**
 * The router {@link resetRouter} takes: the members a reset reads and writes,
 * on a `@uirouter/core` router or a `ui-router-runtime` one, whose views are a
 * plugin's.
 *
 * Experimental: names and shape may change.
 */
export interface ResettableRouter {
  /** The current state and params, and the transitions that led there. */
  readonly globals: {
    /** The last transition to start. */
    readonly transitionHistory: {
      /** Empties the queue. */
      clear(): void;
    };
    /** The last transition to succeed. */
    readonly successfulTransitions: {
      /** Empties the queue. */
      clear(): void;
    };
    /** The current param values, which a reset deletes in place. */
    readonly params: RouterParams;
    /** The current state's declaration. */
    current: object;
    /** The current state. */
    $current: {
      /** The state's declaration. */
      readonly self: object;
    };
  };
  /** The state registry, for its root. */
  readonly stateRegistry: {
    /** The implicit root state. */
    root(): {
      /** The state's declaration. */
      readonly self: object;
    };
  };
  /** The view service, for its active views. */
  readonly viewService?: {
    /** Each router's plugin api. */
    readonly _pluginapi: {
      /** The active view configs. */
      _activeViewConfigs(): readonly ActiveViewConfig[];
    };
    /** Deactivates a view config. */
    deactivateViewConfig(config: ActiveViewConfig): void;
    /** Matches views to their configs. */
    sync(): void;
  };
}

/**
 * Restores the globals the UIRouter constructor leaves and deactivates every
 * view, so the next transition starts from the root as a fresh load does: no
 * state is retained, and no resolve or view carries over from where the
 * router stood.
 *
 * A page loop calls it before each path's `settle`. Without it, a path that
 * changes only a `dynamic` param of the state the router stands on keeps that
 * state's resolves.
 *
 * @param router - a router with no transition in flight
 *
 * @example
 * ```ts
 * import type { UIRouter } from '@uirouter/core';
 * import { resetRouter, settle } from 'ui-router-server/ssr';
 *
 * declare const router: UIRouter;
 * declare const pages: Map<string, string>;
 * declare function render(router: UIRouter): string;
 *
 * for (const path of ['/sheet/7A', '/sheet/7B']) {
 *   resetRouter(router);
 *   await settle(router, path);
 *   pages.set(path, render(router));
 * }
 * ```
 */
export const resetRouter = ({
  globals,
  stateRegistry,
  viewService,
}: ResettableRouter): void => {
  globals.transitionHistory.clear();
  globals.successfulTransitions.clear();
  globals.$current = stateRegistry.root();
  globals.current = globals.$current.self;

  for (const key of Object.keys(globals.params)) delete globals.params[key];

  if (!viewService) return;

  // `_pluginapi` is core's `@internal` API; a copy, as deactivating splices the live list.
  for (const config of [...viewService._pluginapi._activeViewConfigs()])
    viewService.deactivateViewConfig(config);
  viewService.sync();
};
