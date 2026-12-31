import type { MiddlewareHandler } from 'hono';
import { UIRouter, type RawParams, type Transition } from 'ui-router-runtime';
import {
  createServerRouter,
  type RouteDeclaration,
  type ServerRouter,
  type SimulateRouter,
  type UrlPatternCompiler,
} from 'ui-router-server';
import {
  createConnectMiddleware,
  type ConnectMiddleware,
} from 'ui-router-server/connect';
import {
  createFetchHandler,
  type DelegateParams,
  type FetchHandler,
} from 'ui-router-server/fetch';
import { serverRouterHono } from 'ui-router-server/hono';
import { prerender, type PrerenderResult } from 'ui-router-server/prerender';
import {
  compileRoutes,
  execRoute,
  type RedirectTarget,
} from 'ui-router-server/redirects';
import {
  settle,
  type SsrTransition,
  type TransitionOf,
} from 'ui-router-server/ssr';
import { seed, type SeedOptions } from 'ui-router-server/ssr/client';
import {
  simulateStrategy,
  type SimulateStrategy,
} from 'ui-router-server/strategies/simulate';
import { createSimulateStrategy } from 'ui-router-server/strategies/simulate-router';
import {
  applyUrlConfig,
  type RouterUrlConfig,
} from 'ui-router-server/url-config';
import {
  urlMatcherFactory,
  type CompiledMatcher,
} from 'ui-router-server/url-matcher';
import { urlPattern } from 'ui-router-server/url-pattern';
import {
  urlPatternPlugin,
  type UrlPatternPlugin,
  type UrlPatternRouter,
} from 'ui-router-server/url-pattern/client';
import { urlPatternCompiler } from 'ui-router-server/url-pattern/server';
import {
  serverRouterPlugin,
  type ServerRouterPlugin,
} from 'ui-router-server/vite';

import type { Same } from '../same.js';

// A server with no @uirouter/core. An unresolved core type reads as `any`, so what each entry hands back is compared by identity, and a param bag by its keys: `keyof any` has `symbol` too.
const routes: RouteDeclaration[] = [
  { name: 'user', url: urlPattern('/users/:id') },
];

export const server: ServerRouter = createServerRouter({
  mounts: { '/': { routes, urlPattern: urlPatternCompiler } },
});

export const connect: ConnectMiddleware = createConnectMiddleware(server);

export const fetchHandler: FetchHandler = createFetchHandler(server, {
  serveShell: () => new Response(),
});

export const hono: MiddlewareHandler = serverRouterHono(server, {
  serveShell: () => new Response(),
});

export const vite: ServerRouterPlugin = serverRouterPlugin(server);

export const pages: typeof prerender extends (
  ...args: never[]
) => Promise<infer R>
  ? Same<R, PrerenderResult>
  : false = true;

export const matcher: CompiledMatcher = urlMatcherFactory().compile('/a/:id');

const [route] = compileRoutes(routes, {}, { urlPattern: urlPatternCompiler });

export const params: RawParams | null = route
  ? execRoute(route, '/users/7')
  : null;

export const paramTypes: [
  Same<keyof NonNullable<ReturnType<typeof execRoute>>, keyof RawParams>,
  Same<keyof NonNullable<RedirectTarget['params']>, keyof RawParams>,
  Same<keyof DelegateParams<'user'>, keyof RawParams>,
  Same<
    keyof ReturnType<
      ReturnType<SimulateRouter['stateService']['target']>['params']
    >,
    keyof RawParams
  >,
] = [true, true, true, true];

export const compilerPlugin: Same<
  [
    Parameters<UrlPatternCompiler['plugin']>,
    ReturnType<UrlPatternCompiler['plugin']>,
  ],
  [
    [router: UrlPatternRouter],
    { readonly name: string; dispose(router?: UrlPatternRouter): void },
  ]
> = true;

const router = new UIRouter();

export const plugin: UrlPatternPlugin = router.plugin(urlPatternPlugin);

const config: RouterUrlConfig = { strict: false };

applyUrlConfig(router, config);

export const strategies: [SimulateStrategy, typeof createSimulateStrategy] = [
  simulateStrategy,
  createSimulateStrategy,
];

export const settled = (app: UIRouter): Promise<Transition> =>
  settle(app, '/users/7');

declare const holds: (same: true) => void;

// seed infers the transition from the router it is given.
seed(router, undefined, {
  onSeed: (transition) => {
    const own: Same<typeof transition, Transition> = true;
    holds(own);
  },
});

export const seedTransition: Same<TransitionOf<UIRouter>, Transition> = true;

type SeededBy<Options extends { readonly onSeed?: unknown }> =
  NonNullable<Options['onSeed']> extends (
    transition: infer T,
    ...rest: never[]
  ) => void
    ? T
    : never;

export const namedSeed: Same<
  SeededBy<SeedOptions<SsrTransition>>,
  SsrTransition
> = true;

// oxlint-disable-next-line typescript/no-explicit-any -- the type an unresolved import reads as
type Unresolved = any;

// A bare SeedOptions takes core's Transition by default.
// @ts-expect-error -- pending with run.ts's PENDING_ERRORS: `any` without core
export const bareSeed: Same<SeededBy<SeedOptions>, Unresolved> = false;
