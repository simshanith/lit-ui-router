import type {
  StateDeclaration as CoreStateDeclaration,
  Transition as CoreTransition,
  UIRouter as CoreRouter,
} from '@uirouter/core';
import { UIRouter } from 'ui-router-runtime';
import type { StateDeclaration, Transition } from 'ui-router-runtime';
import type { RouterWith } from 'ui-router-runtime/installed';
import type { memoryLocationPlugin } from 'ui-router-runtime/location/memory';
import type { urlRulesPlugin } from 'ui-router-runtime/url-rules';
import type { viewsPlugin } from 'ui-router-runtime/views';

import type { HeadlessRouter } from '../src/headless-router.ts';
import { createHeadlessRouter } from '../src/headless-runtime.ts';
import type { HeadlessRouter as RuntimeHeadlessRouter } from '../src/headless-runtime.ts';
import { installServerLocation } from '../src/location.ts';
import type { ServerLocationRouter } from '../src/location.ts';
import { installServerLocation as installOnRuntime } from '../src/location-runtime.ts';
import type { SimulateRouter } from '../src/mount-hooks.ts';
import type { RouteDeclaration, ServerStateFields } from '../src/redirects.ts';
import { seed } from '../src/ssr-client.ts';
import type { ResolvePayload, SeedOptions } from '../src/ssr-client.ts';
import { dehydrate, redirectedTo, resetRouter, settle } from '../src/ssr.ts';
import { createSimulateStrategy } from '../src/strategies-simulate-router.ts';
import { applyUrlConfig } from '../src/url-config.ts';
import type { UrlConfigRouter } from '../src/url-config.ts';

// Pure type-level: what each entry reads off a router, held against both routers' own types.

type AssignableTo<From, To> = [From] extends [To] ? true : false;

type Installed = RouterWith<
  typeof memoryLocationPlugin | typeof urlRulesPlugin | typeof viewsPlugin
>;

// The simulate tier drives core's router, and a runtime one once its plugins are typed in.
export const headless: [
  AssignableTo<CoreRouter, HeadlessRouter>,
  AssignableTo<Installed, HeadlessRouter>,
] = [true, true];

export const surfaces: [
  AssignableTo<UIRouter, SimulateRouter>,
  AssignableTo<UIRouter, UrlConfigRouter>,
  AssignableTo<UIRouter, ServerLocationRouter>,
] = [true, true, true];

declare function accepts<T>(value: T): T;

// Each returns the router at the type it went in as.
declare const core: CoreRouter;

accepts<CoreRouter>(applyUrlConfig(core));

accepts<CoreRouter>(installServerLocation(core));

const runtime = new UIRouter();

accepts<UIRouter>(applyUrlConfig(runtime));

accepts<UIRouter>(installServerLocation(runtime));

// The runtime's own entry also types in what it installs, and keeps the members of the router's class.
class AppRouter extends UIRouter {
  readonly app = 'app';
}

const appRouter = installOnRuntime(new AppRouter(), { url: '/' });

accepts<AppRouter>(appRouter);

accepts<RouterWith<typeof urlRulesPlugin | typeof memoryLocationPlugin>>(
  appRouter,
);

appRouter.urlService.rules.otherwise('/home');

accepts<'app'>(appRouter.app);

accepts<boolean>(appRouter.locationConfig.html5Mode());

// @ts-expect-error -- a core router goes through ui-router-server/location
installOnRuntime(core);

declare const coreStates: CoreStateDeclaration[];

// @ts-expect-error -- its states are the runtime's StateDeclaration
createHeadlessRouter(coreStates);

createHeadlessRouter([
  {
    name: 'old',
    redirectTo: 'new',
    // @ts-expect-error -- a server field, which only core's StateDeclaration carries
    redirectStatusCode: 301,
  },
]);

const serverStates: (StateDeclaration & ServerStateFields)[] = [
  {
    name: 'old',
    redirectTo: 'new',
    redirectStatusCode: 301,
    resolve: { token: () => 1 },
    views: {},
  },
];

createHeadlessRouter(serverStates);

const constStates = [
  { name: 'badge', url: '/badge.svg', response: true },
  { name: 'old', redirectTo: () => 'badge', redirectStatusCode: 307 },
] as const satisfies readonly (StateDeclaration & ServerStateFields)[];

createHeadlessRouter(constStates);

// The headless router's plugins are typed in, and a mount's own table registers on it.
declare const routes: RouteDeclaration[];

const headlessRuntime = createHeadlessRouter(routes, { strict: false });

accepts<HeadlessRouter>(headlessRuntime);

accepts<RuntimeHeadlessRouter>(headlessRuntime);

headlessRuntime.urlService.rules.otherwise('/home');

headlessRuntime.stateRegistry.decorator('views');

headlessRuntime.viewService.sync();

headlessRuntime.stateService.onInvalid(() => undefined);

// @ts-expect-error -- tracePlugin is the caller's to install
headlessRuntime.trace.enable();

createSimulateStrategy(() => headlessRuntime);

createSimulateStrategy(() => runtime);

createSimulateStrategy(() => core);

// The ssr entries take either router, however its plugins are typed, and hand back its own transition type.
declare const installed: Installed;

declare const payload: ResolvePayload;

export const landed = async (): Promise<
  [CoreTransition, Transition, Transition]
> => {
  const onCore = await settle(core, '/');
  const onRuntime = await settle(runtime, '/');
  const onInstalled = await settle(installed, '/');

  dehydrate(onCore);
  dehydrate(onRuntime);
  redirectedTo(core, onCore);
  redirectedTo(runtime, onRuntime);
  resetRouter(core);
  resetRouter(runtime);
  resetRouter(installed);

  return [onCore, onRuntime, onInstalled];
};

seed(core, payload, {
  onSeed: (transition) => accepts<CoreTransition>(transition),
});

seed(runtime, payload, {
  onSeed: (transition) => accepts<Transition>(transition),
});

// Bare options go to either router; named ones, to the router they name.
declare const bareOptions: SeedOptions;

seed(core, payload, bareOptions);

seed(runtime, payload, bareOptions);

declare const coreOptions: SeedOptions<CoreTransition>;

seed(core, payload, coreOptions);

// @ts-expect-error a bare SeedOptions is handed only what both routers' transitions share
export const coreAsBare: SeedOptions = coreOptions;

declare const runtimeOptions: SeedOptions<Transition>;

seed(runtime, payload, runtimeOptions);
