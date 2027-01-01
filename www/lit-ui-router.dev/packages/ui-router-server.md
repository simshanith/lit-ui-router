---
title: ui-router-server
description: Honest HTTP verdicts for a static SPA with ui-router-server — the client's route table, running on the server or the edge
type: package
---

# ui-router-server

<p class="badges">
<a href="https://npmx.dev/package/ui-router-server" target="_blank" class="badge"><img alt="NPM Version" src="https://img.shields.io/npm/v/ui-router-server" /></a>
<a href="https://lit-ui-router.dev/gh/releases/ui-router-server/latest" target="_blank" class="badge"><img alt="GitHub Release" src="https://img.shields.io/github/v/release/simshanith/lit-ui-router?filter=ui-router-server@*&color=blue" /></a>
</p>

[`ui-router-server`](https://npmx.dev/package/ui-router-server) provides
server-side routing for UI-Router state trees, running the client's route table
on the server so a static single-page app can answer deep links honestly: the
app shell for real routes, a computed 302 for redirects, and a real 404 for
everything else.

It is a **verdict** engine, not a framework. A pathname goes in and a plain
object comes out — no `fetch`, no `Response`, no runtime assumptions in the
core — and turning that verdict into HTTP is the server's one job. Adapters
for Connect/Express, Vite, WinterCG `fetch`, and Hono ship that last step for
you.

::: warning Early days
This is a `0.x` package, so minor releases can break its APIs; pin what you
install. The Worker behind this site runs it in production, serving
[every level of the spectrum](/guides/server-route-matching#live-on-this-site)
side by side, and the VitePress dev server runs the same mounts through the
Vite plugin.
:::

## When to use it

Use it when a server has to honour a ui-router state tree that already exists
for another reason, usually the client app's own route tables. Reusing that
tree is what makes the setup worthwhile: the server answers the same urls the
client routes, from one declaration. Each use below adds one concept and
leaves the ones before it unchanged:

1. **An honest SPA host.**
   [Real 404s](/guides/server-route-matching#real-404s-per-mount),
   redirects, and the shell for the client's routes:
   [`createServerRouter`](#quick-start), an [adapter](#adapters), and a
   `serveShell`.
2. **Server-rendered pages.** The same states' resolves and views, rendered
   with [`lit-ui-router-ssr`](/packages/lit-ui-router-ssr) on
   [`settle`](#settling-a-server-router) and
   [`prerender`](#emitting-a-static-site), which `serverRouterPlugin` runs
   after [`vite build`](/guides/prerender-with-vite).
3. **[Response states](#response-states).** A state answers with its own
   `Response` (a redirect, JSON, a badge) built from its resolves once
   `settle` lands it.
4. **Commands whose url the tree defines.**
   [Delegating states](#delegating-states) hand a url to a host handler.
   Delegate when the tree is the authority for the url: a command that shares
   params with a page, or a path `prerender` must skip.
5. **Outside HTTP.** The [verdict](#the-verdict) core has no HTTP dependency:
   a pathname goes in and a plain object comes out.

It is not for urls no state tree defines. Route those at the host, ahead of
the router: a platform route, an earlier middleware, or in Hono a route
registered before the router's catch-all.

```ts
const app = new Hono<{ Bindings: Env }>();

// No state defines /healthz, so the host answers it first.
app.get('/healthz', (c) => c.text('ok'));

app.use('*', (c, next) =>
  serverRouterHono<typeof router, { Bindings: Env }>(router, {
    serveShell: (_mount, request) => c.env.ASSETS.fetch(request),
  })(c, next),
);
```

Paths outside every mount already pass through: the fetch adapter returns
`null`, and the Hono and Connect middleware call `next()`, so the host keeps
its own fallthrough and 404 handling. A path a mount owns but no state matches
is that mount's 404, which `serveNotFound` can answer with the app's own
404 page ([real 404s, per mount](/guides/server-route-matching#real-404s-per-mount)).
A path a route matches but cannot decode gets the shell at 400
([malformed urls](#malformed-urls)).
[One request at a time](/guides/server-route-matching#one-request-at-a-time)
traces each case, and the client's side of the same miss is the
[404 state](/guides/unmatched-urls).

## What problem it solves

With [pushState URLs](/guides/location-plugins#html5-pushstate), every deep
link reaches the server, and the universal SPA fallback answers **200 with
the shell for every path** — including garbage ones. Users see the right
page because the in-router
[404 state](/guides/unmatched-urls) renders, while HTTP tells crawlers and
monitoring that everything is fine
([soft 404s](https://support.google.com/webmasters/answer/7440203)).

This package closes the gap by giving the server the same route patterns the
client matches, projected as pure data. That is **HTTP-semantics SEO** — the
status, redirect, and 404 a URL earns — and deliberately not content SEO:
the body is still the client-rendered shell. Rendering is a separate axis, and
[`lit-ui-router-ssr`](/packages/lit-ui-router-ssr) is what turns these verdicts into
prerendered html.

The [Server-Side Routing guide](/guides/server-route-matching) is the full
treatment: the six-level server-support spectrum, the routes-as-data
projection, and every level running live on this site. This page is the
package tour.

## The tiers

Capabilities are priced as separate entry points, measured min+gzip by the
package's own esbuild probe:

| Entry point                                    | Needs `@uirouter/core` at runtime?    | Cost                                      | What it answers                                                                        |
| ---------------------------------------------- | ------------------------------------- | ----------------------------------------- | -------------------------------------------------------------------------------------- |
| `ui-router-server/url-matcher`                 | no                                    | ~3.1 KiB gzip                             | does this pathname match this pattern, with which params — and the inverse, `format()` |
| `ui-router-server/redirects`                   | no                                    | ~4.8 KiB gzip                             | given routes and a redirect table, where does this pathname go                         |
| `ui-router-server` (root)                      | no; a `simulate` mount loads it       | ~8.5 KiB gzip                             | mounts in, verdicts out, in one file with no `@uirouter/core`                          |
| `ui-router-server/strategies/simulate`         | yes (optional peer)                   | +~27.8 KiB, lazy                          | what would the real router do, for a `simulate` mount                                  |
| `ui-router-server/strategies/simulate-router`  | no; it drives the routers you build   | ~4.0 KiB gzip, ~23.4 KiB with the runtime | the same, on `ui-router-runtime` (experimental)                                        |
| `ui-router-server/strategies/simulate-runtime` | no; `ui-router-runtime` instead       | ~4.0 KiB gzip, ~23.7 KiB with the runtime | the same, with the runtime router built for you (experimental)                         |
| `ui-router-server/headless`                    | yes (optional peer)                   | ~27.8 KiB gzip with core                  | a headless `@uirouter/core` router to drive yourself                                   |
| `ui-router-server/headless/runtime`            | no; `ui-router-runtime` instead       | ~2.6 KiB gzip, ~21.9 KiB with the runtime | the same, on `ui-router-runtime` (experimental)                                        |
| `ui-router-server/location`                    | yes (optional peer)                   | ~1.0 KiB gzip                             | a path-shaped in-memory location for a server-side router                              |
| `ui-router-server/location/runtime`            | no; `ui-router-runtime` instead       | ~1.6 KiB gzip, ~9.6 KiB with its plugins  | the same, for a `ui-router-runtime` router (experimental)                              |
| `ui-router-server/url-config`                  | no; it configures the router you pass | ~0.8 KiB gzip                             | one url config for the client router, the mounts, and a server render                  |
| `ui-router-server/url-pattern`                 | no                                    | ~1.3 KiB gzip                             | a state url declared in URLPattern syntax, validated when declared (experimental)      |
| `ui-router-server/url-pattern/client`          | no; it plugs into the router you pass | ~2.4 KiB gzip                             | match those urls in a client router with the platform `URLPattern`                     |
| `ui-router-server/url-pattern/server`          | no                                    | ~5.1 KiB gzip                             | match those urls in a mount, on either strategy                                        |
| `ui-router-server/prerender`                   | only for a `simulate` mount           | ~10.3 KiB gzip                            | which files and host rules does this mount table make, around your render              |
| `ui-router-server/ssr`                         | no; it drives the router you pass     | ~2.7 KiB gzip                             | land a server router, reset it between paths, hand its resolves to the client          |
| `ui-router-server/ssr/client`                  | no; it seeds the router you pass      | ~1.1 KiB gzip                             | let the client's boot transition adopt the resolves a server render drew               |

The dependency-free tiers are a standalone port of core's matching subset,
type-pinned to core's signatures and differential-tested against its output.
The simulate strategy carries `@uirouter/core` whole, behind the dynamic
import you hand `createServerRouter` as its `simulate` loader, so a config
without the loader never bundles it.

Picking one:

- **`/url-matcher`** — you already have server code and one question: does this
  path match, with which params. `urlMatcherFactory().compile(pattern)`,
  then [`exec`](https://github.com/simshanith/lit-ui-router/blob/main/packages/shared/router-url/src/url-matcher.ts),
  `format`, and `compare`.
- **`/redirects`** — pattern matching plus declarative redirect evaluation
  over a route table (`compileRoutes`, `matchRoute`, `compileRedirects`,
  `evaluateRedirects`), without mount bookkeeping. Synchronous, dependency-free.
- **root** — the default: `createServerRouter({ mounts })`, verdicts out, in
  one file without `@uirouter/core`.
  [Matcher-only routers](#matcher-only-routers).
- **`/strategies/simulate`**, for `strategy: 'simulate'` on a mount — replay
  the URL through a real headless router, so redirect rules and `otherwise()` run as
  actual rules. Without [guards](#guards-on-simulate-mounts), both strategies
  consume the same declaration data and produce identical verdicts (the
  package tests assert parity), so `strategy` is a cost knob; a simulate
  mount also runs `setup`'s hooks and the `denied` projection. A simulate
  mount's `prewarm` count builds that many routers ahead once core loads, and
  as many requests skip the build. The routers `simulate` builds register copies of the mount's declarations, so inside a
  declaration's own functions (`redirectTo`, resolves, hooks)
  `transition.to()` and `state.self` are the copy, not the app's object;
  compare states by `name`, as UI-Router code does.
  [Simulate mounts](#simulate-mounts).
- **`/strategies/simulate-router`** — the same strategy on routers your
  factory builds, such as `ui-router-runtime` ones, with no `@uirouter/core`.
  [On `ui-router-runtime`](#on-ui-router-runtime).
- **`/strategies/simulate-runtime`** — the same strategy, on `ui-router-runtime`
  routers it builds, with no `@uirouter/core`.
  [On `ui-router-runtime`](#on-ui-router-runtime).
- **`/headless`** — the building block the simulate strategy runs on:
  `createHeadlessRouter(states, config)` builds core's headless router, and
  `onceSettled(router)` waits for its transition, for a server that drives one
  itself. [`/headless/runtime`](#a-headless-router-on-ui-router-runtime) is the
  same call on `ui-router-runtime`.
- **`/location`** — you drive a real `@uirouter/core` router yourself, on the
  server, and want its `href()`s to match what the client writes: paths by
  default, for a [pushState](/guides/location-plugins#html5-pushstate) client,
  or `#` fragments under `html5Mode: false`.
  `installServerLocation(router, { url, baseHref, urlConfig, html5Mode, urlPattern })`.
  [`/location/runtime`](#a-server-location-on-ui-router-runtime) is the same
  call for a `ui-router-runtime` router.
- **`/url-config`** — the client router and the mounts should compile urls
  alike. `applyUrlConfig(router, config)` applies a mount's `config` to any
  `@uirouter/core` or `ui-router-runtime` router before its states register, and imports no server
  code, so the client bundle can take it.
- **`/ssr`** — you render pages from a server router, with any renderer, and
  need each path's transition landed before you draw it, and its resolved
  values handed to the client's boot through `/ssr/client`.
  [`settle(router, path)`](#settling-a-server-router), with `resetRouter(router)`
  before each path of a loop, then
  [`dehydrate` and `seed`](#handing-resolves-to-the-client).
- **`/prerender`** — you want the mount table written out as a static site:
  a page per shell verdict from your render, a `_redirects` line per
  redirect, and the 404 document.
  [`prerender(options)`](#emitting-a-static-site).

### Matcher-only routers

`createServerRouter` reaches `@uirouter/core` only through its `simulate`
loader. Without one, nothing the root entry imports reaches core, not even
through a dynamic `import()`, so a bundler that emits one file, the usual
shape of a Lambda or other function zip, bundles it without the optional
peer. It type-checks without the peer too.

```ts
import { createServerRouter, routesFromStates } from 'ui-router-server';

import { states } from './src/states.ts';

const router = createServerRouter({
  mounts: {
    '/': { routes: routesFromStates(states), otherwise: { state: 'notFound' } },
  },
});
```

The package's bundle test bundles the root entry, alone and with each of the
fetch, Connect, and Hono adapters, with esbuild and rolldown, and asserts one
chunk with no `@uirouter/core` in it. Lint keeps the simulate tier out of
every module they import.

### Simulate mounts

A mount with `strategy: 'simulate'` replays each path through
headless `@uirouter/core` routers. `createServerRouter` takes the strategy
through its `simulate` option, an async loader of
`ui-router-server/strategies/simulate`. The `import()` is in your code, so
only a config that simulates bundles core. A `'simulate'` mount without the
loader throws at construction, naming the fix.

```ts
import { createServerRouter, routesFromStates } from 'ui-router-server';

import { states } from './src/states.ts';

const router = createServerRouter({
  mounts: {
    '/': {
      routes: routesFromStates(states),
      strategy: 'simulate',
      otherwise: { state: 'notFound' },
    },
  },
  simulate: () => import('ui-router-server/strategies/simulate'),
});
```

The loader runs once, when the router is built, so a mount's `prewarm`
routers are ready before its first request. `prerender({ mounts })` takes the
same `simulate` option for a table it compiles.

A simulate mount builds a router for every request and never reuses one. See
[one router per request](#one-router-per-request) for why, and for what it costs.

#### On ui-router-runtime

Three entries carry the strategy. They take the same mount config, so a mount moves between them by
its loader alone:

| Entry                          | Router                                      | Use it when                                                    |
| ------------------------------ | ------------------------------------------- | -------------------------------------------------------------- |
| `/strategies/simulate`         | `@uirouter/core`                            | the client runs on core, or you have no reason to pick another |
| `/strategies/simulate-runtime` | `ui-router-runtime`, with the plugins below | the client runs on `ui-router-runtime`                         |
| `/strategies/simulate-router`  | the one your factory builds                 | you pick the plugins, or add your own                          |

The last two, the runtime strategies, import no `@uirouter/core` and are experimental. Some of their verdicts
[differ from core's](#where-the-runtime-and-core-differ).

`ui-router-server/strategies/simulate-runtime` builds
[`ui-router-runtime`](/packages/ui-router-runtime) routers itself:

```ts check
import { createServerRouter } from 'ui-router-server';

export const router = createServerRouter({
  mounts: {
    '/': {
      routes: [
        { name: 'home', url: '' },
        { name: 'legacy', url: '/legacy', redirectTo: 'home' },
      ],
      strategy: 'simulate',
    },
  },
  simulate: () => import('ui-router-server/strategies/simulate-runtime'),
});
```

It imports `ui-router-runtime`, an [optional peer](#a-server-location-on-ui-router-runtime). Without it installed, the loader's
import fails, and every `simulate` mount rejects with Node's `ERR_MODULE_NOT_FOUND`.

A mount whose router fails to build rejects its requests, in production too, with an error naming the
mount and the cause, where `/strategies/simulate` answers the shell. Other mounts keep serving. The
runtime refuses some routes core accepts, those with a param outside the url that has a function
default or a `replace` config, and a shell for every url would skip the mount's guards without a word.

`ui-router-server/strategies/simulate-router` is the same strategy on routers
you build:

```ts check
// simulate.ts
import { UIRouter } from 'ui-router-runtime';
import { installServerLocation } from 'ui-router-server/location/runtime';
import { createSimulateStrategy } from 'ui-router-server/strategies/simulate-router';

export const simulateStrategy = createSimulateStrategy(() =>
  installServerLocation(new UIRouter()),
);
```

Pass `simulate: () => import('./simulate.ts')` to `createServerRouter`. Every
mount needs the two plugins [`installServerLocation`](#a-server-location-on-ui-router-runtime)
installs, `urlRulesPlugin` and `memoryLocationPlugin`. Add what your mounts use, or the mount's
requests reject with an error naming the mount, in production too:

- `viewsPlugin` for a `trailingSlash` policy or `urlPattern`;
- `customUrlMatchersPlugin` for `urlPattern`;
- `resolvesPlugin` and `lazyLoadPlugin` for routes that declare `resolve` or
  `lazyLoad`;
- `onInvalidPlugin` for a `setup` that calls `stateService.onInvalid()`.

A router that fails to build for any other reason, such as a `setup` that
throws, rejects its mount's requests the same way, where
`/strategies/simulate` answers the shell. Other mounts keep serving.

A state your factory registers itself, or queues for its parent, is guarded as on
`@uirouter/core`, except in the cases listed under
[Where the runtime and core differ](#where-the-runtime-and-core-differ). Register one with
a `url` in the mount's `routes` or `setup` instead: on either router, every request to the
mount rejects if the factory registered it, unless it still waits for its parent.

The strategy also calls your factory once as it loads, to check it. If that
call throws, or its router lacks one of the two required plugins or was returned
before, for example to another server router, every `simulate` mount rejects with
that error, and the factory isn't called again until you build a new server
router.

On both runtime strategies a guard can read any field a route declares off the
state, as on `/strategies/simulate`: `{ to: (state) => state.requiresAuth }` and
`transition.$to().requiresAuth` both work.

A browser client on a plain runtime `UIRouter` has no such fields: there,
`state.requiresAuth` is `undefined`, and the same guard silently never applies.
They show with a location plugin from `ui-router-runtime/compat`, or once a state
builder is registered, as `UIRouterLit` from
[`lit-ui-router/runtime`](/packages/lit-ui-router#the-experimental-runtime-entry)
does. `state.data`, `state.self.<field>` and `transition.to().<field>` work
everywhere.

##### Where the runtime and core differ

Where a `ui-router-runtime` router and `@uirouter/core` would answer a request
differently, a runtime server entry matches core or refuses with a clear error. It
never serves a page that a guard on core would have stopped.

A guard that `setup` registers and that calls a method only core has is refused
that way: `state.root()`, `fqn()`, `is()` or `parameters()`, or
`transition.entering()`, `exiting()`, `retained()`, `paramsChanged()` or
`originalTransition()`. The call throws, and
[a hook that throws](#a-setup-hook-that-throws) rejects the request. See
[what replaces each core member](/packages/ui-router-runtime#what-replaces-each-core-member),
or install a `ui-router-runtime/compat` location plugin, which adds them, in a
`/strategies/simulate-router` factory.

Both runtime strategies fall short of that in these known cases, each of which
answers the plain shell where core redirects. A case about your factory is for
`/strategies/simulate-router` alone. `/strategies/simulate-runtime` builds the
router itself, with `viewsPlugin` and `resolvesPlugin`, so a case about a router
without either isn't for it:

- **A guard your factory registers that calls such a method.** Only the hooks that
  `setup` registers reject a request by throwing. Register it in `setup`.
- **A guard that tests for such a method first**, as `state.is?.('admin')` or
  `transition.entering?.()` does.
  Nothing throws: the method is `undefined`, so the guard doesn't match. Write
  `state.name === 'admin'`.
- **A guard that reads data only core keeps**: `raw`, `array`, `replace` or `config`
  on one of the state's params, a member of its `type` such as `inherit`, `equals` or
  `$asArray`, or `state.resolvables` without `resolvesPlugin`. It is `undefined`, except
  `equals` on some types. Read the route's own `state.self.params` or `state.self.resolve`, or
  what a `type` has on both: `name`, `pattern`, `is`, `encode` and `decode`.
  A `ui-router-runtime/compat` location plugin adds the params' members, except
  `config`, and of those on a `type` only `equals`.
- **A guard that compares a param's `location` with core's number.** It is a name, such as
  `'path'`. Read the route's own `state.self.params`.
- **A guard that reads a route field named `constructor`, `urlPattern` or `_initNode` off
  the state**, where the runtime keeps a member of its own. Read it from `state.self`.
- **A guard that matches on the text of a transition, its target, a param or its `type`**:
  `String(transition)`, `String(transition.targetState())`, `String(state.params.id)` or
  `String(state.params.id.type)`, or their `toString()`. Each is `[object Object]`, and the
  `constructor.name` of a `type` is `Object`. Write `transition.to().name`,
  `transition.targetState().name()`, the param's `id` or its `type.name`. A state's own
  text is its name on both.
- **A guard that tests a route field named `is`, `fqn`, `root`, `parameter` or `parameters`, read
  off the state.** Core has its method there, whatever the route declares, so `state.root` is
  truthy on core for a route with `root: false`, and for one without the field. Here it is the
  route's own value, or `undefined`, so the guard doesn't match. The other way round,
  a guard that compares it with the route's value matches here and not on core. Read
  `state.self.root`, which is the route's value on both.
- **A hook with `null` or `undefined` criteria registered after your factory returns**, on
  `ui-router-runtime` 0.10.0: one that your factory's `onStatesChanged` listener registers,
  one that its own hooks register on a mount without `setup`, or one registered through a
  copy of a method such as `transitionService.onBefore` that the factory saved. It is
  skipped, and one on `onSuccess` also leaves an unhandled rejection. Pass `{}`.
- **A hook your factory registers with a criterion of another type**, on `ui-router-runtime`
  0.10.0 to 0.10.2: `{ to: 0 }`, a `Set`, a `RegExp` or a boxed string. Core matches nothing for the
  first three, and reads a boxed string as a list of its characters. Those runtimes throw: the
  request gets the shell, and a hook on `onSuccess` or `onError` leaves an unhandled rejection,
  which ends a Node process by default. Register the hook in `setup`, where such a criterion
  matches as on core, or pass a string, an array of strings or a function.
- **A criterion object with a locked `some` of its own**, in `setup`, on `ui-router-runtime`
  0.10.0 to 0.10.2: a frozen array or array-like that has its own `some`, or one whose `some` can't be
  reconfigured and is read-only or has no getter. Matching it throws, so the mount's other guards
  are skipped too, and one on `onSuccess` or `onError` leaves an unhandled rejection, which ends a
  Node process by default. Other frozen arrays match as on core. On any version, a `Proxy` criterion
  whose `getOwnPropertyDescriptor` trap throws gets the shell too.
- **A state without a `url` that your factory registered after it added a builder** with
  `stateRegistry.decorator()`. The builder can't read an inherited, non-enumerable or
  symbol-keyed field off it, and the state keeps the fields it had, whatever changes on its
  declaration later. Register it in `routes` or `setup`, or read `state.self`.
- **A state your factory queued for its parent**, in three cases. Until it registers,
  `declaration.$$state()` gives a state without the declared fields: read the declaration.
  A `parent` you change on its declaration isn't followed: set it before you register the
  state. If `setup` installs `viewsPlugin` and a builder is in use, later changes to its
  declaration don't show: install `viewsPlugin` in your factory.
- **An `onEnter`, `onExit` or `onRetain` that `setup` assigns to the state object**, such as
  one from `stateRegistry.matcher.find()`, without `viewsPlugin`. It never runs. Assign it to
  the declaration, or use `transitionService.onEnter()`.
- **A `setup` hook that targets a `urlPattern()` value its group's regexp refuses**,
  such as `'bad'` for `:id(\d+)`. Core redirects to the mount's base. Give the target
  a value the pattern accepts
  ([#3009](https://github.com/simshanith/lit-ui-router/issues/3009)).

Install a `ui-router-runtime/compat` location plugin in a `/strategies/simulate-router`
factory, not in `setup`, which is the only place `/strategies/simulate-runtime` has for it. On
a mount whose `setup` installs one over another location:

- registering a class marked `__uiRouterState` throws, so the mount rejects its requests;
- `for…in` over a state doesn't show `$$state`, so a guard that looks for it there
  answers the plain shell.

Otherwise, `setup` hooks with a criterion that is a list, or of another type, match as on core.
Where core throws on a list, at a hole, a number or a nested array it reaches before a match, both
runtime strategies answer the shell too. Two more differences stop no
guard that core runs:

- **A criterion that changes between reads**: a list whose `length` does, or a function that
  matches only on its first call. Core reads the criteria of a hook that matches twice per event and
  the runtime once, so a guard can run here where core throws and answers the shell.
- **A criterion read back through `transitionService.getHooks()`.** An array reads and writes as
  the one you registered, but it is a view of it: not the same object, and `structuredClone`
  throws for it. Its `some` ignores a `thisArg` and visits holes. The methods of a `Set`, a `Map` or
  a `Date` throw when called on its view.

A declaration with no prototype, from `Object.create(null)`, has to stay extensible until
its state registers. If you seal one with a `url` before then, also while it is queued for
its parent, the mount rejects its requests, or answers the plain shell when the state or its
parent is lazy loaded. Core runs the guard in both cases if the declaration had a `$$state` key when
you sealed it, as one that was registered before does. Without the key core can't register it
either, and answers the shell. A guard that calls
`fqn()`, or `is()` with a name, on a state with such a declaration differs the other way: core
throws and answers the shell, where a `ui-router-runtime/compat` router redirects.

More verdicts differ, and stop no guard. The first three are for `urlPattern()` urls
(#3009 too):

- **A redirect to a `bool` path param** redirects to the url, such as `/app/bool/1`,
  where core redirects to the mount's base. Type the param `int` for one answer.
- **A `bool` path param's url in the spelling its `trailingSlash` policy refuses**,
  such as `/app/bool/1` under `always`, answers a `308` to `/app/bool/1/`, where core
  answers the shell. Type the param `int` here too.
- **A `redirectTo` or redirect rule to a value its group's regexp refuses** answers the
  shell, or a `308` if the `trailingSlash` policy refuses the spelling of the url that
  redirected. Core redirects to the mount's base. Give the target a value the pattern
  accepts.
- **A hook with a criterion set to `undefined`**, as `onBefore({ to: undefined }, guard)`
  is. No router runs it. Core throws as it looks for the hooks to run, so a request that
  starts a transition gets the shell, also where another guard redirects or the mount's
  `otherwise` state answers an unknown url. Core never reads `exiting` while no transition
  exits a state, as a request's first exits none, and an unknown url on a mount without
  `otherwise` starts no transition: those requests get the same answer on every entry.
  `/strategies/simulate-runtime` and `/strategies/simulate-router` both answer as if that
  hook weren't registered. On an `onError` hook, core's answers don't change. On an
  `onSuccess` or `onError` hook, core also leaves an unhandled rejection. Leave the key
  out to match every state.
- **A route the runtime refuses to register**, whose param outside the url has a
  function default or a `replace` config, rejects the mount's requests, where core
  answers them. Declare a constant default, or keep the mount on
  `/strategies/simulate`. In the url, `createServerRouter` throws for either one on
  every strategy.
- **A `setup` that uses what only core's router has** rejects the mount's requests too:
  installing `StickyStatesPlugin`, which a server router doesn't need, reading
  `router.urlRouter`, where `urlService` has the same rules, calling
  `router.trace.enable()`, or registering a class marked `static __uiRouterState = true`,
  unless your factory installs a compat location. Leave `StickyStatesPlugin` to the client, and register an
  instance of the class. For `router.trace`, install `tracePlugin` from `ui-router-runtime/trace` first.
- **A mount neither router builds** rejects too, where core hides the failure behind
  the shell:
  - a `setup` that throws: fix it;
  - a param of `array: 'auto'` outside the url: declare `array: true`;
  - a `setup` that calls `urlService.compile()`: call `urlMatcherFactory.compile()`;
  - a `setup` that calls what `rules.when()` returns, which is the rule: pass it to
    `rules.removeRule()`;
  - an arrow function as a plugin, as both call it with `new`: write a `function` or a
    class.

No entry awaits `setup`, so an `async` one that rejects is an unhandled rejection, not a
build failure: the mount serves with the hooks registered so far. Register every hook
before the first `await`.

[`/headless/runtime`](#a-headless-router-on-ui-router-runtime) can also enter a state that core stops:
a guard in the first three rows is skipped there. The last two stop more than core does, the
last only on `ui-router-runtime` 0.10.0 to 0.10.2:

| A guard that                                                                                | Does this there                                                                 | Write instead                                                                  |
| ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| tests for a method only core has: `state.is?.('admin')`                                     | never matches                                                                   | `state.name === 'admin'`                                                       |
| compares a route field named `constructor`, `urlPattern` or `_initNode`, read off the state | compares the runtime's own member                                               | `state.self.urlPattern`                                                        |
| matches on `String(transition)` or `transition.toString()`                                  | gets `[object Object]`                                                          | `transition.to().name`                                                         |
| calls a method only core has: `transition.entering()`                                       | [throws](#a-headless-router-on-ui-router-runtime), so no state is entered       | [what replaces it](/packages/ui-router-runtime#what-replaces-each-core-member) |
| has a criterion of another type: `{ to: 0 }`, a `Set` or a `RegExp`                         | on 0.10.0 to 0.10.2, throws, so no state is entered, where core matches nothing | a string, an array of strings or a function                                    |

A criterion set to `undefined`, such as `{ to: undefined }`, throws there as on core, so a
guard whose `to` is missing by mistake enters nothing. Leave the key out to match every state.

With `ui-router-runtime` 0.10.0 to 0.10.2, a criterion of another type on an `onSuccess` or
`onError` hook there is an unhandled rejection, which ends a Node process by default. Later
versions read one as core does on every hook, so a guard with one from the table never runs, and the
state is entered.

The `matchCriteria` of a hook that `getHooks()` returns is a read-only view there. Reading a key that
was set works, but listing keys, `in`, spreading, cloning, `JSON.stringify` and comparing it with your
object don't work as on core. A write or delete through it changes nothing, and writing a key that
was set throws in strict mode. Change the object you registered instead: it is read live.

A criteria getter whose value depends on how often it is read can give another result there, such as
entering a state core stops: core reads the criteria of a hook that matches twice per event, the
runtime once. A getter on a key the router doesn't know is never read there; core reads every key.

A route field named `is`, `fqn`, `root`, `parameter` or `parameters` is the route's own value there,
read off the state, where core's is its method. `state.self` has the route's value on both.

A param's `array`, `raw`, `replace` and `config` are `undefined` there too, and its `location` is a
name, such as `'path'`, where core's is a number. Read the route's own `state.self.params`.

##### A setup hook that throws

A hook that throws gives no answer about the request. On
`/strategies/simulate-runtime` and `/strategies/simulate-router` the request rejects with its
error, where `/strategies/simulate` answers the plain shell at `200`:

| What the hook does                                                      | `/strategies/simulate`                           | Both runtime strategies                                                 |
| ----------------------------------------------------------------------- | ------------------------------------------------ | ----------------------------------------------------------------------- |
| throws an `Error`                                                       | the shell                                        | rejects with that error                                                 |
| returns a promise that rejects with an `Error`                          | the shell                                        | rejects with that error                                                 |
| throws or rejects with anything else, such as a bare `Promise.reject()` | the shell                                        | rejects with an error naming the mount, the value as its `cause` if any |
| throws or rejects with the router's own abort, `Rejection.aborted()`    | the shell                                        | the shell                                                               |
| returns `false`, or a promise of it                                     | the shell                                        | the shell                                                               |
| returns a target, or a promise of one                                   | the guard's [answer](#guards-on-simulate-mounts) | the same                                                                |

That covers every hook that can redirect, from `onBefore` to `onFinish`, an
`onCreate` hook, and a function in any hook's criteria. What an `onSuccess` or
`onError` hook throws is ignored on both, as is an async `onCreate` hook's
rejection: nothing waits for them. A `stateService.onInvalid()` callback is no hook: when it
throws, the request gets the shell on every entry.

The rejection reaches your host: the fetch handler's promise rejects, Hono calls
`onError`, Connect calls `next(error)`, and `prerender` fails on that path. So a
hook that throws to deny a visitor gives them your server's error page. Return a
target instead.

A failed resolve or `lazyLoad` still answers the shell on both, as does a throw
from the `redirectTo` or `onEnter` of a state `setup` registers. A hook that
awaits a failing resolve and lets it reject is a hook that throws. So is one that
lets a failed navigation reject: of the router's own rejections only the abort is
an answer, and any other arrives wrapped, as the `cause`.

A hook can start a navigation of its own, with `stateService.go()`. The first of
the request's transitions to settle then decides. If it succeeded, it answers the
request, and a throw after that changes nothing. If it failed, the request
rejects with the first error thrown on any of them, a superseded one included.
When none has thrown yet, it waits for every other transition it created that
hasn't settled, one that never ran included, up to the settle timeout of 100 ms.
It gets the shell if none throws.

Some throws reject only once those 100 ms are over: one in the criteria of an
`onSuccess` or `onError` hook, and, on the target of a redirect, one in an
`onCreate` hook or in the criteria of an `onCreate` or `onBefore` hook.

Return the target rather than leave a `go()` running. Each request has
[its own router](#one-router-per-request), so a navigation that a hook leaves
running can't reach another request, but it can still change its own request's
answer, or reject it.

Four guards still fail without an error, and the request gets the shell: one that
takes longer than the settle timeout, one that redirects to a state the mount
doesn't have, guards that redirect to each other in a loop, and one that your
factory registers, not `setup`, and that throws. The first three do so on
`/strategies/simulate` too.

The settle timeout is wall-clock time from the start of the request's transition,
so time the process spends on other requests counts toward it. Under a stall, a
guard that waits on a timer or I/O can get the shell where it would have thrown
or redirected.

This is tested against the `ui-router-runtime` in the same repository and the
lowest version the peer range admits, from npm.
Both entries type-check without `@uirouter/core` installed.

#### One router per request

A hook holds the whole router, and so does any function a route or plugin
runs with it. A navigation that a hook, a `resolve`, an `onEnter` or a
`lazyLoad` leaves running on a router that a later request then uses can answer
that request with another request's redirect, or with the shell. So every
request on a simulate mount gets its own router, with or without `setup`.

`/strategies/simulate-runtime` builds that router itself, so it has none to reuse.

**Don't pool routers in the factory** you pass to `createSimulateStrategy`.
Return a new router from every call. The strategy refuses a router the factory
has returned before: a request whose build is refused rejects with an error that
says so. A refused `prewarm` build is dropped silently, and requests build their
own. Reuse wouldn't be faster, because each request registers the mount's routes
again. If part of your router is slow to build, build that part once and install
it on each new router. In a test, keep a reference to the router your factory
last built.

A router belongs to its request once the factory returns it. Changing it after
that, such as by removing its states, can change that request's answer.

If you drive routers of your own outside a simulate mount, such as in a prerender
page loop, and reuse them, `resetRouter` can't stop a navigation that is still
running. Look for:

- **A `go()` in a hook.** Return the target state instead. On a
  shared router a `go()` can reach the next navigation, even one the hook returns
  or awaits.
- **Work that touches the router after its hook has returned**, such as a promise
  nobody waits for.
- **Plugins and wrappers that add hooks or state decorators.** They hold the
  router just as your own hooks do.
- **Request or page data kept on the router.** The next navigation reads it.

Two more things to check on a simulate mount:

- **Nothing outside the router may hold it.** A subscription or an interval that
  `setup`, the factory or a plugin starts, with a closure over the router, keeps
  one more router in memory for every request. Nothing tells `setup` that a
  request is over, and a hook that releases the subscription doesn't run for a
  url that starts no transition. Subscribe once, outside `setup`, without the
  router.
- **Route declarations are read-only in hooks.** Every router is built from the
  same `routes`, so a hook that changes a state's `data`, an entry of its `params`
  or a param's default object changes later requests. Per-request data goes in
  [`locals`](#guards-on-simulate-mounts).

The cost is one router build per request, which grows with the mount's routes.
For a mount of 102 states, on Node 24:

| Router              | Time per request | Memory allocated per request |
| ------------------- | ---------------- | ---------------------------- |
| `@uirouter/core`    | 1.9 ms           | 4.1 MiB                      |
| `ui-router-runtime` | 1.0 ms           | 1.6 MiB                      |

The time is the median of three runs. The memory is the growth of the heap over
40 requests, with no garbage collection in between, divided by 40. It is garbage
once the request answers.

The second row is a router with only the two required plugins. `/strategies/simulate-runtime`
installs the [five listed for a factory](#on-ui-router-runtime) too, which takes a little more: 1.2 ms and 1.7 MiB.

With the fetch and Hono adapters, a request that isn't a navigation pays for a
build too, on a mount with a `delegate` or `response` state: its url is matched on
a new router to see whether such a state answers it. On the mount above, an image request took 1.7 ms
on `@uirouter/core` and 0.9 ms on `ui-router-runtime`. On a mount without such
states it builds nothing.

`prewarm` moves the first builds ahead of the traffic: `prewarm: 2` builds two
routers once the strategy loads, and each serves one of the first two requests.
It is not refilled, so later requests build their own. The `matcher` strategy
builds no router at all; prefer it for a mount that needs no hooks.

### Guards on simulate mounts

A simulate mount can run the client's own transition hooks. `setup(router)`
registers them on each router the mount builds, and row `data` carries what
their criteria read. That lets the client's `requiresAuth` predicate run
unchanged on the server. The host passes what it knows about the request as
`locals`, as SvelteKit and Astro do, and a hook reads them with
`locals(transition)`:

```ts
import { createServerRouter, locals } from 'ui-router-server';
import type { MountConfig } from 'ui-router-server';
import { createFetchHandler } from 'ui-router-server/fetch';

declare module 'ui-router-server' {
  interface Locals {
    authenticated: boolean;
  }
}

const app: MountConfig = {
  routes: [
    { name: 'login', url: '/login' },
    { name: 'contacts', url: '/contacts', data: { requiresAuth: true } },
  ],
  strategy: 'simulate',
  setup(router) {
    router.transitionService.onBefore(
      {
        to: (state) =>
          Boolean(
            (state?.data as { requiresAuth?: boolean } | undefined)
              ?.requiresAuth,
          ),
      },
      (transition) =>
        locals(transition)?.authenticated
          ? undefined
          : transition.router.stateService.target('login', undefined, {
              location: false,
            }),
      { priority: 10 },
    );
  },
};

const router = createServerRouter({
  mounts: { '/': app },
  simulate: () => import('ui-router-server/strategies/simulate'),
});

export const handle = createFetchHandler(router, {
  serveShell: (_mount, request) => env.ASSETS.fetch(request),
  locals: (request) => ({
    authenticated: request.headers.get('cookie')?.includes('session=') ?? false,
  }),
  vary: ['Cookie'],
});
```

A guard can read a route's own field too, such as `state.requiresAuth`. On
`/strategies/simulate-runtime` and `/strategies/simulate-router`, see
[where the runtime and core differ](#where-the-runtime-and-core-differ).

The server has none of the browser's session, so a client guard that reads one,
such as `state.requiresAuth && !session.loggedIn`, redirects every hard load of a
guarded url to login, signed-in visitors included. Have it read `locals` here, as
above.

An app can declare its state data's type once, in a file its `tsconfig.json` includes:

```ts
declare global {
  interface UIRouterAppTypes {
    data: { requiresAuth?: boolean };
  }
}

export {};
```

These hooks then read `state?.data?.requiresAuth` without the cast. Without `declare global`, a file
with an `import` or `export` declares an interface of its own, and `data` stays `unknown` with no
error. Upgrade `ui-router-server`, `ui-router-runtime` and its companion packages together: an app that
declares a type needs releases of each that read it. Nothing checks the mount's own `routes` against the
type: a row whose `data` doesn't match it still compiles.

`setup` runs in each router build, which is
[once per request](#one-router-per-request), so it registers hooks and does no
I/O.

The `locals` option on the fetch, Hono, and Connect adapters runs only for a
mount with `setup`, and only for a navigation that needs a transition: a
delegate or response url answers without calling it. It may be async, so a
session lookup belongs there rather than in a hook: a hook that waits on I/O
risks the tier's settle timeout, which degrades the request to the shell.
`router.resolve(url, { locals })` takes the same thunk.

A guard that redirects answers in one of two ways:

- **A redirect, by default.** The verdict is a redirect to the state the hook
  lands on, even with `{ location: false }`: a signed-out `/contacts` gets a
  `302` to `/login`, as SvelteKit's `redirect()` does. It's always a `302`: a
  state's `redirectStatusCode` belongs to its data `redirectTo`, and a cached
  permanent redirect would outlive a sign-in. A step that follows the source
  state's data `redirectTo` stays a data redirect with its own status, and a
  hook landing back on the requested url answers the shell. Pick this when the
  login page should own its url.
- **A 403 shell, with `denied: { state: 'login' }`.** A hook that lands on
  that state with the url unmoved answers the shell at `403`, at the
  requested url, and the client's own hook shows the login view there. Pick
  this for a static SPA that wants an honest status at the edge while its url
  stays put. `denied: { state: 'login', status: 404 }` answers `404` instead,
  to hide that the area exists at all. It needs `otherwise`, so an unknown url
  answers the same `404` shell, and a url its route cannot decode answers that
  shell too rather than `malformedUrl`'s `400`. Without `otherwise`, or with a
  `malformedUrl` that answers anything else, the mount throws at construction.

`otherwise` answers before a guard does, so an unknown path is a `404`
whether the user is signed in or not, as long as the guard's criteria don't
match the `otherwise` state. A blanket guard such as
`{ to: (state) => state.name !== 'login' }` does match it, and redirects a
signed-out unknown path like any other. A pattern redirect into a guarded
state answers as the guard does.

A [trailing-slash](#trailing-slashes) `308` answers before a guard's redirect or
`403`, which then answer at the canonical spelling;
`trailingSlash: { pages: 'never', afterGuard: true }` in the mount's `config`
answers them first instead. A `denied` `404` always answers first, so a
signed-out request for a guarded url's other spelling gets the same `404` as
an unknown url. A signed-in request gets the `308` either way.

A direct request for the login url is a page.
Delegating and response states never reach a guard; they keep their auth in
their handlers. A hook should redirect rather than return `false` or throw, since
an aborted or failed transition degrades to the plain shell; on
the [runtime strategies](#a-setup-hook-that-throws) a throw rejects the
request. A hook may be `async` and return its target state directly. Only a
target a hook returns is tracked as a guard's answer; a hook that calls `urlService.url()` or `stateService.go()`
itself isn't, so return the target, or await the navigation: one left running
can still change its own request's answer. On a mount with `setup`, a row's own
`onEnter`, `onExit`, or `onRetain` throws at construction: register state hooks
in `setup` instead.

The answer now varies by request, so name the request headers your `locals`
read in the adapter's `vary` option; the adapter can't tell which ones they
are. It merges them into `Vary` on every answer from a mount with `setup`
(shell, redirect, denied, and not-found alike) and leaves other mounts'
answers alone. For a per-user answer, set `Cache-Control: private` in
`serveShell` as well. It's HTTP semantics, not a security boundary: the
shell is public, and your data APIs still check auth. `prerender` has no
request, so it throws for a path a hook redirects or denies. Leave those paths
out of its list.
A simulate mount runs the resolves its routes declare; `routesFromStates`
drops `resolve`, so routes built from shared states declare none.

## Installation

```bash
npm install ui-router-server
```

Nothing else is required: `@uirouter/core` (only for
[`/strategies/simulate` and the `/headless` and `/location` entries](#the-tiers)),
`ui-router-runtime` (only for
[`/headless/runtime`](#a-headless-router-on-ui-router-runtime),
[`/location/runtime`](#a-server-location-on-ui-router-runtime) and
[`/strategies/simulate-runtime`](#on-ui-router-runtime)),
`hono`, and `vite` are **optional** peer
dependencies, and the remaining adapters target a host you already have.

The other entries also type-check without `@uirouter/core`.

### Single-file bundles

A bundler that emits one file inlines every dynamic `import()`. A router
without a `simulate` loader has none that reaches `@uirouter/core`, so it
bundles into one file without the optional peer. See
[matcher-only routers](#matcher-only-routers).

A router with a `'simulate'` mount on `/strategies/simulate` needs
`@uirouter/core` installed, since its loader imports it. Either bundle it or keep it out of the entry chunk:

- Leave `@uirouter/core` out of `external`. A single file then builds and
  loads, with core inside it.

- Keep code splitting, mark `@uirouter/core` external, and install it where the
  bundle runs. The loader's `import()` keeps the simulate tier in its own
  chunk, so ship the output directory rather than one file:

  ```bash
  esbuild handler.ts --bundle --splitting --format=esm --platform=node \
    --conditions=production --external:@uirouter/core --outdir=dist
  ```

  A Vite library build splits by default; list `@uirouter/core` in `external`
  and leave `inlineDynamicImports` (Vite 7) or `codeSplitting` (Vite 8) unset.

With `--platform=node`, esbuild matches the `node` export condition, which
maps to the development build; pass `--conditions=production` to bundle the
production one.

## Quick start

Routes are **data**, not state declarations — a server runtime cannot import
components:

```ts check
import type { MountConfig, RouteDeclaration } from 'ui-router-server';

const routes: RouteDeclaration[] = [
  { name: 'welcome', url: '/welcome' },
  { name: 'contacts', url: '/contacts' },
  { name: 'contacts.contact', url: '/:contactId' },
  // Url-less: structural only, but declarable as an `otherwise` projection.
  { name: 'notFound' },
];

const app: MountConfig = {
  routes,
  redirects: [{ pattern: /^\/?$/, to: 'welcome' }],
  strategy: 'matcher',
};

export const mounts: Record<string, MountConfig> = { '/app': app };
```

Urls append along each state's parent, exactly as states do in the router:
the parent is the state's `parent:`, otherwise its name minus the last dotted
segment. `contacts.contact` folds to `/contacts/:contactId`, and
`{ name: 'contactHelp', parent: 'contacts', url: '/help' }` to
`/contacts/help`.

Then compile the mounts once and resolve pathnames against them:

```ts
import { createServerRouter } from 'ui-router-server';

// Mounts validate at construction: unknown redirect targets, cycles, and a
// bad `otherwise` target throw at startup, never per-request.
const router = createServerRouter({ mounts });

// Accepts a pathname, an absolute url string, or anything with a `pathname`.
const verdict = await router.resolve('/app/contacts/3');
// → { kind: 'shell', mount: '/app' }
```

The longest matching mount base owns a pathname outright. A bare mount base
(`/app`) resolves the empty subpath, which the `/^\/?$/` rule above claims;
construction [warns in development](/guides/development-builds#server-runtimes)
for each mount other than `/` that leaves it to 404. To catch that in CI,
assert in a test that
[`diagnoseMounts(router)`](/reference/ui-router-server/index/functions/diagnoseMounts)
returns an empty array: it reports, as data and in every build, the findings
the warning prints.

### Sharing states with the client

Keep one data-only module of names, urls, and redirects. The client spreads
each entry into a state and adds its component and resolves; the server
compiles its mount from the same module, so the two never drift:

```ts check
// states.ts: data only, so vite.config.ts and a Worker can import it.
import type { StateDeclaration } from '@uirouter/core';

export const states = [
  { name: 'planets', url: '/' },
  { name: 'planet', url: '/planets/:planetId', data: { title: 'Planet' } },
  { name: 'legacy', url: '/legacy', redirectTo: 'planets' },
  { name: 'notFound' },
] as const satisfies readonly StateDeclaration[];

export const urlConfig = { strict: false } as const;
```

Keep `as const satisfies`: an array annotated `readonly StateDeclaration[]`
loses its literal names and no longer fits `routesFromStates`.

A state's `data` may be typed by a named interface, or be `unknown` (under
`exactOptionalPropertyTypes`, only as `data?: unknown`). For a row whose
`data` is an interface, a misspelt field read back off the returned routes is
`unknown`, not an error. A row handed to a mount without `routesFromStates`
needs `data` that fits `Record<string, unknown>`.

[`routesFromStates`](/reference/ui-router-server/index/functions/routesFromStates)
turns them into a mount's routes:

```ts
// vite.config.ts
import { createServerRouter, routesFromStates } from 'ui-router-server';

import { states, urlConfig } from './src/states.ts';

const router = createServerRouter({
  mounts: {
    '/': {
      routes: routesFromStates(states),
      otherwise: { state: 'notFound' },
      config: urlConfig,
    },
  },
});
```

```ts
// app.ts: the client states add what only the browser runs.
import { applyUrlConfig } from 'ui-router-server/url-config';

import { states, urlConfig } from './states.ts';

const [planets, planet, legacy, notFound] = states;

applyUrlConfig(router, urlConfig);
router.stateRegistry.register({ ...planets, component: PlanetsView });
router.stateRegistry.register({ ...planet, component: PlanetView, resolve });
router.stateRegistry.register(legacy);
router.stateRegistry.register({ ...notFound, component: NotFoundView });
router.urlService.rules.otherwise({ state: 'notFound' });
```

Each route keeps only the fields a mount reads (`name`, `parent`, `url`,
`abstract`, `params`, `redirectTo`, `redirectStatusCode`, `delegate`,
`response`, and `data`), and literal names still type the router and check the
mount's targets: a literal `redirectTo` or `redirects` rule `to` must name a url-full,
non-abstract state of the mount, and a literal `otherwise` state a url-less,
non-abstract one, or the mount fails to compile. A target widened to `string`,
as in a hoisted mount, and every target of untyped routes are left to the
construction checks. `otherwise` and the url
config stay on the mount, since they belong to the router, not a state. A
state a mount would get wrong throws at the call: a function or `TargetState`
`redirectTo`, which only the client can run.

With `@uirouter/sticky-states` or `@uirouter/dsr` in the project, load the
plugin's types before this package's. Both add fields to core's
`StateDeclaration`, and in the other order TypeScript splits the type in two.
State literals lose `sticky` (or `dsr`), and `stateRegistry.register()` loses
`response`, `delegate` and `redirectStatusCode`:

```text
'sticky' does not exist in type 'StateDeclaration'.
'response' does not exist in type '_StateDeclaration'.
```

Import the plugin's types in a file of their own, and list it under `files`,
which TypeScript reads before `include`, in each tsconfig that loads both
packages:

```ts
// src/state-types.ts: types only, so no server bundle gains the plugin
import type {} from '@uirouter/sticky-states';
```

```json
{
  "files": ["src/state-types.ts"],
  "include": ["src", "vite.config.ts"]
}
```

An import above `ui-router-server` in one module isn't enough: import sorting
can move it, and any file read earlier that imports `ui-router-server`, even
with `import type`, loads that package first. An app's own
`declare module '@uirouter/core'` splits the type the same way, and the
`files` entry covers that too. Typing the table as
`StateDeclaration & ServerStateFields` doesn't avoid the split, so keep the
entry while this package's
[deprecated augmentation](#typing-states-on-ui-router-core) remains.

An abstract state with a url prefixes its children's urls and is never
matched itself, as in core: `/mission/log` gets the shell from
`{ name: 'mission', url: '/mission', abstract: true }` and
`{ name: 'mission.log', url: '/log' }`, and `/mission` is unmatched. A
redirect or `otherwise` that targets an abstract state throws at
construction.

#### Typing states on UI-Router core

Type a table that uses `delegate`, `response` or `redirectStatusCode` as
`StateDeclaration &`
[`ServerStateFields`](/reference/ui-router-server/redirects/interfaces/ServerStateFields):

```ts check
import { UIRouter } from '@uirouter/core';
import type { StateDeclaration, Transition } from '@uirouter/core';
import type { ServerStateFields } from 'ui-router-server';

type AppState = StateDeclaration & ServerStateFields;

const states = [
  { name: 'home', url: '/' },
  { name: 'claims', url: '/claims', delegate: 'ledger' },
  { name: 'badge', url: '/badge.svg', response: true },
  { name: 'old', url: '/old', redirectTo: 'home', redirectStatusCode: 308 },
] as const satisfies readonly AppState[];

const router = new UIRouter();

for (const state of states) router.stateRegistry.register(state);

export const isResponse = (transition: Transition) =>
  (transition.to() as AppState).response === true;
```

Importing `ui-router-server` also adds the three fields to core's
`StateDeclaration` itself. That implicit augmentation is deprecated, and a later
breaking release removes it. Until then a bare `StateDeclaration` still accepts
the fields, and no compiler or editor warning marks them. Once it is removed,
`register()` rejects the fields in an object literal written in the call, so
register from the table, and reading one off `transition.to()` takes the cast.

#### Typing states on ui-router-runtime

`ui-router-runtime`'s `StateDeclaration` doesn't have `response`, `delegate` or
`redirectStatusCode`. Type a runtime app's states one of two ways:

- `as const satisfies readonly RouteDeclaration[]` for a data-only table: no
  function `redirectTo`, `resolve` or component. It fits a mount and either
  router's `stateRegistry.register()`.
- `StateDeclaration &`
  [`ServerStateFields`](/reference/ui-router-server/redirects/interfaces/ServerStateFields)
  for everything else.

```ts check
import { UIRouter } from 'ui-router-runtime';
import type { StateDeclaration, Transition } from 'ui-router-runtime';
import type { ServerStateFields } from 'ui-router-server';

type AppState = StateDeclaration & ServerStateFields;

const states = [
  { name: 'home', url: '/' },
  { name: 'badge', url: '/badge.svg', response: true },
  {
    name: 'release',
    url: '/releases/:tag',
    redirectTo: (transition) =>
      transition.params().tag === 'latest' ? 'home' : undefined,
    redirectStatusCode: 307,
  },
] as const satisfies readonly AppState[];

const router = new UIRouter();

for (const state of states) router.stateRegistry.register(state);

export const isResponse = (transition: Transition) =>
  (transition.to() as AppState).response === true;
```

With `lit-ui-router/runtime`, intersect its `LitStateDeclaration` instead, and
annotate a table that has `views`, as `const states: AppState[] = [...]`:
`register()` rejects a row with `views` from an `as const satisfies` table. An
annotated table is for the client router only. A mount and `routesFromStates`
both reject it, so a table you share with a mount stays `as const satisfies`.

The runtime's router still returns its own `StateDeclaration`, so reading one
of the fields off `transition.to()` takes the cast. `register()` also rejects
the fields in an object literal written in the call, even one that `satisfies
AppState`. Register from the table, or through a helper that checks the whole
literal: `const define = (state: AppState) => router.stateRegistry.register(state)`.
A mount takes only a data `redirectTo`, so keep a state with a function one,
such as `release`, out of its `routes`.

## The verdict

```ts
type Verdict =
  | { kind: 'shell'; mount: string; status?: number }
  | { kind: 'redirect'; mount: string; location: string; status: number }
  | {
      kind: 'delegate';
      mount: string;
      subpath: string;
      delegate: string;
      state: string;
      params: RouterParams;
    }
  | {
      kind: 'response';
      mount: string;
      subpath: string;
      state: string;
      params: RouterParams;
    }
  | { kind: 'notFound'; mount?: string };
```

`RouterParams` is an untyped bag, `{ [key: string]: any }`: the same shape as
`RawParams` in `@uirouter/core` and in `ui-router-runtime`, and assignable both
ways with either.

- **`shell`** — serve the app shell. An absent `status` means default shell
  handling, conditional 304s included; a set `status` (404 from the
  `otherwise` projection, 400 for a [malformed url](#malformed-urls), or
  403/404 from `denied`) wins outright, and the consumer must strip
  the request's validators so the asset fetch returns a body to relabel.
- **`redirect`** — `location` is the mount-joined target path and may already
  carry a query string, so preserve the request's search with the exported
  `mergeSearch(location, incoming)` rather than concatenating. A route's
  `redirectTo` names a state, never a url, so a location `createServerRouter`
  formats can only mean a path on this site: it starts with exactly one `/`,
  and a leading `//` an empty param would format collapses to one. The
  adapters answer `location` as written: a custom resolver that returns a
  `//host` or full-url location redirects there. `status` is
  `302` unless the matched state declares `redirectStatusCode`: a redirect
  table is configuration that changes with the next deploy, and browsers
  cache a permanent redirect past it. A pattern rule's redirect is `302`.
- **`delegate`** — the path matched a state that names a host handler by key
  ([delegating states](#delegating-states)); the handler answers the request.
- **`response`** — the path matched a [response state](#response-states); the
  handler bound to its name answers with a `Response`, never the shell.
- **`notFound`** — `mount` set means a mount owned the path but nothing
  matched (serve that app's 404 page); absent means no mount claimed it at
  all (not this router's problem).

A path that begins with `//` below its mount (`//about`, `/docs//about` in a
`/docs` mount) is answered from its collapsed spelling, so no state matches it
with an empty leading param: a `302` to that spelling, the redirect that
spelling itself answers, or `notFound` when it matches no route. A
non-navigation request to a response state or a delegate is matched as
written.

### Malformed urls

A path whose route matches but cannot decode it, because a param holds a
malformed percent-escape (`/contacts/100%`, `/contacts/%E0%A4%A`), names no
page the client can enter. Its verdict is the shell at 400,
`{ kind: 'shell', mount, status: 400 }`, on matcher and simulate mounts
alike: the adapters serve it as they serve the `otherwise` projection's 404,
validators stripped and no canonical `Link`, and the client boots at the
retained url to render its own error view. Routes rank as core ranks them, so
a path a more specific route matches cleanly is never decoded by a less
specific one, and a path no route matches gets `otherwise` or `notFound` as
usual. `resolve` reads the pathname alone, so a malformed declared search
param leaves the plain shell; [`settle`](#settling-a-server-router) rejects
it with an error named `MalformedUrlError`, the `URIError` its `cause`, which
`isMalformedUrlError` tells apart from other rejections.

A mount's `malformedUrl`, beside `otherwise`, answers with another verdict,
written as data without its `mount`:

```ts
const router = createServerRouter({
  mounts: {
    '/app': {
      routes,
      otherwise: { state: 'notFound' },
      // Default: { kind: 'shell', status: 400 }
      malformedUrl: { kind: 'notFound' },
    },
  },
});
```

`{ kind: 'shell', status }` serves the shell at another status,
`{ kind: 'notFound' }` reaches `serveNotFound`, and
`{ kind: 'redirect', location, status }` sends the request to `location`,
`status` 302 unless set. `location` is a site path without the `base`, which
the adapters prepend as they do for every verdict location. Unlike a mount key, it leaves
the base out: under base `/docs`, `/app/help` sends the request to
`/docs/app/help`, and `/docs/app/help` would send it to `/docs/docs/app/help`.
A full url keeps its origin and path as written. The adapters merge the
request's search into the location either way, so an off-site location
receives the request's query too. `prerender` rejects a listed path its route
cannot decode with an error named `MalformedUrlError` whatever `malformedUrl`
says, so a build never writes a page for one.

## Adapters

Four entry points turn verdicts into HTTP. Each is a thin wrapper — all the
routing intelligence stays in the verdict API.

| Entry point                | Export                    | For                                                  |
| -------------------------- | ------------------------- | ---------------------------------------------------- |
| `ui-router-server/connect` | `createConnectMiddleware` | Connect / Express middleware stacks                  |
| `ui-router-server/vite`    | `serverRouterPlugin`      | `vite dev` and `vite preview`                        |
| `ui-router-server/fetch`   | `createFetchHandler`      | WinterCG `Request` → `Response` (Workers, Deno, Bun) |
| `ui-router-server/hono`    | `serverRouterHono`        | Hono middleware                                      |

They share one contract: a verdict is either **answered** or **passed on**.
The fetch adapter returns `Response | null`; the Connect adapter either
writes or calls `next()`. Both default `shouldHandle` to the navigation
heuristic `connect-history-api-fallback` established — GET/HEAD requests
whose `Accept` includes `text/html` — so module and asset fetches pass
through untouched. Override with `() => true` when the adapter sits behind
the static layer and should judge everything.

### Serving under a base path

Every adapter takes `base`, the url path the site is served at, such as
Vite's `base`; it is `/` by default. The mount table stays at `/`: the
adapter matches each request with the base taken off, passes a request
outside the base on (`null` from fetch, `next()` from Connect and Hono), and
puts the base back on what it writes: redirect `Location`s, the canonical
`Link`, and the shell url it hands on.

```ts
createFetchHandler(router, {
  base: '/solar/',
  serveShell: (mount, request) => env.ASSETS.fetch(request),
});
// GET /solar/legacy → 302 Location: /solar/about
// GET /legacy       → null
```

A delegate or response handler gets the original request, base included.
A relative base (`./`) or a full-URL base throws at construction.

A table can name the base in its keys instead. `createServerRouter` takes
`base` too: every mount key lies under it, the router compiles the keys with
the base taken off, and it reports the base as `router.base`. The table below
resolves exactly as `{ '/': appMount }` does, and `resolve()` takes paths
under the base, as the adapters hand them over:

```ts
const MOUNT = '/solar/';
const router = createServerRouter({
  base: MOUNT,
  mounts: { [MOUNT]: appMount },
});

router.base; // '/solar/'
await router.resolve('/legacy'); // { kind: 'redirect', location: '/about', ... }
```

`prerender()`'s `pathsIncludeBase` says whether `paths` spell the base. It
defaults to whether the router declares one: a `resolver` from
`createServerRouter({ base, mounts })`, or a `mounts` table keyed by the base,
lists real urls such as `/solar/about`, while a table at `/` stripped under a
base lists base-free paths such as `/about`, so the same script deploys at any
base. The default follows that declaration, never the shape of the paths, and
an explicit value wins. When it is on, every path lies under the base, which is
taken off once, and a path outside it throws; when it is off, a path that
starts with the base is read as given. The output is the same either way, and
`result.pages`, `warnings` and `delegated` report each path as listed. Under
base `/` it changes nothing.

Each adapter's `base` defaults to `router.base`, and a different value
throws. `serverRouterPlugin` takes no `base` option: it reads Vite's resolved
`base`, and sets Vite's from `router.base` when the config leaves it unset.
When both are set and differ, the config fails.

A table keyed by the base without declaring it would see the base twice.
Under a base other than `/`, on a router with no `base`, the plugin's config,
each adapter and `prerender()` resolve the base path, and fail when the mount
that owns it already carries it:
`mount '/solar' already carries base '/solar/': declare createServerRouter({ base: '/solar/', mounts }), or key the mount '/'`.
The plugin fails at config time and `prerender()` before it writes anything;
the adapters fail each request, through `next(error)` from Connect and a
rejection from fetch and Hono.
[Prerender with Vite](/guides/prerender-with-vite#serving-under-a-base-path)
covers the build.

### fetch — the edge

A minimal Cloudflare Worker, with each mount's shell at its base and a
`404.html` under it:

```ts
import { mounts } from './mounts';
import { createServerRouter } from 'ui-router-server';
import { createFetchHandler } from 'ui-router-server/fetch';

// Module scope: the mount tables compile once per isolate.
const router = createServerRouter({ mounts });

export default {
  async fetch(request, env) {
    const handler = createFetchHandler(router, {
      // Asset IO is the one thing a runtime-neutral adapter can't default.
      // The Request arrives already rewritten to the shell path (and, for a
      // status'd shell, stripped of validators) — the host just fetches it.
      serveShell: (_mount, shellRequest) => env.ASSETS.fetch(shellRequest),
      // Mount-owned miss: that app's own 404 page, at an honest 404.
      serveNotFound: async (mount, req) => {
        // Built from the original request, so a HEAD stays a HEAD.
        const page = await env.ASSETS.fetch(
          new Request(new URL(`${mount}/404.html`, req.url), req),
        );
        return new Response(page.body, {
          status: 404,
          headers: new Headers(page.headers),
        });
      },
      // The Worker runs after the assets layer, so judge everything.
      shouldHandle: () => true,
    });

    // null is the pass-through: a path this router doesn't own.
    return (await handler(request)) ?? env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
```

The adapter owns the verdict → HTTP mechanics: status mapping, `mergeSearch`
on redirect `Location`s, stripping validators and relabelling status'd
shells, and the canonical `Link` header, which names the request's own path
with the base on and the query dropped (status-less shells only — a
status'd shell is an error page, not a page to index).

This site's Worker
([`www/lit-ui-router.dev/worker/index.ts`](https://github.com/simshanith/lit-ui-router/blob/main/www/lit-ui-router.dev/worker/index.ts))
builds on the same shape: a `shellPath` that points several pushState mounts
at one shared shell, a pass-through when a mount has no `404.html`, and
`noindex` on its teaching exhibits.

### vite — dev/prod parity

The honest-status upgrade of Vite's built-in SPA fallback: `vite dev` and
`vite preview` answer the same 302s and mount-owned 404s the production
server does, from the same mounts table. The plugin installs its middleware
in the pre position — before Vite's always-200 HTML fallback — and its
returned object is a structural subset of Vite's `Plugin`. Vite (7 or 8) is an
optional peer the plugin imports only for its build step, which
[prerenders the built app](#after-vite-build).

In this example each mount's HTML entry is built to `<mount>.html`:

```ts
import { createServerRouter } from 'ui-router-server';
import { serverRouterPlugin } from 'ui-router-server/vite';
import { defineConfig } from 'vite';

const router = createServerRouter({ mounts });

export default defineConfig({
  plugins: [
    serverRouterPlugin(router, {
      // Where each mount's HTML entry lives, when it isn't the base.
      shellPath: (mount) => `${mount}.html`,
    }),
  ],
});
```

This site's dev server runs the plugin with its own `shellPath` table and a
`serveNotFound` that serves each mount's 404 page
([`www/lit-ui-router.dev/.vitepress/vite.config.ts`](https://github.com/simshanith/lit-ui-router/blob/main/www/lit-ui-router.dev/.vitepress/vite.config.ts)).

### connect — Node servers

`createConnectMiddleware(router, options)` returns a plain
`(req, res, next)` middleware. Mount it **before** the static layer: the
default `serveShell` rewrites `req.url` to the mount base and `next()`s into
whatever serves your HTML.

```ts
import express from 'express';
import { createServerRouter } from 'ui-router-server';
import { createConnectMiddleware } from 'ui-router-server/connect';

const app = express();
app.use(createConnectMiddleware(createServerRouter({ mounts })));
app.use(express.static('dist'));
```

The request/response types are structural subsets of `http.IncomingMessage`
and `http.ServerResponse`, so Node, Express, and Connect objects all fit
without the package depending on Node types.

Connect can't call [delegate handlers](#delegating-states), so
`createConnectMiddleware` throws at construction for a router whose states
name delegate keys. Pass `delegates: 'next'` to pass navigations that match a
delegating state to the downstream stack, and serve those states there.
[Response states](#response-states) work the same way: it throws for a router
that declares them unless you pass `responses: 'next'`, and answer them
downstream.

### hono

`serverRouterHono` wraps the fetch handler in Hono's continuation: a verdict
`Response` is returned, anything else `next()`s. Mount it before the
static layer. `hono` is a **type-only** optional peer — the import is erased
at build, so the bundle never requires it.

```ts
import { Hono } from 'hono';
import { createServerRouter } from 'ui-router-server';
import { serverRouterHono } from 'ui-router-server/hono';

const router = createServerRouter({ mounts });
const app = new Hono<{ Bindings: Env }>();

app.use('*', (c, next) =>
  serverRouterHono<typeof router, { Bindings: Env }>(router, {
    serveShell: (_mount, request) => c.env.ASSETS.fetch(request),
  })(c, next),
);
```

### Delegating states

A state with a `delegate` key hands its url to a host handler: a command
endpoint, a form POST, a JSON feed. The tree carries only the key, so the
client and the server can share it. The fetch and Hono adapters map keys to
fetch-shaped handlers in their `delegates` option. A delegate receives
exactly the host's handler arguments: `(request, env, ctx)` on Workers,
`(request, c.env, c.executionCtx)` behind `serverRouterHono`, and Connect's
own `(req, res, next)` downstream, so a Hono app's `fetch` or a Worker handler
fits bare. Wrap or bind a handler whose extra parameters are optional, so a
host argument such as `ctx` never lands in one:

```ts
import { env } from 'cloudflare:workers';
import { Hono } from 'hono';
import { createServerRouter } from 'ui-router-server';
import { createFetchHandler, delegateContext } from 'ui-router-server/fetch';

const routes = [
  { name: 'home', url: '' },
  { name: 'claims', url: '/claims/{id}', delegate: 'ledger' },
] as const;

const router = createServerRouter({ mounts: { '/app': { routes } } });

// The delegate gets the original request, '/app' prefix included.
const ledger = new Hono<{ Bindings: Env }>().basePath('/app');

ledger.post('/claims/:id', async (c) => {
  const { params } = delegateContext(c.req.raw, 'ledger', router);
  await c.env.CLAIMS.send({ id: params.id, claim: await c.req.json() });
  return c.body(null, 202);
});

const handler = createFetchHandler(router, {
  serveShell: (_mount, shellRequest) => env.ASSETS.fetch(shellRequest),
  delegates: { ledger: ledger.fetch },
});

export default {
  async fetch(request, env, ctx) {
    // env and ctx reach ledger.fetch untouched.
    return (await handler(request, env, ctx)) ?? env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
```

`serverRouterHono` forwards `c.env` and `c.executionCtx` after the request,
so `delegates: { ledger: ledger.fetch }` works behind the middleware too, and
`ui-router-server/hono` re-exports `delegateContext`.

A request of any method and any `Accept` that matches a delegating state goes
to its handler. The handler gets the original Request object, body unread and
url unchanged, which is what keeps `delegateContext` working; its `Response`
goes out untouched. Unlike Hono's `mount()` (`app.mount()` in Hono 4), nothing
strips the mount base, so route on the context's `subpath`, give the delegate
the mount base
(`basePath('/app')` above), or put delegating states on the `/` mount.
Requests that match no delegating state keep the navigation contract above.

`delegateContext(request, key, router?)` returns
`{ mount, subpath, delegate, state, params }` for the match. `subpath` is the
pathname within the mount (`''` at the bare base). `params` holds what the
pathname alone resolves: search params keep their declared defaults, so read
the query from the request. It throws when the request wasn't delegated, was
delegated to a different key, or came through a router other than the one
passed. The context is keyed by the Request object, so a `request.clone()` or
a `new Request(request)` has none: read it from the request the handler
received (`c.req.raw` in Hono).

- A delegating state needs a url and no `redirectTo`, and its children don't
  inherit the key. A `redirectTo` or redirect rule that targets a delegating
  state is rejected too, since redirects answer navigations only and a POST
  would never reach the handler. `createServerRouter` throws for each.
- A redirect rule whose pattern also matches a delegating url is ordered as
  the tier orders any rule against a state: `matcher` mounts evaluate rules
  first and redirect, while `simulate` mounts follow core's rule sort, where
  an equally specific state url wins. Keep rule patterns off delegating urls.
- `createFetchHandler` throws at construction when the router names a key
  that `delegates` doesn't map. Extra keys in `delegates` are allowed.
- A handler that throws rejects the adapter's promise, so the host's own error
  handling answers it.
- Requests outside `shouldHandle` only match urls: they never run a
  transition, even on a `simulate` mount. When the router names no delegate
  keys they pass as `null` without matching.
- A delegating state never runs a transition, so its resolves don't run
  either.
- The Connect adapter throws for delegate keys unless `delegates: 'next'`,
  as its section above describes.

A static build leaves delegated paths to the server: `prerender()` lists them
in `result.delegated`, in the form `paths` listed them. With a table keyed by
the base, `paths` are real urls by default
([serving under a base path](#serving-under-a-base-path)), so `delegated` goes
straight into Cloudflare's `assets.run_worker_first`. With a table at `/`
stripped under a base, `paths` and `delegated` are base-free, and the deploy
step adds the base.

#### Typing delegates

Declare `routes` `as const` and the router's type carries its state names
and delegate keys: `delegates` must then map every key the routes name, a
missing key is a compile error, and `delegateContext(request, key, router)`
narrows `state` to the states that name `key`. Each router is typed on its
own, so two routers in one program can name different keys. Untyped routes
keep `string` keys and states and untyped `RouterParams`.

The router's type is `createFetchHandler`'s first type parameter and the
host's arguments its second, so the key check holds however the arguments
are given: inferred from the handlers, written out as
`createFetchHandler<typeof router, [env: Env]>`, or annotated on the result
as `const handler: FetchHandler<[env: Env]> = createFetchHandler(…)`.
`serverRouterHono<typeof router, AppEnv>` takes them in the same order.

`params` reads the `DelegateSeam` interface that `ui-router-server/fetch`
exports empty. A typed state registry augments it with a `params` member
indexed by state name, and `DelegateParams<N>` returns that entry, or
`RouterParams` for a state it doesn't name.

A client tree that carries the key is typed as
`StateDeclaration & ServerStateFields`
([typing states](#typing-states-on-ui-router-core)). The `delegate?: string` that
importing `ui-router-server` adds to `@uirouter/core`'s own `StateDeclaration` is
deprecated.

### Response states

A state marked `response: true` answers with a `Response` built from its
resolves (a redirect, JSON, a badge) instead of a page. The tree carries only
the marker; the host binds a handler to the state's name, so client bundles
never import server code. Its verdict is `response`, decided by url matching
alone with no transition, so a host can tell it from a page before rendering
anything, for example to skip a trailing-slash redirect it gives pages.

```ts check
import type { ResponseHandlers } from 'ui-router-server/ssr';

const routes = [
  { name: 'home', url: '' },
  { name: 'badge', url: '/{pkg}/badge.svg', response: true },
] as const;

const responses = {
  badge: ({ resolves }) =>
    new Response(resolves.svg, {
      headers: { 'Content-Type': 'image/svg+xml' },
    }),
} satisfies ResponseHandlers<
  (typeof routes)[number],
  { badge: { svg: string } }
>;
```

A handler receives `{ resolves, request }`: the values the state's
transition landed with, inherited ones included, and the request it answers.
`ResponseHandlers` requires a handler for exactly the states the routes mark,
and its second parameter types each handler's resolves by state name.

- A response state needs a url and no `redirectTo`, can't also delegate, and
  its children don't inherit the marker. `createServerRouter` throws for each,
  and `as const` routes make a row with both markers a compile error. A
  redirect may target a response state. A url whose pattern is sometimes a
  page and sometimes a redirect needs a `redirectTo` function instead:
  [which decides when](/packages/lit-ui-router-ssr#page-response-state-or-redirect-which-decides-when).
- The fetch and Hono adapters pass a GET or HEAD of any `Accept` that matches
  a response state to `serveResponse(verdict, request, ...args)`, so an
  `<img>` reaches its badge, and answer other methods with a 405.
  [`lit-ui-router-ssr`](/packages/lit-ui-router-ssr#response-states)'s `responder` settles
  the state there and runs its handler; the `Response` goes out untouched. A typed router that declares response states requires
  `serveResponse` at compile time, and construction throws without it.
- The Connect adapter throws for response states unless `responses: 'next'`.
- A client tree that carries the marker is typed as
  `StateDeclaration & ServerStateFields`, on
  [`@uirouter/core`](#typing-states-on-ui-router-core) and on
  [`ui-router-runtime`](#typing-states-on-ui-router-runtime). The
  `response?: true` on core's own `StateDeclaration` is deprecated, as are
  `delegate` and `redirectStatusCode` there.

## Server-side hrefs

`installServerLocation` puts a real `@uirouter/core` router on an in-memory
location whose url shape you pick, so the links a server render emits match
the ones the client writes. It is path-shaped by default, for a
[pushState](/guides/location-plugins#html5-pushstate) client, and builds
`/sheet/7B`; core's own `memoryLocationPlugin` is fixed at `html5Mode()`
`false` and builds `#/sheet/7B`.

```ts
import { servicesPlugin, UIRouter } from '@uirouter/core';
import { installServerLocation } from 'ui-router-server/location';

const { pathname, search } = new URL(request.url);
const router = new UIRouter();
router.plugin(servicesPlugin);
installServerLocation(router, {
  url: pathname + search,
  baseHref: '/app/',
  urlConfig: { strict: false },
});
states.forEach((state) => router.stateRegistry.register({ ...state }));
```

Register a copy of each declaration, or build them in a function that runs per
request: core stamps the object it registers with a `$$state` pointer to that
router's state, so a declaration shared by concurrent routers points at
whichever registered last. `createHeadlessRouter` and simulate mounts copy
their declarations already.

`baseHref` is the mount prefix: it is added to every href, and `url` is
passed without it, exactly as a `<base href>` client matches. End `baseHref` with a `/`: as in
a `<base href>`, what follows the last one is dropped, so `/app` adds nothing. `urlConfig`
takes the same object as a mount's `config` and goes through
[`applyUrlConfig`](/reference/ui-router-server/url-config/functions/applyUrlConfig)
first, so it throws, leaving the router as it was, if a state's url already
compiled. For a
[hash-location](/guides/location-plugins#hash-urls) client, pass
`html5Mode: false` and the same router builds `#/sheet/7B`. The plugin itself
is exported as `serverLocationPlugin` — `router.plugin(serverLocationPlugin,
{ html5Mode: false })` — and its config as `ServerLocationConfig`, for a
router that installs its own plugins. Mounts on `/strategies/simulate` run on
the same location; those on `/strategies/simulate-runtime` run on `ui-router-runtime`'s
`memoryLocationPlugin`, and those on `/strategies/simulate-router` on the one your
factory installs.

### A server location on ui-router-runtime

For a [`ui-router-runtime`](/packages/ui-router-runtime) router, `UIRouterLit` from
`lit-ui-router/runtime` included, import `installServerLocation` from
`ui-router-server/location/runtime`. It takes the same options and loads no `@uirouter/core`:

```ts check
import { UIRouter } from 'ui-router-runtime';
import { installServerLocation } from 'ui-router-server/location/runtime';

const router = installServerLocation(new UIRouter(), {
  url: '/sheet/7B',
  baseHref: '/app/',
  urlConfig: { strict: false },
});
router.stateRegistry.register({ name: 'sheet', url: '/sheet/:num' });
router.stateService.href('sheet', { num: '7B' }); // '/app/sheet/7B'
```

It installs the runtime's `urlRulesPlugin`, unless the router has it, and `memoryLocationPlugin`,
and returns the router typed with both, so `router.urlService.rules` needs no `!`. Install what
else the options need before the call, or it throws, naming each missing plugin and changing
nothing:

- `viewsPlugin` from `ui-router-runtime/views`, for a `trailingSlash` policy or `urlPattern`;
  `UIRouterLit` has it already;
- `customUrlMatchersPlugin` from `ui-router-runtime/custom-url-matchers`, for `urlPattern`.

```ts check
import { UIRouter } from 'ui-router-runtime';
import { customUrlMatchersPlugin } from 'ui-router-runtime/custom-url-matchers';
import { viewsPlugin } from 'ui-router-runtime/views';
import { installServerLocation } from 'ui-router-server/location/runtime';
import { urlPattern } from 'ui-router-server/url-pattern';
import { urlPatternPlugin } from 'ui-router-server/url-pattern/client';

const router = new UIRouter();
router.plugin(viewsPlugin);
router.plugin(customUrlMatchersPlugin);
installServerLocation(router, {
  url: '/users/42/',
  urlConfig: { strict: false, trailingSlash: { pages: 'always' } },
  urlPattern: { plugin: urlPatternPlugin },
});
router.stateRegistry.register({ name: 'user', url: urlPattern('/users/:id') });
router.stateService.href('user', { id: '42' }); // '/users/42/'
```

`urlPattern` also takes `urlPatternCompiler`, as on core; the plugin alone leaves the server
compiler out of a bundle.

States that declare `resolve` need `resolvesPlugin`, which their registration asks for.

`ui-router-runtime` is an optional peer, and its range covers one runtime minor. An app that has
another minor installed gets an `ERESOLVE` error from npm and a warning from pnpm, whether or not
it imports this entry or `/strategies/simulate-runtime`, so upgrade the two packages together. An app without the runtime needs
nothing; importing the entry there fails with Node's `ERR_MODULE_NOT_FOUND`.

## A headless router on ui-router-runtime

`createHeadlessRouter` from `ui-router-server/headless/runtime` takes the arguments of the one in
`ui-router-server/headless`, and builds a `ui-router-runtime` router instead. It loads no
`@uirouter/core`, and is experimental:

```ts check
import type { StateDeclaration } from 'ui-router-runtime';
import {
  createHeadlessRouter,
  onceSettled,
} from 'ui-router-server/headless/runtime';
import { urlPattern } from 'ui-router-server/url-pattern';
import { urlPatternCompiler } from 'ui-router-server/url-pattern/server';

const states: StateDeclaration[] = [
  { name: 'user', url: urlPattern('/users/:id') },
  {
    name: 'me',
    url: '/me',
    redirectTo: { state: 'user', params: { id: '42' } },
  },
];

export async function landOn(url: string): Promise<string | undefined> {
  const router = createHeadlessRouter(
    states,
    { strict: false, trailingSlash: { pages: 'always' } },
    { urlPattern: urlPatternCompiler },
  );

  const settled = onceSettled(router);
  router.urlService.url(url);
  router.urlService.sync();

  return (await settled) ? router.urlService.url() : undefined;
}

await landOn('/me'); // '/users/42/'
```

Each call registers copies of the declarations, so one array can back many routers at once. The
copies share each state's `data` and `params`, so don't change those in a hook. Build a router for
each request, as [simulate mounts do](#one-router-per-request).

There are no plugins to install first. The router has:

| Plugin                                   | For                                                                  |
| ---------------------------------------- | -------------------------------------------------------------------- |
| `urlRulesPlugin`, `memoryLocationPlugin` | state urls, `href()`, and `when()` and `otherwise()` rules           |
| `viewsPlugin`                            | states' `views`, and the `decorator()` a `trailingSlash` policy uses |
| `customUrlMatchersPlugin`                | `urlPattern()` urls                                                  |
| `resolvesPlugin`                         | states' `resolve`, and `transition.injector()`                       |
| `lazyLoadPlugin`                         | states' `lazyLoad`, and future states (`name.**`)                    |
| `onInvalidPlugin`                        | `stateService.onInvalid()`                                           |

The exported `HeadlessRouter` type is the router with all of them typed in, so
`router.urlService.rules` needs no `!`. `tracePlugin` is left to you: `router.trace` is `undefined`
until you install it. To set a `baseHref` or hash urls, pass the router to
[`installServerLocation`](#a-server-location-on-ui-router-runtime).

The same states and urls give the same result as on core, except:

- **Param configs:** a function default, such as `params: { since: () => Date.now() }`, or a
  `replace` config throws as the state registers. In production the error is a code and the param's
  name: `UIR37` for a function default and `UIR36` for `replace` on a param in the url, and `UIR19`
  for either on any other param. Give the param a static default, such as `null`, and compute or map
  the value where you read it. Importing
  `ui-router-runtime/compat` lifts this only for params that aren't in the url.
- **Urls that can't be built:** entering a state whose url can't be formatted leaves the url as it
  was. Core writes an empty one.
- **`urlPattern()` params:** a `bool` path param works, where core's `href()` is `null` and its url
  opens no state ([#3009](https://github.com/simshanith/lit-ui-router/issues/3009)).
- **`router.urlRouter`:** there is none; use `router.urlService`.

A guard can read a route's own fields off the state, as on core:
`{ to: (state) => state.requiresAuth }` works. A few reads skip a guard here:
[where the runtime and core differ](#where-the-runtime-and-core-differ) has them, each with what to
write instead.

Before `onSuccess`, a guard that calls a method the runtime leaves out keeps the state from being
entered:

- `Transition` has no `entering()`, `exiting()`, `retained()`, `paramsChanged()`, `dynamic()`,
  `is()` or `originalTransition()`. `StateObject` has no `is()`, `fqn()`, `root()`, `parameter()` or
  `parameters()`. [What replaces each one](/packages/ui-router-runtime#what-replaces-each-core-member), or import
  `ui-router-runtime/compat`, which adds them back.
- In a hook from `onBefore` to `onFinish`, the call throws a `TypeError` that rejects the
  transition: no state is entered, `onceSettled` resolves `false`, and nothing is logged.
- In an `onBefore` criterion, or an `onCreate` hook or criterion, no state is entered either. On the
  url's first transition `router.urlService.sync()` throws the error, and `onceSettled` stays
  pending. After a `redirectTo` or a lazy load, `sync()` has already returned, and `onceSettled`
  rejects with the error.
- `onSuccess` is too late to guard. A hook that throws there leaves the state entered. A criterion
  that throws there is an unhandled rejection, which ends a Node process by default, and
  `onceSettled` never settles.
- An `onError` criterion that throws is an unhandled rejection too. If an error failed the
  transition, such as one a hook threw, `onceSettled` rejects with it, where core's never settles. If
  a hook aborted the transition, `onceSettled` never settles on either.

Any other error thrown in these places does the same. Core differs in one: its `onceSettled` stays
pending after a redirect or a lazy load too. A `redirectTo` that names no state also rejects here, and
stays pending on core.

`state.data`, `state.self.<field>` and `transition.to().<field>` read the same on both routers, and
in the browser, where a client on `ui-router-runtime` [may need more](#on-ui-router-runtime) for
`state.<field>`.

As on core, `createHeadlessRouter` silences the router's error handler, so an error a hook throws
isn't logged. While you move an app over, call
`router.stateService.defaultErrorHandler(console.error)` on the router it returns.

Two types change with the import:

- **State arrays:** import `StateDeclaration` from `ui-router-runtime`. An array typed with core's
  `StateDeclaration` doesn't compile here.
- **Server fields:** `redirectStatusCode`, `response` and `delegate` aren't on the runtime's
  `StateDeclaration`, so a state written with one in the array passed in doesn't compile. Type the
  array as `(StateDeclaration & ServerStateFields)[]`, or see
  [Typing states on ui-router-runtime](#typing-states-on-ui-router-runtime) for a table a mount
  shares.

## Trailing slashes

A static host decides whether a page lives at `/releases/lit/` or `/releases/lit`, and the pages a
server renders should follow it. Name that spelling once, in the `config` the mount and the client
router share, and leave the slash out of the route table:

```ts check
import type { RouterUrlConfig } from 'ui-router-server/url-config';

export const urlConfig = {
  strict: false,
  trailingSlash: { pages: 'always' },
} satisfies RouterUrlConfig;
```

| Kind of state                        | Key         | Default          |
| ------------------------------------ | ----------- | ---------------- |
| A page: neither of the others        | `pages`     | `'as-requested'` |
| A [response state](#response-states) | `responses` | `'as-requested'` |
| A [delegate](#delegating-states)     | —           | `'as-requested'` |

Each key takes `'always'`, `'never'` or `'as-requested'`. On a mount with
[guards](#guards-on-simulate-mounts), `afterGuard: true` answers a guard
before the `308`.

- **Matching:** a navigation that matches a state in the other spelling verdicts as a `308`
  redirect to the canonical one, on both strategies, so a shell's canonical `Link` names that
  spelling. A data `redirectTo` lands in its target's canonical spelling in one hop. A non-navigation request to a response state or a delegate is
  answered at either spelling.
- **Formatting:** [`applyUrlConfig`](/reference/ui-router-server/url-config/functions/applyUrlConfig)
  installs a `stateRegistry` url decorator, so `href()`, `ui-sref` and the urls a transition
  pushes come out canonical, on the client and on a server router built with
  `installServerLocation(router, { urlConfig })`. A `ui-router-runtime` router needs
  [`viewsPlugin`](#a-server-location-on-ui-router-runtime) for it.
- **Composition:** the slash is added when a url is formatted, never spelled in a pattern, so a
  child url appends to its parent's without a `//`.
- **Static sites:** [`prerender`](#emitting-a-static-site) writes each page or response state at
  the path listed and a `308` line from the other spelling, the redirect the server answers.

The policy needs `strict: false`, so both spellings match before it picks one;
`createServerRouter`, `compileRedirects` and `applyUrlConfig` throw without it. On Cloudflare,
match the static assets' `html_handling`: `force-trailing-slash` is `{ pages: 'always' }`,
`drop-trailing-slash` is `{ pages: 'never' }`, and `none` is the default.

## URLPattern urls

::: warning Experimental
The three `url-pattern` entries can change in a minor release.
:::

A state can declare its url in [URLPattern](https://developer.mozilla.org/en-US/docs/Web/API/URL_Pattern_API)
pathname syntax. The client router and both server strategies then match it with the platform's
`URLPattern`, so one engine decides on both sides and a server verdict can't drift from what the
client renders. For a walkthrough of declaring states and wiring both sides, see
[URLPattern URLs](/guides/url-pattern). The work is split over three entries, and a bundle carries only the ones it
imports:

| Entry point                           | For                 | What it holds                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------------------- | ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ui-router-server/url-pattern`        | the shared states   | [`urlPattern(input, { query })`](/reference/ui-router-server/url-pattern/functions/urlPattern) declares a url, validated when declared; [`urlPatternOf(url)`](/reference/ui-router-server/url-pattern/functions/urlPatternOf) reads it back                                                                                                                            |
| `ui-router-server/url-pattern/client` | the client router   | [`urlPatternPlugin`](/reference/ui-router-server/url-pattern/client/functions/urlPatternPlugin), a plugin for a `@uirouter/core` or `ui-router-runtime` router                                                                                                                                                                                                         |
| `ui-router-server/url-pattern/server` | the server's mounts | [`urlPatternCompiler`](/reference/ui-router-server/url-pattern/server/variables/urlPatternCompiler), for a mount's `urlPattern` option and a page router's `installServerLocation`; [`urlPatternMatcherCompiler`](/reference/ui-router-server/url-pattern/server/variables/urlPatternMatcherCompiler), the same without the client plugin, for `'matcher'` mounts only |

```ts check
// states.ts: data only, shared by the client and the server
import type { StateDeclaration } from '@uirouter/core';
import { urlPattern } from 'ui-router-server/url-pattern';

export const states = [
  { name: 'users', url: urlPattern('/users', { query: ['sort'] }) },
  {
    name: 'users.detail',
    url: urlPattern('/:id'),
    params: { id: { type: 'int' } },
  },
  { name: 'codes', url: urlPattern('/codes/:code([a-z]{3})') },
] satisfies StateDeclaration[];
```

```ts check
// client: the plugin goes on before the states register
import { UIRouter } from '@uirouter/core';
import { urlPattern } from 'ui-router-server/url-pattern';
import { urlPatternPlugin } from 'ui-router-server/url-pattern/client';

const router = new UIRouter();
router.plugin(urlPatternPlugin);
router.stateRegistry.register({ name: 'user', url: urlPattern('/users/:id') });
```

The plugin takes a `ui-router-runtime` router too. It reads `stateRegistry.decorator()`, which `viewsPlugin` supplies,
and the param factory, which `customUrlMatchersPlugin` from `ui-router-runtime/custom-url-matchers` supplies (each of
`ui-router-runtime/compat`'s location plugins installs it), so install both first. `customUrlMatchersPlugin` first ships in `ui-router-runtime` 0.7.0. Without `viewsPlugin` it throws as
it installs; without the param factory it throws as a `urlPattern()` state registers, and either message names the
plugin to install. It imports neither router, and its types name only the members it reads, so a runtime app's bundle
and type-check stay free of `@uirouter/core`.

```ts check
// client, on ui-router-runtime: views and custom url matchers first
import { UIRouter } from 'ui-router-runtime';
import { customUrlMatchersPlugin } from 'ui-router-runtime/custom-url-matchers';
import { pushStateLocationPlugin } from 'ui-router-runtime/location/push-state';
import { viewsPlugin } from 'ui-router-runtime/views';
import { urlPattern } from 'ui-router-server/url-pattern';
import { urlPatternPlugin } from 'ui-router-server/url-pattern/client';

const router = new UIRouter();
router.plugin(pushStateLocationPlugin);
router.plugin(viewsPlugin);
router.plugin(customUrlMatchersPlugin);
router.plugin(urlPatternPlugin);
router.stateRegistry.register({ name: 'user', url: urlPattern('/users/:id') });
```

```ts check
// server: the mount names the compiler, on either strategy
import { createServerRouter } from 'ui-router-server';
import { urlPattern } from 'ui-router-server/url-pattern';
import { urlPatternCompiler } from 'ui-router-server/url-pattern/server';

const server = createServerRouter({
  mounts: {
    '/': {
      routes: [{ name: 'user', url: urlPattern('/users/:id') }],
      urlPattern: urlPatternCompiler,
    },
  },
});
```

```ts check
// server render: the page router takes the same compiler
import { servicesPlugin, UIRouter } from '@uirouter/core';
import { installServerLocation } from 'ui-router-server/location';
import { urlPattern } from 'ui-router-server/url-pattern';
import { urlPatternCompiler } from 'ui-router-server/url-pattern/server';

const router = new UIRouter();
router.plugin(servicesPlugin);
installServerLocation(router, {
  url: '/users/42/',
  urlConfig: { strict: false, trailingSlash: { pages: 'always' } },
  urlPattern: urlPatternCompiler,
});
router.stateRegistry.register({ name: 'user', url: urlPattern('/users/:id') });
```

On a `ui-router-runtime` router, [install the plugins it needs first](#a-server-location-on-ui-router-runtime).

In the example below, one table holds a redirect and a param typed `int`. A server answers each
url and the client router renders it. The page prints the status the server's fetch handler
answers beside the state the client matched: `/planets/3` is a 200 and the number `3`,
`/solar-system` a 302, and `/planets/abc` a 404 that the client also matches to no state. Its
[source](https://github.com/simshanith/lit-ui-router/tree/main/examples/urlpattern-shared-routes)
runs the same server router in `vite dev`.

<LiveExample name="urlpattern-shared-routes" />

The compiler also goes to `compileRoutes(routes, config, { urlPattern })`, a `RedirectTable`, and
a server render's page router through
[`installServerLocation(router, { urlPattern })`](/reference/ui-router-server/location/variables/installServerLocation),
which applies its plugin before the `urlConfig`.
A mount that declares a `urlPattern()` url without it throws at construction, and a table of
string urls loads no URLPattern code.

A `urlPattern()` url is typed `string` but is a frozen `{ pathname, query }` object at runtime.
Coerced to a string, as in an error message, it reads `urlPattern(/users/:id?sort)`. That text is
deliberately not a url: a string url built from it never matches the paths it reads as. Declare a
child with its own `urlPattern()` instead of concatenating.

The plugin imports only types from `@uirouter/core`, so it works with any framework built on it.
Apply it before the first `urlPattern()` state registers, or core rejects that url. Applying it
again to the same router returns the plugin already applied, so each module that registers such
states can apply it.

- **Subset:** what can also be formatted back into a url, since `URLPattern` only matches: literal
  text, `:name` groups and `:name(regexp)` groups, in `pathname` only. `urlPattern()` throws for a
  wildcard (`*`), an unnamed or `{}` group, a `?`, `*` or `+` modifier, a literal `.` or `..`
  segment, a literal `\`, and any other component.
- **Canonical paths:** `URLPattern` rewrites a path before matching it: it resolves dot segments
  and percent-encodes characters such as a space. A path it would rewrite doesn't match, as it
  doesn't match a string url, so the scan, the trie and the client agree on `/users/../about`. A
  path with a raw `\` doesn't match either.
- **Params:** a group's string goes through the state's declared param, so
  `params: { id: { type: 'int' } }` matches `/users/42` as `42` and doesn't match `/users/abc` or
  `/users/4.2` ([typed groups](#typed-groups)). A
  group takes a regexp or a declared `type`, not both, and no default or array mode. Query params
  are declared by name and keep core's types, defaults and squash. Each param takes its config from
  the `params` of the state whose url declares it, as a string url's does.
- **Nesting:** a child `urlPattern()` url joins its parent's pathname, an abstract parent's
  included. A chain can't mix it with string urls, in either direction; a table can hold both kinds
  side by side. A future state (`name.**`) keeps a string url, which core widens with a wildcard;
  the states it loads can use `urlPattern()`.
- **Formatting:** `href()` and a redirect's target are built from the declared groups, then run
  through the engine: they come out in the spelling it matches (`/café` as `/caf%C3%A9`), or
  `null` for values the pattern rejects. Apply the
  plugin before `applyUrlConfig`, so a [trailing-slash policy](#trailing-slashes) formats these
  urls too; applied after one, the plugin throws when it builds a url the policy respells.
- **Compiled routes:** [`execRoute(route, path)`](/reference/ui-router-server/redirects/functions/execRoute)
  and [`formatRoute(route, params)`](/reference/ui-router-server/redirects/functions/formatRoute)
  match and format a compiled route of either kind.
- **Route trie:** `routeTrie` expresses a URLPattern route unless a regexp group may match a `/`
  or its literal text holds a character URLPattern percent-encodes.
- **Types:** `urlPattern()` returns `UrlPatternUrl<Pathname, Query>`, a `string` brand that keeps
  the literal pathname and query names it was given, so `url` stays assignable to core's
  `StateDeclaration` while types can read the declaration. A bare `UrlPatternUrl` annotation
  accepts any of them. [`ui-router-registry`](/packages/ui-router-registry) reads it to type the
  state's params as it would a string url's.

Node 24, Deno, workerd and current browsers ship `URLPattern`. Node 22 and older browsers need
[`urlpattern-polyfill`](https://www.npmjs.com/package/urlpattern-polyfill) loaded first; without a
global `URLPattern`, registering or compiling a URLPattern state throws an error naming it.

### Differences from string urls

A param value is written the same way in both syntaxes, in a plain group (`:v`, or `{v}` in a
string url) and in a regexp group (`:v(.*)`, or `{v:.*}`). `href()` and `formatRoute()` write it
percent-encoded, and the client and the server match it back to the same value, provided the
param's type accepts the encoded text (see [typed groups](#typed-groups)):

| Value   | Written as |
| ------- | ---------- |
| `/`     | `%2F`      |
| `~`     | `~`        |
| `%`     | `%25`      |
| a space | `%20`      |
| `?`     | `%3F`      |
| `#`     | `%23`      |
| `+`     | `%2B`      |
| `é`     | `%C3%A9`   |

`@uirouter/angularjs` replaces the path type so that `/` is written `~2F` and `~` is written `~~`.
Its `href()` writes those spellings in both syntaxes. The server's `formatRoute()` writes `%2F` and
`~` until its url config's `types` hands it the same path type, as on the client. Keep the default `decodeParams: true`, since adapters hand the matcher the raw,
percent-encoded pathname:

```ts
const config = {
  types: { path: angularjsRouter.urlService.config.type('path') },
};
```

`types` also registers custom param type names, for `{id:name}` and `type: 'name'`, as core's
`urlService.config.type()` does on the client.

A string url's `{pkg}` matches an empty segment, and `href()` with an empty `pkg` builds
`/releases//latest`. `:pkg` in a `urlPattern()` url doesn't match an empty segment, and `href()`
with an empty value returns `null`.

#### Typed groups

A group with a declared param type matches only text that the type's whole pattern matches, as in a
string url. With `position` declared as `int`, `/planets/:position` matches `/planets/3` and
doesn't match `/planets/3.5`. The client plugin and the server compiler share the check. A group
that declares no type has the `path` type, so a `path` type the app replaces applies its pattern
too.

**`bool` differs from a string url on purpose.** A group of the built-in `bool` type takes `true`
and `false` as well as `1` and `0`, and reads each as the value it spells. A string url takes `1`
and `0` alone. `urlPattern()` urls ending in `true` or `false` answered 200 through 0.16, and those
are the words people type. Only the exact words match: `TRUE` doesn't, even when the url config
ignores case. A `bool` type the app replaces, or whose pattern it changes, keeps its own pattern and
decode. The server's `types` option counts any `bool` it is given as a replacement, a router's own
built-in object included, so `true` and `false` are refused there. A `bool` query param is read as
in a string url, where `?flag=false` is `true`.

Links never use the words. `href()` on the runtime and the server's `formatRoute()` write `1` and
`0`. On core, `href()` is `null` for a url with a `bool` group
([#3009](https://github.com/simshanith/lit-ui-router/issues/3009)), and a first load of
`/flags/true` enters no state, as with `/flags/1`. From another state, core enters it.

The text is tested as it stands in the url, still percent-encoded, as in a string url. `href()`
doesn't make this check, so it can build a url that then doesn't match (see
[Upgrading typed groups](#upgrading-typed-groups)). Under `@uirouter/angularjs` the client tests decoded
text, as it does for a string url.

The check reads the pattern's source and not its flags: a type's own `i` is ignored, and case is
ignored only when the url config ignores it. A type whose source is invalid without its flags, such
as `/[\p{L}--[a-z]]+/v`, throws when its state registers or its route compiles.

Two kinds of pattern work in a group and not in a string url. A pattern whose every alternative
starts with `^`, such as `/^[a-z]+$/`, never matches in a string url. A pattern with a capture group, such as
`/(\d+)px/`, throws `Unbalanced capture group` there when a url matches it.

The pattern is tested on the text `URLPattern` captured, and not compiled into the group, because
the engines refuse or misread patterns that are ordinary in a param type. As a group's regexp:

| Type pattern                            | Node 24, Chromium, Firefox, WebKit | `urlpattern-polyfill` 10.1     |
| --------------------------------------- | ---------------------------------- | ------------------------------ |
| `[^/]*`                                 | throws                             | matches                        |
| `[a-z-]+`, `[-a-z]+`, `[\w.-]+`         | throws                             | matches                        |
| `(\d+)px`                               | throws                             | throws                         |
| `(?<y>\d{4})`                           | the next param reads this text     | the next param reads this text |
| `-?\d+`, `.*`, `new\|edit`, `(?:a\|b)c` | matches                            | matches                        |

Compiled in, one route table would throw on a native engine and work on the polyfill, and a named
group would put the wrong value in another param without an error.

What a group captures is left to `URLPattern`. A bare `:v` is one non-empty piece of a segment, so
`type: 'string'` doesn't match across a `/` as it does in a string url, and `:date-:slug` splits
`2026-12-23-hello` at the first hyphen, which leaves `2026` for the date and no match. To have the
engine do the matching, write the regexp in the group and declare no type. The param is then a
string:

```ts check
import { urlPattern } from 'ui-router-server/url-pattern';

export const urls = [
  urlPattern('/planets/:position(-?\\d+)'), // '/planets/3': position is '3'
  urlPattern('/files/:path(.*)'), // '/files/a/b': path is 'a/b'
  urlPattern('/posts/:date(\\d{4}-\\d{2}-\\d{2})-:slug'),
];
```

A regexp in a group has to be one the engines accept; see [Polyfill limits](#polyfill-limits).

#### Upgrading typed groups

Up to 0.16, a typed group decoded its text without testing it, so `/planets/3.5` entered an `int` state
with `3`. The urls below no longer match, and answer 404 or go to a later state whose url matches.

- **Text the pattern refuses:** `/planets/3abc` on an `int`, and `/flags/2` on a `bool`.
- **Percent-encoded text:** a custom type's pattern is tested on the text as it stands in the url,
  still percent-encoded. A `/[a-z ]+/` type no longer matches `/x/a%20b`, the url its own `href()`
  builds for `a b`. Write the pattern for the encoded text: `/(?:[a-z]|%20)+/`. UI-Router's string
  urls test the same text. The `@uirouter/angularjs` client tests decoded text, so a type it shares
  with the server should accept both forms: `/(?:[a-z ]|%20)+/`.
- **Text only a flag lets the pattern match:** `abc` on `/\p{L}+/u`. A type whose source is invalid
  without its flags throws when its state registers or its route compiles.
- **A replaced `path` type:** its pattern now applies to every group that has no regexp, declared
  `type: 'path'` or not.

One url still matches with another value: `/flags/false` on a `bool` now reads as `false`. It read
as `true` before. If you changed only the decode of core's built-in `bool` in place, and left its
pattern as `0|1`, that decode now receives `1` and `0` for `true` and `false`.

### Polyfill limits

`urlpattern-polyfill` differs from the native engines in two ways that `urlPattern()` doesn't
smooth over:

- **Group regexps:** native engines compile a group's regexp with the `v` flag and the polyfill
  with `u`. Under `v`, a `/` inside a character class must be escaped, so `:id([^/]+)` throws when
  a native engine compiles it and works on the polyfill. `:id([^\/]+)` works on both.
- **A leading `//`:** the polyfill reads a path that starts with `//` as a host name. `/:rest(.*)`
  matches `//a` with `rest` as `/a` on a native engine, and doesn't match it on the polyfill.

A backslash behaves the same on both. The polyfill reads a raw `\` as `/`, as the URL parser does
for an http url, so `urlPattern()` throws for a literal `\` in a pattern, and a path with a raw
`\` doesn't match, though a string url matches it. `href()` writes a backslash in a value as `%5C`,
which matches on both, and returns `null` for a `raw` param type that would write it unescaped. Under `@uirouter/angularjs`, which
matches decoded paths, a `\` in the path matches as `%5C` does.

## Settling a server router

A server render reads the router only once its transition has landed.
[`settle(router, path)`](/reference/ui-router-server/ssr/functions/settle) from
`ui-router-server/ssr` sets the url, syncs the router to it, and resolves
with the transition that landed, resolves included, so a synchronous render
after it reads every value. A page loop calls it once per path on the same
router, started or not. A path that changes only a `dynamic` param of the
state the router stands on keeps that state's resolves, so such a loop calls
[`resetRouter(router)`](/reference/ui-router-server/ssr/functions/resetRouter)
before each path: it restores the globals a new router starts with and
deactivates every view, so the next transition runs every resolve as a fresh
load does. It also starts that transition from the root: without the reset,
`transition.from()` is the previous page's state, and a render that draws from
it shows that page. The router must have no transition in flight.
[`lit-ui-router-ssr`'s `prerender`](/packages/lit-ui-router-ssr) resets the
router before each path itself.

```ts
import { installServerLocation } from 'ui-router-server/location';
import { resetRouter, settle } from 'ui-router-server/ssr';

installServerLocation(router, { urlConfig: { strict: false } });

for (const path of ['/', '/sheet/7B']) {
  resetRouter(router);
  await settle(router, path);
  pages.set(path, render(router));
}
```

It rejects rather than hangs: on a url no rule matches, on a url its route
cannot decode (an error named `MalformedUrlError` whose message gives the url,
the `URIError` its `cause`, which `isMalformedUrlError` detects; a
[malformed url](#malformed-urls) verdict warns a host of a malformed path
before it renders, but only this rejection reports a malformed declared search
param), on a failed transition, and past its
[`timeout`](/reference/ui-router-server/ssr/interfaces/SettleOptions). The entry
imports no router and no renderer, so it runs under any renderer.
[`lit-ui-router-ssr`](/packages/lit-ui-router-ssr) builds its
prerender on the same step.

The `/ssr` and `/ssr/client` functions take a `@uirouter/core` router or a
[`ui-router-runtime`](/packages/ui-router-runtime) one, and hand back that
router's own transition type. A runtime router needs `urlRulesPlugin` and a
location plugin for `settle`, and `resolvesPlugin` for states with resolves;
`ui-router-runtime/compat` is not needed. `seed` infers the transition
`onSeed` is handed from the router. In options annotated apart from the call, a
bare `SeedOptions` hands `onSeed` an
[`SsrTransition`](/reference/ui-router-server/ssr/interfaces/SsrTransition): it
has only the members the `ssr` entries read, typed more loosely than either
router's own, so `error()` may be `undefined` there. Name the router's
`Transition` for its full type: `SeedOptions<Transition>`.

A `redirectTo` chain settles on its final state.
[`redirectedTo(router, transition)`](/reference/ui-router-server/ssr/functions/redirectedTo)
then returns `{ url, status }` for a transition a redirect moved, a `redirectTo`
function's included: the mount-relative url it landed on, query included, and
the [`redirectStatusCode`](/reference/ui-router-server/redirects/interfaces/RouteDeclaration#redirectstatuscode)
of the state the url matched, or of the first state a redirect moved on from,
`302` by default. It returns `undefined` for any
other transition, so a host answers a redirect found at settle as a 30x; see
[which decides when](/packages/lit-ui-router-ssr#page-response-state-or-redirect-which-decides-when).

### Handing resolves to the client

A client booting over a server-rendered page would run every resolve the
server already ran.
[`dehydrate(transition)`](/reference/ui-router-server/ssr/functions/dehydrate)
draws the resolved values of a landed transition into a JSON payload, keyed by
state and token, along with the state and url parameters it was drawn for.
[`seed(router, payload)`](/reference/ui-router-server/ssr/client/functions/seed)
from `ui-router-server/ssr/client`, called on the client router before it
starts, makes the boot transition adopt those
values instead of calling their resolve functions.

```ts
// server, per path: ui-router-server/ssr
const { payload, unserializable } = dehydrate(await settle(router, path));

// client, before the router starts: ui-router-server/ssr/client
seed(router, payload);
```

The boot is still a real transition, with every hook it fires. Every resolve
the payload does not cover runs as usual:

- **A value that is not
  [plain JSON data](/reference/ui-router-server/ssr/type-aliases/JsonValue).** A
  `Date`, a `Map`, a class instance or `undefined` would come back changed, so
  `dehydrate` lists it in `unserializable` instead, and the client runs its
  resolve. A [transporter](#values-beyond-plain-json) can carry more.
- **A `NOWAIT` resolve.** `dehydrate` neither awaits nor draws it; it stays
  with the client.
- **A resolve the call keeps out.**
  [`shouldDehydrate`](/reference/ui-router-server/ssr/interfaces/DehydrateOptions)
  decides per state and token, such as for data every page shares that the
  client loads once from a cacheable file. A resolve it declines is not
  listed in `unserializable`.
- **Another target.** A boot to a state, or url parameters, the payload was
  not drawn for adopts nothing, and neither does a missing payload.
- **Later transitions.** The seed disarms once a transition succeeds.

The client entry imports no router and nothing from the server entry,
so a browser bundle takes it alone; it exports the payload types too.
Where the payload goes in the document is the renderer's choice.

#### Values beyond plain JSON

`dehydrate` and `seed` take a `transport`: a record of
[transporters](/reference/ui-router-server/ssr/interfaces/Transporter), each
carrying one type of value plain JSON can't, keyed by a name both sides share.

```ts check
import type { Transporter } from 'ui-router-server/ssr';

export const transport = {
  Date: {
    encode: (value) => value instanceof Date && value.toISOString(),
    decode: (encoded) => new Date(encoded as string),
  } satisfies Transporter<Date>,
};

// server: dehydrate(transition, { transport }); client: seed(router, payload, { transport })
```

- **Encoding.** Each value that is not plain JSON data, at the top of a
  resolve or nested in its arrays and plain objects, is offered to each
  transporter in key order. The first `encode` that answers with anything but
  `false`, `null` or `undefined` carries it, so an encoding of `false` or
  `null` must be wrapped, as in `[false]`. A value none
  carries, or one whose `encode` throws, lists its resolve in
  `unserializable`. `shouldDehydrate` runs first, so a resolve it declines is
  offered to no transporter.
- **The payload.** Values stay where they are in `resolves`, as their
  transporters encoded them. A `transported` member lists each one's
  transporter name and path, apart from the values, so a value of the app's
  own never passes for a carried one. Without a carried value, the payload
  has no `transported` member.
- **Decoding.** `seed` rebuilds each carried value with the transporter of the
  same name. A resolve whose value it can't rebuild, for want of that
  transporter or because `decode` throws, runs its function, and `seed` warns
  in development; the other resolves are still adopted.

## Emitting a static site

[`prerender(options)`](/reference/ui-router-server/prerender/functions/prerender) asks
the mount table for a verdict per path and writes the site. A shell verdict
becomes `<subpath>/index.html`, holding whatever `render` returns for it. A
redirect becomes a `_redirects` line, paired with and without the trailing
slash, and no page. Under a mount's [trailing-slash policy](#trailing-slashes),
a page or response state spelled `'always'` or `'never'` also gets a `308` line
from its other spelling onto the path listed, so list paths in their canonical
spelling, as `href()` formats them. The `otherwise` projection becomes `404.html`. A path that
matches nothing is counted, listed in `result.warnings`, and warned about in
development. A path that matches a [delegating state](#delegating-states)
gets no page and no rules line: it is counted in `result.tally.delegate` and
listed in `result.delegated`, in enumeration order. A path that matches a
[response state](#response-states) is answered by the `respond` hook: a 2xx
body, read as text, is written at the path its url spells (`badge.svg`), its
headers dropped, and a 3xx becomes a `_redirects` line to its `Location`.
Either is counted in `result.tally.response`; another status throws, as does
a response state with no `respond`. A verdict kind the loop doesn't know
throws instead of being counted.

`base` is the url path `outDir` is served at, `/` by default, as for the
[adapters](#serving-under-a-base-path). The mounts and the page files stay
where they are; the base goes once onto each generated rules line's `from`
and onto its `to` when that is a path. `extraRules` get no base; like the
generated lines, they are written percent-encoded.
`base` defaults to a `resolver`'s `router.base`, and a `mounts` table keyed by
the base compiles as `createServerRouter({ base, mounts })` does. A table with
keys both under and outside the base throws. `paths` spell the base for a
router that declares one, and lie under it with it taken off otherwise;
`pathsIncludeBase` overrides that
([serving under a base path](#serving-under-a-base-path)).

`result.pages` and the reports `onPath` receives spell each path as it was
listed, the base included when `paths` carry it. A redirect's `location` is
as its verdict, render or response spells it. `withBase(base, path)`, exported
from this entry, spells one as the host serves it; under `/`, and for a full
url or a relative path, the path comes back as written.

```ts
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { prerender } from 'ui-router-server/prerender';
import { resetRouter, settle } from 'ui-router-server/ssr';

const result = await prerender({
  mounts,
  outDir: 'dist',
  paths: ['/', '/sheet/7B', '/legacy'],
  render: async (verdict, { path }) => {
    resetRouter(router);
    await settle(router, path);
    return page(router);
  },
  write: async (file, body) => {
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, body);
  },
});
```

A `render` hook, or a `document` hook under
[`lit-ui-router-ssr`](/packages/lit-ui-router-ssr), may return a
`String` object, such as an awaited `html` result from `hono/html`. One with
unresolved content, from hono's `Suspense` or `hono/css`, throws an error that
names the page. Resolve it before you return it, with
`String(await resolveCallback(result, HtmlEscapedCallbackPhase.Stringify, false, {}))`.
Keep the `String(…)`: the resolved result can still carry `callbacks`, as for an
async `<title>` in a page with no `</head>`. `resolveCallback` comes from
`hono/utils/html`; it is hono's API and may change with hono's major.
Wrapping an unresolved result in `raw(…)`, or in a JSX element inside `html`,
hides it from the check, so the page gets the fallback, or an empty `<style>`,
with no error.

The loop never touches a filesystem itself: `write` receives each file with
`outDir` joined on, so the same call emits through `node:fs`, a virtual fs, or
a `Map`, under any runtime.

Each entry of `result.pages` carries the `status` the page answers with, as
the adapters answer the same path: `200` for a page, the `otherwise`
projection's `404` for the 404 document, and the `respond` answer's 2xx for
a response state's body. A host that writes its own files or headers reads
`page.status`.

[`lit-ui-router-ssr`](/packages/lit-ui-router-ssr)'s `prerender` is this loop with a lit
render, and writes through `node:fs` by default.

### Hosts without redirect rules

`rules` decides what happens to the redirect lines: `'_redirects'` (the
default) writes the file Cloudflare Pages and Netlify read, `'none'` leaves
them in `result.rules`, and a function receives them with the run's `write`,
`outDir`, `base` and written `pages`. A host with no redirect rules, such as GitHub
Pages or a plain bucket, takes
[`redirectPages()`](/reference/ui-router-server/prerender/functions/redirectPages):
each line becomes a page at `<from>/index.html` that sends the browser to its
`to`.

```ts
import { prerender, redirectPages } from 'ui-router-server/prerender';

await prerender({
  mounts,
  outDir: 'dist',
  paths,
  render,
  write,
  rules: redirectPages(),
});
```

- **What the page holds.** A `location.replace` that carries the request's
  query and fragment into a target with none of its own, a meta refresh and a
  plain link for browsers without script, a canonical link to the target, and
  `noindex`. The target is HTML-escaped with
  [`escape-html`](https://www.npmjs.com/package/escape-html).
- **No status.** The page answers 200, so the line's 301, 302 or 308 never
  reaches the host. The canonical link tells search engines the content moved.
- **Collisions.** A line whose page would replace one the run wrote throws.
  A line between a path's two spellings, as a
  [trailing-slash policy](#trailing-slashes) adds, writes nothing: its page
  would be its target's own. The first line for a page wins, as in `_redirects`, so a path's two
  spellings share one page. A line whose `from` is a pattern (`*`, `:param`)
  throws.
- **Options.** `base` is the url path `outDir` is served at, `prerender()`'s
  `base` by default.
  `redirectsFile: true` also writes `_redirects`, for a site deployed to both
  kinds of host.
- **Your own page.** `page` builds each page's HTML from its line (`from`,
  `to`, `status`), and may return a promise.
  [`redirectPage`](/reference/ui-router-server/prerender/functions/redirectPage) is
  the default, exported so a template can wrap it. A template gets `to`
  unescaped: HTML-escape it in markup, with `escape-html` or the template's
  own escaper, and escape it as a script string too if it goes in a script.

```ts
import { redirectPage, redirectPages } from 'ui-router-server/prerender';

const rules = redirectPages({
  // Wrap the default: add a tag to every page.
  page: (line) => redirectPage(line).replace('</head>', `${analytics}</head>`),
});
```

### After `vite build`

`serverRouterPlugin` prerenders the built app after `vite build`, through a
prerender script whose default export calls `prerender()` with a renderer of
its own. The script runs in a worker thread, one per build, after the modules
listed in `preload`, so whatever they install never reaches Vite's process:

```ts
serverRouterPlugin(router, {
  prerender: { entry: './src/prerender.ts', preload: ['./src/dom-shim.ts'] },
});
```

The script loads through the app's Vite plugins, `resolve.alias`, `define` and
`base`. `loader: 'isolated'` beside `entry` loads it as 0.15 did, without them;
it is deprecated, a
[migration aid](/guides/prerender-with-vite#upgrading-from-0-15).

[Prerender with Vite](/guides/prerender-with-vite) walks through the plugin
option and the script.

A delegated path has no static file, so the host must send it to the server.
On Cloudflare Workers, list `result.delegated` in
[`assets.run_worker_first`](https://developers.cloudflare.com/workers/static-assets/routing/worker-script/#run-worker-first-for-selective-paths)
so the Worker sees those paths before static assets do.

## What the server can't see

Client state — auth flags, remembered navigation targets, feature flags —
does not exist at the edge unless the host passes it as
[`locals`](#guards-on-simulate-mounts), so routing that depends on it stays
out of the projection and the shell verdict is the degrade path: the client router
re-runs the URL with its full configuration. The simulate tier applies the
same rule to itself, degrading failed or timed-out simulations to the shell
rather than a wrong redirect or a spurious 404. Trailing slashes are strict
on both sides; if your client relaxes `strictMode`, pass the same relaxation
as the mount's `config`, or share one object through
[`applyUrlConfig`](/reference/ui-router-server/url-config/functions/applyUrlConfig),
along with any [trailing-slash policy](#trailing-slashes).
A static host that serves `<subpath>/index.html` by redirecting onto the
slashed url makes that relaxation mandatory
([static hosts add a trailing slash](/packages/lit-ui-router-ssr#static-hosts-add-a-trailing-slash)).
Nor does it see which ids exist: a `:id` param
matches any value, so narrow it to the known ids when the build can list them
([parameterized routes and soft 404s](/guides/server-route-matching#parameterized-routes-and-soft-404s)).

## Releases

<ReleaseDiffPicker name="ui-router-server" />

## Further reading

- [API reference](/reference/ui-router-server/) — every entry point, one module
  per subpath import
- [Releases](/releases/ui-router-server/){target="_self"} — every version, newest first, with its release notes
- [Server-Side Routing guide](/guides/server-route-matching) — the spectrum,
  the projection, and the live mounts
- [`lit-ui-router-ssr`](/packages/lit-ui-router-ssr) — these verdicts prerendered into a
  static site
- [Unmatched URLs](/guides/unmatched-urls) — the client-side 404 state this
  pairs with
- [Location plugins](/guides/location-plugins) — why path-location clients
  are the ones that need any of this
- [Altitude Atlas](https://atlas.lit-ui-router.dev/bricks/?focus=ui-router-server) — package size and dependency map
