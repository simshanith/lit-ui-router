/**
 * The verdict API: per-mount routing config in, a routing verdict out.
 * Runtime-agnostic — a pathname (or URL-shaped input) in, a plain verdict
 * object out; no fetch/Response, no workers types. The server (worker, node,
 * anything) stays a thin consumer: verdict → HTTP is the caller's one job.
 *
 * Strategy tiers, priced separately: 'matcher' mounts are dependency-free
 * (pattern matching + data redirects); 'simulate' mounts replay the path
 * through a headless @uirouter/core router (the optional peer dependency),
 * which the caller's `simulate` loader imports at construction. Nothing this
 * entry reaches imports @uirouter/core, not even lazily, so a bundler that
 * emits one file never needs the peer, and resolve() is async so the loader's
 * boundary can hold.
 */

import type { RedirectRule, RouteDeclaration } from './redirects.ts';
import { createRouter } from './server-router.ts';
import type {
  DeclaredTargets,
  ExclusiveMarkers,
  MountConfig,
  ServerRouter,
  SimulateLoader,
} from './server-router.ts';

export type {
  RedirectRule,
  RedirectStatusCode,
  RedirectTarget,
  RouteDeclaration,
  RouteIndex,
  RouteTableConfig,
  ServerStateFields,
  UrlPatternCompiler,
  UrlPatternMatcherCompiler,
} from './redirects.ts';

export { locals } from './locals.ts';

export type { Locals, ResolveOptions } from './locals.ts';

export { routeTrie } from './route-trie.ts';

export { diagnoseMounts, mergeSearch } from './server-router.ts';

export type {
  DeclaredTargets,
  DeniedState,
  ExclusiveMarkers,
  MalformedUrlVerdict,
  MountConfig,
  MountDiagnostic,
  MountDiagnosticKind,
  OtherwiseState,
  RedirectState,
  ResponseState,
  ServerRouter,
  ServerRouterDeclarations,
  SimulateLoader,
  SimulateStrategy,
  Verdict,
} from './server-router.ts';

export type {
  SimulateCreateHookFn,
  SimulateHookCriteria,
  SimulateHookCriterion,
  SimulateHookFn,
  SimulateHookOptions,
  SimulateHookResult,
  SimulateHookSignatures,
  SimulateRouter,
  SimulateState,
  SimulateStateDeclaration,
  SimulateStateHookFn,
  SimulateStateService,
  SimulateTargetState,
  SimulateTransition,
  SimulateTransitionOptions,
  SimulateTransitionService,
} from './mount-hooks.ts';

export { routesFromStates } from './state-routes.ts';

export type { StateRoutes } from './state-routes.ts';

export type { TrailingSlash, TrailingSlashPolicy } from './trailing-slash.ts';

/**
 * Compiles a mount table into a resolver. Every mount's routes and redirect
 * table compile (and validate) at construction, whatever its strategy; a
 * config with 'simulate' mounts also starts its `simulate` loader here.
 * The longest matching mount base owns a pathname outright — a verdict
 * never falls through to a shorter mount.
 *
 * A bare mount base ('/app', '/app/') resolves the empty subpath, which
 * 404s unless the mount supplies a root pattern — a rule like
 * `{ pattern: /^\/?$/, to: ... }` or a `url: ''` route. Construction passes
 * each {@link diagnoseMounts} finding's message to `console.warn` in the
 * development build, which the `development` and `node` export conditions
 * resolve; under `node`, only while `NODE_ENV` is not `production`. The
 * default build never warns.
 *
 * With `base`, the mount keys spell the base and the router takes it off:
 * `createServerRouter({ base: '/app/', mounts: { '/app/': ... } })` resolves
 * as `{ '/': ... }` does, and `resolve` takes paths under the base.
 *
 * The router's `Decls` is the union of every mount's route declarations:
 * typed when each `routes` array is `as const`, {@link RouteDeclaration}
 * otherwise. Typed routes also check each mount's literal redirect,
 * `otherwise` and `denied` targets (see {@link DeclaredTargets}); a target widened to
 * `string`, or any target of untyped routes, is left to the construction
 * checks.
 *
 * A 'simulate' mount needs the `simulate` loader:
 *
 * @example
 * ```ts
 * import { createServerRouter } from 'ui-router-server';
 *
 * const router = createServerRouter({
 *   mounts: {
 *     '/': { routes: [{ name: 'home', url: '' }], strategy: 'simulate' },
 *   },
 *   simulate: () => import('ui-router-server/strategies/simulate'),
 * });
 * ```
 *
 * @throws an `Error` when `base` is relative or a full URL, a mount key lies
 * outside it, or a mount is 'simulate' without a `simulate` loader; a
 * `TypeError` when `simulate` is not a function
 */
export function createServerRouter<
  M extends Record<string, readonly RouteDeclaration[]> = Record<
    string,
    readonly RouteDeclaration[]
  >,
  To extends Record<string, unknown> = Record<never, never>,
  Otherwise extends Record<string, unknown> = Record<never, never>,
  Denied extends Record<string, unknown> = Record<never, never>,
>(
  config: {
    /**
     * The url path the site is served at, such as Vite's `base`. Every mount
     * key lies under it (`/app/` and `/app/admin` under `/app/`), and the
     * router compiles them with it taken off, so `resolve` takes paths under
     * the base and the router reports it as `router.base`.
     */
    base?: string;
    mounts: {
      [B in keyof M]: MountConfig<M[B]> &
        DeclaredTargets<
          M[B][number],
          To[B & keyof To],
          Otherwise[B & keyof Otherwise],
          Denied[B & keyof Denied]
        >;
    } & {
      [B in keyof To]: {
        /** Infers the mount's literal rule targets. */
        redirects?: readonly (RedirectRule & {
          /** Infers the rule's literal target. */
          to: To[B];
        })[];
      };
    } & {
      [B in keyof Otherwise]: {
        /** Infers the mount's literal otherwise state. */
        otherwise?: {
          /** Infers the mount's literal otherwise state. */
          state: Otherwise[B] & string;
        };
      };
    } & {
      [B in keyof Denied]: {
        /** Infers the mount's literal denied state. */
        denied?: {
          /** Infers the mount's literal denied state. */
          state: Denied[B] & string;
        };
      };
    };
    /**
     * Imports the 'simulate' strategy for 'simulate' mounts:
     * `() => import('ui-router-server/strategies/simulate')`, called once at
     * construction when a mount is 'simulate'. A 'simulate' mount without it
     * throws at construction. For routers other than `@uirouter/core`'s, see
     * `ui-router-server/strategies/simulate-router`.
     */
    simulate?: SimulateLoader;
  } & ExclusiveMarkers<M[keyof M][number]>,
): ServerRouter<M[keyof M][number]> {
  return createRouter(config);
}
