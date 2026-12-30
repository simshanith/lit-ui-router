---
title: Staying on UI-Router
description: Use the framework-agnostic companion packages — typed state names, Signals, the Navigation API location plugin, server-side routing, devtools, and OpenTelemetry spans — in an app that stays on @uirouter/react
type: guide
topic: migration
---

# Staying on UI-Router

An app that stays on [`@uirouter/react`](https://ui-router.github.io/react/docs/latest/), [`@uirouter/angular`](https://ui-router.github.io/ng2/docs/latest/), or [`@uirouter/angularjs`](https://ui-router.github.io/ng1/docs/latest/) does not need Lit to use the framework-agnostic packages in this family. They're marked `agnostic` on the [Packages](/packages/) page. One of them, [`ui-router-runtime`](/packages/ui-router-runtime), is a router of its own rather than an add-on to `@uirouter/core`, so this guide leaves it out.

[The example](#the-example) at the end of this guide runs three of them on `@uirouter/react` 1.0.8 and React 19 with no `lit` installed:

- [`ui-router-registry`](/packages/ui-router-registry) — compile-time types for state names and params, read from `as const` state tables.
- [`ui-router-signals`](/packages/ui-router-signals) — TC39 Signals mirroring the settled route and in-flight transitions.
- [`ui-router-navigation-location-plugin`](/packages/ui-router-navigation-location-plugin) — URL management through the browser Navigation API.

The others read the same router or the same state table, and the example doesn't run them:

- [`ui-router-mobx`](/packages/ui-router-mobx) and [`ui-router-effect`](/packages/ui-router-effect) — the same route mirror as a MobX store and as Effect `SubscriptionRef`s.
- [`ui-router-server`](/packages/ui-router-server) — a server that answers each URL from the app's own state table: the app shell, a redirect, or a 404. It imports no renderer.
- [`ui-router-devtools`](/packages/ui-router-devtools) — a transition recorder and reporters that import no Lit, and a panel that is a Lit custom element the package brings with it.
- [`ui-router-otel`](/packages/ui-router-otel) — an OpenTelemetry span for each transition. It imports no Lit and reads no DOM.

To switch the renderer to Lit as well, see [Coming from UI-Router](./coming-from-ui-router).

## The core you run on

You keep `@uirouter/core` 6 and your framework adapter. Every package in this guide peers on `@uirouter/core`, and none peers on `lit` or `lit-ui-router`. The core peer is optional in `ui-router-mobx`, `ui-router-signals`, `ui-router-effect`, `ui-router-server`, `ui-router-devtools`, and `ui-router-otel`, so npm doesn't add it for you there, but your adapter brings it in. `@uirouter/react` depends on it (use 1.0.8: 1.0.5 to 1.0.7 pin 6.0.7, below the `^6.0.8` these packages accept), and `@uirouter/angular` and `@uirouter/angularjs` depend or peer on it, so the packages share the adapter's copy.

## Install

The three packages the example runs install as below. `ui-router-signals` also peers on `signal-polyfill`, and `ui-router-registry` emits no JavaScript and belongs in `devDependencies`.

```bash
npm install ui-router-navigation-location-plugin ui-router-signals signal-polyfill
npm install --save-dev ui-router-registry
```

Each of the other packages has its install line on its package page.

## Typed state names

[`ui-router-registry`](/packages/ui-router-registry) infers valid state names and parameter shapes from the app's own `as const` state declarations through module augmentation. Misspelled state names, missing path parameters, and wrong parameter types become TypeScript errors at compile time.

Core's `StateDeclaration` expects a mutable `resolve` array rather than the `readonly` tuple that `as const` produces, so declare `resolve` arrays in a typed variable outside the `as const` table.

```ts
import type { ResolveTypes, Transition } from '@uirouter/core';
import type { StatesOf } from 'ui-router-registry';

// Outside the `as const` table: core's StateDeclaration takes a mutable array.
const planetResolves: ResolveTypes[] = [
  {
    token: 'planet',
    deps: ['$transition$'],
    resolveFn: (transition: Transition) =>
      loadPlanet(transition.params<{ planetId: string }>().planetId),
  },
];

// Declared `as const` so ui-router-registry can read the names and params.
export const states = [
  { name: 'home', url: '/', component: Home },
  {
    name: 'planet',
    url: '/planets/:planetId',
    component: PlanetView,
    resolve: planetResolves,
  },
] as const;

declare module 'ui-router-registry' {
  interface RegisteredStates extends StatesOf<typeof states> {}
}
```

`@uirouter/react`'s `useSref` and `<UISref>` accept a plain `string` for the state name and untyped params, so typed links need a small wrapper parameterized by `StateName` and `ParamsOf<Name>`. For programmatic navigation, annotate `useRouter().stateService` as `TypedStateService`; it is assignable from core's `StateService` without a cast.

```tsx
import type { ReactElement, ReactNode } from 'react';
import { useIsActive, useRouter, useSref } from '@uirouter/react';
import type {
  ParamsOf,
  StateName,
  TypedStateService,
} from 'ui-router-registry';

/** A link whose state name and params the registry checks. */
export function Link<Name extends StateName>(props: {
  to: Name;
  params: ParamsOf<Name>;
  children: ReactNode;
}): ReactElement {
  const sref = useSref(props.to, props.params);
  const active = useIsActive(props.to, props.params, true);

  return (
    <a {...sref} aria-current={active ? 'page' : undefined}>
      {props.children}
    </a>
  );
}

export function Home(): ReactElement {
  const stateService: TypedStateService = useRouter().stateService;

  return (
    <button
      type="button"
      onClick={() => void stateService.go('planet', { planetId: 'mars' })}
    >
      Go to Mars
    </button>
  );
}
```

## Signals

[`ui-router-signals`](/packages/ui-router-signals) exposes `RouterSignals.for(router)`, a read-only set of TC39 Signals tracking the settled `route` snapshot alongside in-flight `pending` transitions and transition `error`s.

Because `watchSelection` subscribes to a derived selection without framework bindings, a small hook re-renders a React component when it changes. A component outside `<UIView>` can then follow both the pending transition and the settled route. Importing `ui-router-registry/signals` carries the registered state types into `signals.route.get()`, so `route.includes('planet')` narrows `route.params.planetId` to `string`.

```tsx
import { useEffect, useReducer, useRef, type ReactElement } from 'react';
import { useRouter } from '@uirouter/react';
// Carries the registry into ui-router-signals' route snapshot.
import type {} from 'ui-router-registry/signals';
import { RouterSignals, watchSelection } from 'ui-router-signals';

/** A value selected from the router's signals, re-rendered when it changes. */
function useRouterSignal<T>(select: (signals: RouterSignals) => T): T {
  const signals = RouterSignals.for(useRouter());
  const latest = useRef(select);
  const [, rerender] = useReducer((count: number) => count + 1, 0);

  // The watcher outlives a render, so it reads the newest selector.
  useEffect(() => {
    latest.current = select;
  });

  useEffect(
    () => watchSelection(() => latest.current(signals), undefined, rerender),
    [signals],
  );

  return select(signals);
}

/** Outside every `<UIView>`: it follows the route through ui-router-signals. */
export function RouteStatus(): ReactElement {
  const status = useRouterSignal((signals) => {
    if (signals.pending.get()) return 'Loading…';

    const route = signals.route.get();

    // includes() narrows params to the planet state's own.
    return route.includes('planet')
      ? `Viewing ${route.params.planetId}`
      : 'Viewing the list';
  });

  return <p role="status">{status}</p>;
}
```

## MobX and Effect

Two other reactivity packages in the family share the same `agnostic` layer, and both have typed-snapshot entry points in `ui-router-registry`:

- [`ui-router-mobx`](/packages/ui-router-mobx) (`mobx` 6 or 7) — `RouterStore`, an observable mirror of the settled route, pending transition, and error.
- [`ui-router-effect`](/packages/ui-router-effect) (`effect` 3 or 4) — `routeRef`, `pendingRef`, and `errorRef` as Effect `SubscriptionRef`s.

Neither package is exercised against `@uirouter/react` yet, so no React integration code is shown here.

## Navigation API location plugin

[`ui-router-navigation-location-plugin`](/packages/ui-router-navigation-location-plugin) replaces `hashLocationPlugin` or `pushStateLocationPlugin` with the browser Navigation API while keeping clean URLs and `<base href>` handling. For browsers without `window.navigation`, pass a [`fallback` plugin](/packages/ui-router-navigation-location-plugin#feature-detect-with-a-fallback) such as `pushStateLocationPlugin`.

When creating a `UIRouterReact` instance yourself and passing it to `<UIRouter router={router}>`, register `servicesPlugin` before the location plugin. Only `<UIRouter plugins={...}>` registers `servicesPlugin` automatically; without it, core has no `$q` or `$injector`, and no transition can run.

```tsx
import { servicesPlugin } from '@uirouter/core';
import { UIRouter, UIRouterReact, UIView } from '@uirouter/react';
import { navigationLocationPlugin } from 'ui-router-navigation-location-plugin';

const router = new UIRouterReact();
// A router passed by instance needs servicesPlugin; <UIRouter plugins> adds it itself.
router.plugin(servicesPlugin);

router.plugin(navigationLocationPlugin);

states.forEach((state) => router.stateRegistry.register(state));

createRoot(document.getElementById('root')!).render(
  <UIRouter router={router}>
    <UIView />
  </UIRouter>,
);
```

## Server routing

With path URLs, a deep link reaches your server before it reaches your app. [`ui-router-server`](/packages/ui-router-server) lets that server answer from the app's own state table: the app shell at 200 for a URL a state matches, a redirect for a `redirectTo` state, and a 404 for everything else. The server reads each state's name, URL, and redirect and never a component, so it works the same whichever adapter renders the client.

Keep those fields in a data-only module. The server compiles a mount from it, and the client spreads each entry into a state and adds its `component` and `resolve`. A mount matches with a port of core's URL matching by default, and `strategy: 'simulate'` replays each URL through a headless router instead: a `@uirouter/core` one, or one you build on `ui-router-runtime`. You pass `createServerRouter` the [`simulate` loader](/packages/ui-router-server#simulate-mounts) for the one you want. Adapters for `fetch` (Workers, Deno, Bun), Hono, Connect and Express, and Vite turn the answer into a response.

```ts check
import type { StateDeclaration } from '@uirouter/core';
import { createServerRouter, routesFromStates } from 'ui-router-server';
import { createFetchHandler } from 'ui-router-server/fetch';

// Data only, so the server imports it without the app's components.
export const states = [
  { name: 'planets', url: '/' },
  { name: 'planet', url: '/planets/:planetId' },
  { name: 'legacy', url: '/legacy', redirectTo: 'planets' },
  { name: 'notFound' },
] as const satisfies readonly StateDeclaration[];

const router = createServerRouter({
  mounts: {
    '/': {
      routes: routesFromStates(states),
      otherwise: { state: 'notFound' },
    },
  },
});

// Where the host keeps the built app, such as a Worker's assets binding.
declare const assets: { fetch(request: Request): Promise<Response> };

// `Request` to `Response`: the shell at 200, a 302 for `legacy`,
// and the shell at 404 for the rest.
export const handler = createFetchHandler(router, {
  serveShell: (_mount, shellRequest) => assets.fetch(shellRequest),
});
```

The table is the one in the package page's [Sharing states with the client](/packages/ui-router-server#sharing-states-with-the-client), which also shows the client half. Because the table is `as const`, a `redirectTo` or an `otherwise` that names no state of the mount fails to compile.

The example below has no server. These pages cover the rest:

- [Server-Side Routing](./server-route-matching) — how much server a single-page app needs, what a server answers for each kind of URL, and the Worker that serves this site.
- [URLPattern URLs](./url-pattern) — states whose `url` is a `urlPattern()`, matched by the platform's `URLPattern` in the browser and on the server from one table. Its client plugin works on any router built on `@uirouter/core`.
- [Shared URLPattern Routes](/packages/ui-router-server#urlpattern-urls) — an example app with one such table, a server, and a client router. Its client is `lit-ui-router`; the table and the server import no Lit.

## Devtools and OpenTelemetry

[`ui-router-devtools`](/packages/ui-router-devtools) and [`ui-router-otel`](/packages/ui-router-otel) each register with `router.plugin()` and read the router itself, not a renderer.

- **`ui-router-devtools`** is for development. Its recorder, its reporters for the browser's Performance panel and console, and its testing helpers import no Lit. Its panel, `<ui-router-devtools>`, is a custom element written in Lit, and `lit` is the package's own dependency: you write no Lit, and the entry points that show the panel load it. The panel's Views tab draws the router's views from the router alone. Marking a view on the page needs a `ViewLocator`, and the package ships one for `lit-ui-router`'s `<ui-view>` only.
- **`ui-router-otel`** runs in production and reports each transition as an OpenTelemetry span, with a child span for each phase and, on request, each resolve. It imports no Lit and reads neither `window` nor `document`, so it attaches to a headless router as well as a browser one. [Tracing Transitions](./tracing) covers the tracer provider, redaction, and exporters.

Neither package is exercised against `@uirouter/react` in the example, so no React integration code is shown here.

## Angular and AngularJS

Neither `@uirouter/angular` nor `@uirouter/angularjs` has a verified example in this repository yet.

- **`@uirouter/angular`**: `ui-router-signals`, `ui-router-mobx`, `ui-router-effect`, and `ui-router-registry` build on `@uirouter/core` without touching the view layer, though none have been exercised in an Angular build here. `ui-router-navigation-location-plugin` is an open question on Angular because `@uirouter/angular` takes its URL handling from Angular's `LocationStrategy`.
- **`@uirouter/angularjs`**: unproven with these packages.

## The example

The example below runs `@uirouter/react` on React 19 with no `lit` in its install. Picking a planet navigates through the typed `Link` wrapper and `ui-router-navigation-location-plugin`; the status line outside `<UIView>` reads `ui-router-signals` to show `Loading…` while the planet resolve runs and then the settled route. The button on the home view calls `stateService.go` through `TypedStateService`.

<LiveExample name="uirouter-react" />
