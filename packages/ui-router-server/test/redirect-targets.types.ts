import { createServerRouter } from '../src/index.ts';
import type {
  DeclaredRedirects,
  MountConfig,
  OtherwiseState,
  RedirectRule,
  RedirectTarget,
  RouteDeclaration,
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

export const declared: Equal<DeclaredRedirects<Route>, unknown> = true;

export const looseDeclared: Equal<DeclaredRedirects, unknown> = true;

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
    '/': {
      routes,
      redirects: [
        // @ts-expect-error a rule targets a state of the mount
        { pattern: '/start', to: 'hme' },
        // @ts-expect-error a target object names a state of the mount too
        { pattern: '/legacy', to: { state: 'hme' } },
      ],
    },
  },
});

export const wrongOtherwise = createServerRouter({
  mounts: {
    '/': {
      routes,
      // @ts-expect-error otherwise names a url-less state
      otherwise: { state: 'home' },
    },
  },
});

export const abstractOtherwise = createServerRouter({
  mounts: {
    '/': {
      routes,
      // @ts-expect-error otherwise can't name an abstract state
      otherwise: { state: 'admin' },
    },
  },
});

// A row's redirectTo is checked against its own mount's names.
const misspelled = [
  { name: 'home', url: '' },
  { name: 'old', url: '/old', redirectTo: 'hme' },
  { name: 'older', url: '/older', redirectTo: { state: 'odl' } },
] as const;

export const undeclared: Equal<
  DeclaredRedirects<(typeof misspelled)[number]>,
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
    '/b': {
      routes: [{ name: 'b', url: '/b' }] as const,
      // @ts-expect-error 'home' belongs to the other mount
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
