import { createServerRouter, routesFromStates } from '../src/index.ts';
import type {
  DeclaredTargets,
  DeniedState,
  MountConfig,
  OtherwiseState,
  RedirectRule,
  RedirectState,
  RedirectTarget,
  RouteDeclaration,
  ServerRouterDeclarations,
} from '../src/index.ts';

// Pure type-level: the `.types.ts` name keeps it out of the node --test glob; the compile is the assertion.

type Equal<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;

const routes = [
  { name: 'home', url: '' },
  { name: 'old', url: '/old', redirectTo: 'home' },
  { name: 'older', url: '/older', redirectTo: { state: 'old' } },
  { name: 'admin', url: '/admin', abstract: true },
  { name: 'notFound' },
] as const;

type Route = (typeof routes)[number];

export const otherwiseState: Equal<OtherwiseState<Route>, 'notFound'> = true;

export const looseOtherwiseState: Equal<OtherwiseState, string> = true;

export const redirectState: Equal<
  RedirectState<Route>,
  'home' | 'old' | 'older'
> = true;

export const looseRedirectState: Equal<RedirectState, string> = true;

export const declared: Equal<DeclaredTargets<Route>, unknown> = true;

export const looseDeclared: Equal<DeclaredTargets, unknown> = true;

export const declaredRule: Equal<
  DeclaredTargets<Route, 'hme' | 'home'>,
  { undeclaredRedirectTargets: 'hme' }
> = true;

export const declaredOtherwise: Equal<
  DeclaredTargets<Route, never, 'home'>,
  { undeclaredOtherwiseState: 'home' }
> = true;

// Only the offending otherwise names are reported.
export const declaredOtherwiseUnion: Equal<
  DeclaredTargets<Route, never, 'home' | 'notFound'>,
  { undeclaredOtherwiseState: 'home' }
> = true;

export const deniedState: Equal<
  DeniedState<Route>,
  'home' | 'old' | 'older' | 'notFound'
> = true;

export const looseDeniedState: Equal<DeniedState, string> = true;

export const declaredDenied: Equal<
  DeclaredTargets<Route, never, never, 'admin' | 'home'>,
  { undeclaredDeniedState: 'admin' }
> = true;

export const wideDenied: Equal<
  DeclaredTargets<Route, never, never, string>,
  unknown
> = true;

// A target widened to `string` passes; the construction checks own it.
export const wideRule: Equal<DeclaredTargets<Route, string>, unknown> = true;

export const wideOtherwise: Equal<
  DeclaredTargets<Route, never, string>,
  unknown
> = true;

declare const anyState: string;

const wideRedirectTo = [
  { name: 'home', url: '' },
  { name: 'old', url: '/old', redirectTo: anyState },
  { name: 'older', url: '/older', redirectTo: { state: anyState } },
] as const;

export const wideRow: Equal<
  DeclaredTargets<(typeof wideRedirectTo)[number]>,
  unknown
> = true;

export const fromWideRow = createServerRouter({
  mounts: { '/': { routes: wideRedirectTo } },
});

// Valid targets compile, in every place a mount names one.
export const typed = createServerRouter({
  mounts: {
    '/': {
      routes,
      redirects: [
        { pattern: '/start', to: 'home' },
        { pattern: /^\/legacy/, to: { state: 'old', params: {} } },
      ],
      otherwise: { state: 'notFound' },
    },
  },
});

export const typedRule: RedirectRule<Route['name']> = {
  pattern: '/x',
  to: 'home',
};

export const wrongRule: RedirectRule<Route['name']> = {
  pattern: '/x',
  // @ts-expect-error a rule targets a state of the mount
  to: 'hme',
};

// @ts-expect-error a target object names a state of the mount too
export const wrongTarget: RedirectTarget<Route['name']> = { state: 'hme' };

export const wrongRedirects = createServerRouter({
  mounts: {
    // @ts-expect-error a rule's target, name or object, names a state of the mount
    '/': {
      routes,
      redirects: [
        { pattern: '/start', to: 'hme' },
        { pattern: '/legacy', to: { state: 'hme' } },
      ],
    },
  },
});

export const mixedRules = createServerRouter({
  mounts: {
    // @ts-expect-error one bad target among good ones still fails
    '/': {
      routes,
      redirects: [
        { pattern: '/start', to: 'home' },
        { pattern: '/legacy', to: { state: 'odl' } },
      ],
    },
  },
});

export const abstractRule = createServerRouter({
  mounts: {
    // @ts-expect-error a rule can't target an abstract state
    '/': { routes, redirects: [{ pattern: '/x', to: 'admin' }] },
  },
});

export const urlLessRule = createServerRouter({
  mounts: {
    // @ts-expect-error a rule can't target a url-less state
    '/': { routes, redirects: [{ pattern: '/x', to: { state: 'notFound' } }] },
  },
});

export const wrongOtherwise = createServerRouter({
  mounts: {
    // @ts-expect-error otherwise names a url-less state
    '/': { routes, otherwise: { state: 'home' } },
  },
});

export const abstractOtherwise = createServerRouter({
  mounts: {
    // @ts-expect-error otherwise can't name an abstract state
    '/': { routes, otherwise: { state: 'admin' } },
  },
});

export const declaredDeniedMount = createServerRouter({
  mounts: {
    '/': { routes, strategy: 'simulate', denied: { state: 'home' } },
  },
});

export const abstractDenied = createServerRouter({
  mounts: {
    // @ts-expect-error denied can't name an abstract state
    '/': { routes, strategy: 'simulate', denied: { state: 'admin' } },
  },
});

export const misspelledDenied = createServerRouter({
  mounts: {
    // @ts-expect-error denied names an undeclared state
    '/': { routes, strategy: 'simulate', denied: { state: 'logn' } },
  },
});

export const misspelledKey = createServerRouter({
  mounts: {
    // @ts-expect-error a misspelled mount field is still an excess property
    '/': { routes, otherwize: { state: 'notFound' } },
  },
});

// A row's redirectTo is checked against its own mount's names.
const misspelled = [
  { name: 'home', url: '' },
  { name: 'old', url: '/old', redirectTo: 'hme' },
  { name: 'older', url: '/older', redirectTo: { state: 'odl' } },
] as const;

export const undeclared: Equal<
  DeclaredTargets<(typeof misspelled)[number]>,
  { undeclaredRedirectTargets: 'hme' | 'odl' }
> = true;

export const wrongRedirectTo = createServerRouter({
  mounts: {
    // @ts-expect-error redirectTo names a state the mount declares
    '/': { routes: misspelled },
  },
});

// Names stay per mount: a target declared only by another mount fails.
export const otherMount = createServerRouter({
  mounts: {
    '/': { routes },
    // @ts-expect-error 'home' belongs to the other mount
    '/b': {
      routes: [{ name: 'b', url: '/b' }] as const,
      redirects: [{ pattern: '/x', to: 'home' }],
    },
  },
});

// Widened routes and bare annotations keep `string` everywhere.
declare const wide: RouteDeclaration[];

export const untyped = createServerRouter({
  mounts: {
    '/': {
      routes: wide,
      redirects: [{ pattern: '/x', to: 'anything' }],
      otherwise: { state: 'anything' },
    },
  },
});

export const bareMount: MountConfig = {
  routes: [{ name: 'a', url: '/a', redirectTo: 'anything' }],
  redirects: [{ pattern: '/x', to: { state: 'anything' } }],
  otherwise: { state: 'anything' },
};

export const bareRule: RedirectRule = { pattern: '/x', to: 'anything' };

export const bareTarget: RedirectTarget = { state: 'anything' };

export const fromBare = createServerRouter({ mounts: { '/': bareMount } });

// A typed mount still fits the bare annotation.
export const typedFitsBare: MountConfig = {
  routes,
  otherwise: { state: 'notFound' },
} satisfies MountConfig<typeof routes>;

// A row can't redirect to an abstract or url-less state either.
const unreachable = [
  { name: 'admin', url: '/admin', abstract: true },
  { name: 'old', url: '/old', redirectTo: 'admin' },
  { name: 'notFound' },
  { name: 'gone', url: '/gone', redirectTo: { state: 'notFound' } },
] as const;

export const unreachableRows: Equal<
  DeclaredTargets<(typeof unreachable)[number]>,
  { undeclaredRedirectTargets: 'admin' | 'notFound' }
> = true;

// Hoisted mounts widen their targets to `string` and keep compiling.
const hoisted = {
  '/': {
    routes: [...routes],
    redirects: [{ pattern: '/start', to: 'home' }],
    otherwise: { state: 'notFound' },
  },
};

export const fromHoisted = createServerRouter({ mounts: hoisted });

const satisfied = {
  '/': {
    routes: [...routes],
    otherwise: { state: 'notFound' },
  },
} satisfies Record<string, MountConfig>;

export const fromSatisfied = createServerRouter({ mounts: satisfied });

export const fromSatisfiedTyped: Equal<
  ServerRouterDeclarations<typeof fromSatisfied>['name'],
  Route['name']
> = true;

// A bare RedirectRule[] fits a typed mount.
declare const bareRules: RedirectRule[];

export const typedWithBareRules = createServerRouter({
  mounts: { '/': { routes, redirects: bareRules } },
});

// Widened inline targets pass too.
export const typedWithWideTargets = createServerRouter({
  mounts: {
    '/': {
      routes,
      redirects: [
        { pattern: '/a', to: anyState },
        { pattern: '/b', to: { state: anyState } },
      ],
      otherwise: { state: anyState },
    },
  },
});

// A widened rule widens the array's targets, so its literal siblings go unchecked.
export const typedWithWideSibling = createServerRouter({
  mounts: {
    '/': {
      routes,
      redirects: [
        { pattern: '/a', to: anyState },
        { pattern: '/b', to: 'hme' },
      ],
    },
  },
});

// Rows check one by one: a widened row doesn't hide a misspelled one.
const wideAndMisspelled = [
  { name: 'home', url: '' },
  { name: 'old', url: '/old', redirectTo: anyState },
  { name: 'older', url: '/older', redirectTo: 'hme' },
] as const;

export const wideAndMisspelledRows: Equal<
  DeclaredTargets<(typeof wideAndMisspelled)[number]>,
  { undeclaredRedirectTargets: 'hme' }
> = true;

export const wrongBesideWideRow = createServerRouter({
  mounts: {
    // @ts-expect-error the misspelled row still fails beside a widened one
    '/': { routes: wideAndMisspelled },
  },
});

// MountConfig of typed routes takes bare rules and widened targets.
export const typedMountWithBareRules: MountConfig<typeof routes> = {
  routes,
  redirects: bareRules,
};

export const typedMountWithWideOtherwise: MountConfig<typeof routes> = {
  routes,
  otherwise: { state: anyState },
};

export const typedMountRuleSuggestions: Equal<
  NonNullable<MountConfig<typeof routes>['otherwise']>['state'],
  'notFound' | (string & {})
> = true;

// routesFromStates keeps the states' literal names.
const states = [
  { name: 'home', url: '' },
  { name: 'old', url: '/old', redirectTo: 'home' },
  { name: 'notFound' },
] as const;

export const fromStates = createServerRouter({
  mounts: {
    '/': {
      routes: routesFromStates(states),
      redirects: [{ pattern: '/start', to: 'old' }],
      otherwise: { state: 'notFound' },
    },
  },
});

export const wrongFromStates = createServerRouter({
  mounts: {
    // @ts-expect-error routesFromStates keeps the names to check against
    '/': { routes: routesFromStates(states), otherwise: { state: 'home' } },
  },
});
