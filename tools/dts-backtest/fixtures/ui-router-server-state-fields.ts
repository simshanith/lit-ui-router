// ServerStateFields types the server's state fields on a router whose StateDeclaration lacks them, and changes nothing on core.
import {
  UIRouter as CoreRouter,
  type StateDeclaration as CoreDeclaration,
  type Transition as CoreTransition,
} from '@uirouter/core';
import type { LitStateDeclaration as CoreLitDeclaration } from 'lit-ui-router';
import type { LitStateDeclaration } from 'lit-ui-router/runtime';
import {
  UIRouter,
  type StateDeclaration,
  type Transition,
} from 'ui-router-runtime';
import {
  createServerRouter,
  routesFromStates,
  type RedirectStatusCode,
  type ResponseState,
  type RouteDeclaration,
  type ServerRouterDeclarations,
  type ServerStateFields,
} from 'ui-router-server';
import { createHeadlessRouter } from 'ui-router-server/headless';
import type { ServerStateFields as FromRedirects } from 'ui-router-server/redirects';

// True for the identical type alone.
type Same<A, B> =
  // oxlint-disable-next-line typescript/no-unnecessary-type-parameters -- the deferred T is the identity check
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
    ? true
    : false;

type AppState = StateDeclaration & ServerStateFields;

type CoreState = CoreDeclaration & ServerStateFields;

// The fields are RouteDeclaration's, and the ones core's StateDeclaration gains.
export const fields: [
  Same<FromRedirects, ServerStateFields>,
  Same<keyof ServerStateFields, 'delegate' | 'response' | 'redirectStatusCode'>,
  Same<
    Pick<ServerStateFields, keyof ServerStateFields>,
    Pick<RouteDeclaration, keyof ServerStateFields>
  >,
  Same<
    Pick<ServerStateFields, keyof ServerStateFields>,
    Pick<CoreDeclaration, keyof ServerStateFields>
  >,
] = [true, true, true, true];

// One data table for a mount and for either router.
const states = [
  { name: 'home', url: '/' },
  { name: 'badge', url: '/badge.svg', response: true },
  { name: 'claims', url: '/claims', delegate: 'ledger' },
  { name: 'old', url: '/old', redirectTo: 'home', redirectStatusCode: 308 },
  { name: 'notFound' },
] as const satisfies readonly AppState[];

export const onCore = states satisfies readonly CoreState[];

export const onCoreAlone = states satisfies readonly CoreDeclaration[];

const bare = [
  { name: 'home', url: '/' },
  // @ts-expect-error the runtime's StateDeclaration has no `response`
  { name: 'badge', url: '/badge.svg', response: true },
] as const satisfies readonly StateDeclaration[];

export const mistyped: AppState[] = [
  // @ts-expect-error `response` is only ever `true`
  { name: 'badge', url: '/badge.svg', response: false },
  // @ts-expect-error not a redirect status
  { name: 'old', url: '/old', redirectTo: 'home', redirectStatusCode: 304 },
  // @ts-expect-error a misspelt field
  { name: 'claims', url: '/claims', delegte: 'ledger' },
];

const server = createServerRouter({
  mounts: { '/': { routes: states, otherwise: { state: 'notFound' } } },
});

export const markers: [
  Same<ResponseState<ServerRouterDeclarations<typeof server>>, 'badge'>,
  Same<
    ServerRouterDeclarations<typeof server>['name'],
    'home' | 'badge' | 'claims' | 'old' | 'notFound'
  >,
] = [true, true];

export const shared = createServerRouter({
  mounts: { '/': { routes: routesFromStates(states) } },
});

// A redirectTo function is each router's own, so the intersection types its transition.
const clientStates = [
  {
    name: 'release',
    url: '/releases/:tag',
    redirectTo: (transition) =>
      transition.params().tag === 'latest' ? 'home' : undefined,
    redirectStatusCode: 307,
  },
] as const satisfies readonly AppState[];

const coreClientStates = [
  {
    name: 'release',
    url: '/releases/:tag',
    redirectTo: (transition) =>
      transition.params().tag === 'latest' ? 'home' : undefined,
    redirectStatusCode: 307,
  },
] as const satisfies readonly CoreState[];

export const functionRedirect = createServerRouter({
  // @ts-expect-error only a data redirectTo reaches a mount
  mounts: { '/': { routes: clientStates } },
});

export const headless: CoreRouter[] = [
  createHeadlessRouter(states),
  createHeadlessRouter(coreClientStates),
];

const runtime = new UIRouter();

for (const state of [...states, ...clientStates, ...bare])
  runtime.stateRegistry.register(state);

const inline: AppState = { name: 'feed', url: '/feed', response: true };

runtime.stateRegistry.register(inline);

// Excess property checks read a literal handed straight to register, whatever it satisfies.
runtime.stateRegistry.register({
  name: 'literal',
  // @ts-expect-error the runtime's StateDeclaration has no `response`
  response: true,
} satisfies AppState);

const core = new CoreRouter();

for (const state of [...states, ...coreClientStates])
  core.stateRegistry.register(state);

core.stateRegistry.register({ name: 'literal', response: true });

// The lit packages' declarations take the fields the same way.
export const litStates: (LitStateDeclaration & ServerStateFields)[] = [
  { name: 'badge', url: '/badge.svg', response: true },
];

export const coreLitStates: (CoreLitDeclaration & ServerStateFields)[] = [
  { name: 'badge', url: '/badge.svg', response: true },
];

export const coreLitAlone: CoreLitDeclaration[] = coreLitStates;

// A RouteDeclaration table is a table of either router's, with no intersection.
declare const routes: readonly RouteDeclaration[];

export const routesOnRuntime: readonly StateDeclaration[] = routes;

export const routesOnCore: readonly CoreDeclaration[] = routes;

// Reading a field back needs the cast on the runtime alone.
export const read = (
  transition: Transition,
): [true | undefined, string | undefined, RedirectStatusCode | undefined] => {
  // SAFETY: the runtime hands back the declaration the app registered.
  const to = transition.to() as AppState;

  return [to.response, to.delegate, to.redirectStatusCode];
};

// @ts-expect-error the runtime's declaration has no `response`
export type ReadBare = ReturnType<Transition['to']>['response'];

export const readOnCore = (transition: CoreTransition): true | undefined =>
  transition.to().response;
