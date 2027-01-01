# ui-router-server

[![npm version](https://img.shields.io/npm/v/ui-router-server.svg)](https://npmx.dev/package/ui-router-server)
[![GitHub Release](https://img.shields.io/github/v/release/simshanith/lit-ui-router?filter=ui-router-server@*&color=blue)](https://lit-ui-router.dev/gh/releases/ui-router-server/latest)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://opensource.org/licenses/MIT)
[![Website](https://img.shields.io/website?url=https%3A%2F%2Flit-ui-router.dev)](https://lit-ui-router.dev/packages/ui-router-server)
[![codecov](https://codecov.io/gh/simshanith/lit-ui-router/graph/badge.svg?component=ui-router-server)](https://app.codecov.io/gh/simshanith/lit-ui-router?components%5B0%5D=ui-router-server)

Server-side routing for ui-router state trees. Given per-mount routing config and a request URL, it resolves the path against the registered states and returns a plain routing verdict (render, redirect, or miss) — runtime-agnostic, with no fetch/Response or workers types in the core. Adapters turn verdicts into HTTP for Connect/Vite middleware and fetch/Hono handlers. Matcher-only mounts are dependency-free at runtime; `simulate` mounts replay the path through a headless `@uirouter/core` router (an optional peer dependency), loaded through a `simulate` loader you pass to `createServerRouter`. The routers `simulate` builds register copies of the mount's declarations, so inside a declaration's own functions (`redirectTo`, resolves, hooks) `transition.to()` and `state.self` are the copy, not the app's object; compare states by `name`, as UI-Router code does.

The matcher composes each state's url along its parent as `@uirouter/core` does: a state's parent is its `parent:`, otherwise its name minus the last dotted segment.

This is a `0.x` package, so minor releases can break its APIs; pin what you
install. [lit-ui-router.dev](https://lit-ui-router.dev) runs it in production.

```bash
npm install ui-router-server
```

`@uirouter/core` (only for `/strategies/simulate` and the `/headless` and `/location` entries),
`ui-router-runtime` (only for [`/headless/runtime`](#a-headless-router-on-ui-router-runtime),
[`/location/runtime`](#a-server-location-on-ui-router-runtime) and
[`/strategies/simulate-runtime`](#on-ui-router-runtime)),
`hono`, and `vite` are optional peer
dependencies. The other entries also type-check without `@uirouter/core`.
Full docs:
[lit-ui-router.dev/packages/ui-router-server](https://lit-ui-router.dev/packages/ui-router-server).

## Single-file bundles

A bundler that emits one file, the usual shape of a Lambda or other function zip, inlines every
dynamic `import()`. The root entry has none of its own, so a router without a `simulate` loader
bundles into one file, and type-checks, without `@uirouter/core`. See
[matcher-only routers](https://lit-ui-router.dev/packages/ui-router-server#matcher-only-routers).

A router with a `'simulate'` mount on `/strategies/simulate` needs `@uirouter/core` installed, since
its loader imports it; the two [runtime strategies](#on-ui-router-runtime) don't.
Either bundle it or keep it out of the entry chunk:

- Leave `@uirouter/core` out of `external`. A single file then builds and loads, with core inside
  it.

- Keep code splitting, mark `@uirouter/core` external, and install it where the bundle runs. The
  loader's `import()` keeps the simulate tier in its own chunk, so ship the output directory rather
  than one file:

  ```bash
  esbuild handler.ts --bundle --splitting --format=esm --platform=node \
    --conditions=production --external:@uirouter/core --outdir=dist
  ```

  A Vite library build splits by default; list `@uirouter/core` in `external` and leave
  `inlineDynamicImports` (Vite 7) or `codeSplitting` (Vite 8) unset.

With `--platform=node`, esbuild matches the `node` export condition, which maps to the development
build; pass `--conditions=production` to bundle the production one.

## When to use it

Use it when a server has to honour a ui-router state tree that already exists for another reason,
usually the client app's own route tables. Reusing that tree is what makes the setup worthwhile.
Each use adds one concept and leaves the ones before it unchanged:

1. **An honest SPA host:**
   [real 404s](https://lit-ui-router.dev/guides/server-route-matching#real-404s-per-mount),
   redirects, and the shell for the client's routes, with `createServerRouter`, an adapter, and a
   `serveShell`.
2. **Server-rendered pages:** the same states' resolves and views, rendered with
   `lit-ui-router-ssr` on `settle` and `prerender`, which `serverRouterPlugin` runs after
   [`vite build`](https://lit-ui-router.dev/guides/prerender-with-vite).
3. **Response states:** a state answers with its own `Response` (a redirect, JSON, a badge) built
   from its resolves once `settle` lands it.
4. **Commands whose url the tree defines:** delegating states hand a url to a host handler.
   Delegate when the tree is the authority for the url: a command that shares params with a page,
   or a path `prerender` must skip.
5. **Outside HTTP:** the verdict core has no HTTP dependency; a pathname goes in and a plain
   object comes out.

It is not for urls no state tree defines. Route those at the host, ahead of the router: a platform
route, an earlier middleware, or in Hono a route registered before the router's catch-all. Paths
outside every mount already pass through (the fetch adapter returns `null`, and the Hono and Connect
middleware call `next()`), so the host keeps its own fallthrough and 404 handling. A path a mount
owns but no state matches is that mount's 404, which `serveNotFound` can answer with the app's own
404 page. A path whose route matches but cannot decode it, because a param holds a malformed
percent-escape (the `100%` in `/contacts/100%`), gets the shell at 400,
`{ kind: 'shell', mount, status: 400 }`, on either strategy; a mount's `malformedUrl` answers with
another verdict instead, such as `{ kind: 'notFound' }`. The verdict reads the pathname alone, so a
malformed escape in a declared search param gets the plain shell, and `settle` rejects such a url
with an error named `MalformedUrlError`, the `URIError` its `cause`, which `isMalformedUrlError`
detects. A path that begins with `//` below its mount (`//about`, `/docs//about` in a `/docs`
mount) is answered from its collapsed spelling, so no state matches it with an empty leading param:
a `302` to that spelling, the redirect that spelling itself answers, or `notFound` when it matches
no route. A non-navigation request to a response state or a delegate is matched as written. See
[when to use it](https://lit-ui-router.dev/packages/ui-router-server#when-to-use-it).

## Sharing states with the client

Keep one data-only module of names, urls, and redirects. The client spreads each entry into a state
and adds its component and resolves; the server compiles its mount from the same module with
`routesFromStates`:

```ts
// states.ts: data only, so vite.config.ts and a Worker can import it.
import type { StateDeclaration } from '@uirouter/core';

export const states = [
  { name: 'planets', url: '/' },
  { name: 'planet', url: '/planets/:planetId' },
  { name: 'legacy', url: '/legacy', redirectTo: 'planets' },
  { name: 'notFound' },
] as const satisfies readonly StateDeclaration[];
```

Keep `as const satisfies`: an array annotated `readonly StateDeclaration[]` loses its literal names
and no longer fits `routesFromStates`. A state's `data` may be typed by a named interface, or be
`unknown` (under `exactOptionalPropertyTypes`, only as `data?: unknown`). For a row whose `data` is an
interface, a misspelt field read back off the returned routes is `unknown`, not an error. A row handed
to a mount without `routesFromStates` needs `data` that fits `Record<string, unknown>`.

```ts
// vite.config.ts
import { createServerRouter, routesFromStates } from 'ui-router-server';

import { states } from './src/states.ts';

const router = createServerRouter({
  mounts: {
    '/': { routes: routesFromStates(states), otherwise: { state: 'notFound' } },
  },
});
```

Each route keeps only the fields a mount reads, and a function or `TargetState` `redirectTo` throws
at the call. Literal names check the mount's targets too: a `redirectTo`, `redirects`
rule `to` or `otherwise` state that names no fitting state of the mount fails to compile, while a
target widened to `string` is left to the construction checks. An abstract state with a url
prefixes its children and is never matched itself. See
[sharing states with the client](https://lit-ui-router.dev/packages/ui-router-server#sharing-states-with-the-client).

With `@uirouter/sticky-states` or `@uirouter/dsr` in the project, load the plugin's types before
this package's. Both add fields to core's `StateDeclaration`, and in the other order TypeScript
splits the type in two. State literals lose `sticky` (or `dsr`), and `stateRegistry.register()`
loses `response`, `delegate` and `redirectStatusCode`:

```text
'sticky' does not exist in type 'StateDeclaration'.
'response' does not exist in type '_StateDeclaration'.
```

Import the plugin's types in a file of their own, and list it under `files`, which TypeScript reads
before `include`, in each tsconfig that loads both packages:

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

An import above `ui-router-server` in one module isn't enough: import sorting can move it, and any
file read earlier that imports `ui-router-server`, even with `import type`, loads that package
first. An app's own `declare module '@uirouter/core'` splits the type the same way, and the `files`
entry covers that too. Typing the table as `StateDeclaration & ServerStateFields` doesn't avoid the
split, so keep the entry while this package's [deprecated augmentation](#typing-states-on-ui-router-core)
remains.

### Typing states on UI-Router core

Type a table that uses `delegate`, `response` or `redirectStatusCode` as
`StateDeclaration & ServerStateFields`:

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

### Typing states on ui-router-runtime

`ui-router-runtime`'s `StateDeclaration` doesn't have `response`, `delegate` or
`redirectStatusCode`. Type a runtime app's states one of two ways:

- `as const satisfies readonly RouteDeclaration[]` for a data-only table: no
  function `redirectTo`, `resolve` or component. It fits a mount and either
  router's `stateRegistry.register()`.
- `StateDeclaration & ServerStateFields` for everything else.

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

## Simulate mounts

A mount with `strategy: 'simulate'` replays each path through headless `@uirouter/core`
routers. `createServerRouter` takes the strategy through its `simulate` option, an async loader of
`ui-router-server/strategies/simulate`. The `import()` is in your code, so only a config that
simulates bundles core. A `'simulate'` mount without the loader throws at construction.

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

`prerender({ mounts })` takes the same `simulate` option. See
[simulate mounts](https://lit-ui-router.dev/packages/ui-router-server#simulate-mounts).

A simulate mount builds a router for every request and never reuses one. See
[one router per request](#one-router-per-request) for why, and for what it costs.

### On ui-router-runtime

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
[`ui-router-runtime`](https://lit-ui-router.dev/packages/ui-router-runtime) routers itself:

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
[`lit-ui-router/runtime`](https://lit-ui-router.dev/packages/lit-ui-router#the-experimental-runtime-entry)
does. `state.data`, `state.self.<field>` and `transition.to().<field>` work
everywhere.

#### Where the runtime and core differ

Where a `ui-router-runtime` router and `@uirouter/core` would answer a request
differently, a runtime server entry matches core or refuses with a clear error. It
never serves a page that a guard on core would have stopped.

A guard that `setup` registers and that calls a method only core has is refused
that way: `state.root()`, `fqn()`, `is()` or `parameters()`, or
`transition.entering()`, `exiting()`, `retained()`, `paramsChanged()` or
`originalTransition()`. The call throws, and
[a hook that throws](#a-setup-hook-that-throws) rejects the request. See
[what replaces each core member](https://lit-ui-router.dev/packages/ui-router-runtime#what-replaces-each-core-member),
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

| A guard that                                                                                | Does this there                                                                 | Write instead                                                                                           |
| ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| tests for a method only core has: `state.is?.('admin')`                                     | never matches                                                                   | `state.name === 'admin'`                                                                                |
| compares a route field named `constructor`, `urlPattern` or `_initNode`, read off the state | compares the runtime's own member                                               | `state.self.urlPattern`                                                                                 |
| matches on `String(transition)` or `transition.toString()`                                  | gets `[object Object]`                                                          | `transition.to().name`                                                                                  |
| calls a method only core has: `transition.entering()`                                       | [throws](#a-headless-router-on-ui-router-runtime), so no state is entered       | [what replaces it](https://lit-ui-router.dev/packages/ui-router-runtime#what-replaces-each-core-member) |
| has a criterion of another type: `{ to: 0 }`, a `Set` or a `RegExp`                         | on 0.10.0 to 0.10.2, throws, so no state is entered, where core matches nothing | a string, an array of strings or a function                                                             |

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

#### A setup hook that throws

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

### One router per request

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

## Guards on simulate mounts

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

A trailing-slash `308` answers before a guard's redirect or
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

See [guards on simulate mounts](https://lit-ui-router.dev/packages/ui-router-server#guards-on-simulate-mounts).

## After `vite build`

`serverRouterPlugin` prerenders the built app after `vite build`, through a prerender script whose
default export calls `prerender()` with a renderer of its own. The script runs in a worker thread,
one per build, after the modules listed in `preload`, so whatever they install never reaches Vite's
process:

```ts
serverRouterPlugin(router, {
  prerender: { entry: './src/prerender.ts', preload: ['./src/dom-shim.ts'] },
});
```

The script loads through the app's Vite plugins, `resolve.alias`, `define` and `base`.
`loader: 'isolated'` beside `entry` loads it as 0.15 did, without them; it is deprecated, a
migration aid.

A `render` hook, or a `document` hook under
[`lit-ui-router-ssr`](https://lit-ui-router.dev/packages/lit-ui-router-ssr), may return a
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

[Prerender with Vite](https://lit-ui-router.dev/guides/prerender-with-vite) walks through the
plugin option and the script.

## Hosts without redirect rules

`prerender()` hands redirects to the host as rules lines, and `rules` decides what happens to them:
`'_redirects'` (the default) writes the file Cloudflare Pages and Netlify read, `'none'` leaves
them in `result.rules`, and a function receives them with the run's `write`, `outDir` and written
`pages`. A host with no redirect rules, such as GitHub Pages or a plain bucket, takes
`redirectPages()` from `ui-router-server/prerender`: each line becomes a page at
`<from>/index.html` holding a `location.replace` that keeps the request's query and fragment when
the target has none, a meta refresh, a plain link, a canonical link to the target, and `noindex`.
The page answers 200, so the line's status never reaches the host; the canonical link tells search
engines the content moved. A line whose page would replace one the run wrote throws, as does a
pattern line; the first line for a page wins, and a line between a path's two spellings, as a
mount's trailing-slash policy adds, writes nothing. `base` is the url path `outDir` is served at, and
`redirectsFile: true` also writes `_redirects`. `page` replaces the template: it receives each
line (`from`, `to`, `status`) and returns the HTML, or a promise of it. `redirectPage` is the
default, exported to wrap or reuse; it escapes `to` with
[`escape-html`](https://www.npmjs.com/package/escape-html). A template gets `to` unescaped, so
HTML-escape it in markup (`escape-html` or the template's own escaper), and escape it as a script
string too if it goes in a script.

```ts
import { redirectPage, redirectPages } from 'ui-router-server/prerender';

const rules = redirectPages({
  page: (line) => redirectPage(line).replace('</head>', `${analytics}</head>`),
});
```

See
[hosts without redirect rules](https://lit-ui-router.dev/packages/ui-router-server#hosts-without-redirect-rules).

## Delegating states

A state can name a host handler by key, `{ name: 'claims', url: '/claims', delegate: 'ledger' }`,
and the fetch and Hono adapters map keys to fetch-shaped handlers, so a Hono app's `fetch` fits
bare: `createFetchHandler(router, { serveShell, delegates: { ledger: ledgerApp.fetch } })`.
A delegate receives exactly the host's handler arguments: `(request, env, ctx)` on Workers,
`(request, c.env, c.executionCtx)` behind `serverRouterHono`, as Hono's `app.fetch` takes them,
and Connect's own `(req, res, next)` downstream. Wrap or bind a handler whose extra parameters are
optional, so a host argument never lands in one. The request keeps its url,
mount base included: route on the `subpath` that `delegateContext(c.req.raw, 'ledger')` returns,
or mount the delegating states at `/`. A request of any method that matches a delegating state
gets the handler's `Response`, untouched; other non-navigations only match urls and never run a
transition. Construction throws for a key the tree names and `delegates` lacks, and `as const`
routes make that a compile error, whether the host's arguments are inferred, written out
(`createFetchHandler<typeof router, [Env]>`) or annotated on the result. The Connect adapter
throws for delegate keys unless you pass
`delegates: 'next'` and serve those states downstream. `prerender()` from
`ui-router-server/prerender` writes no page and no rules line for a delegating state: it counts
the path in `result.tally.delegate` and lists it in `result.delegated`, so route those paths to
your server; on Cloudflare, list them in the Worker's `assets.run_worker_first` so the asset layer
doesn't answer them first. See
[delegating states](https://lit-ui-router.dev/packages/ui-router-server#delegating-states).

## Response states

A state marked `response: true`, `{ name: 'badge', url: '/{pkg}/badge.svg', response: true }`,
answers with a `Response` built from its resolves instead of a page. The tree carries only the
marker; the host binds a handler to the state's name, typed with `ResponseHandlers` from
`ui-router-server/ssr`, which requires a handler for exactly the states `as const` routes mark.
A handler receives `{ resolves, request }`. The verdict is `response`, decided by url matching
alone, so a host tells it from a page before rendering. A response state needs a url and no
`redirectTo`, and can't also delegate; `createServerRouter` throws for each, and `as const` routes
make a row with both markers a compile error. A url whose pattern is sometimes a page and sometimes a
redirect needs a `redirectTo` function instead, answered after `settle` with `redirectedTo(router,
transition)` from `ui-router-server/ssr` at the state's `redirectStatusCode` (`302` by default),
which a data `redirectTo`'s verdict honors too; see
[which decides when](https://lit-ui-router.dev/packages/lit-ui-router-ssr#page-response-state-or-redirect-which-decides-when). The fetch and Hono adapters pass a GET or HEAD of any
`Accept` that matches one to `serveResponse(verdict, request, ...args)` and answer other methods
with a 405; the Connect adapter throws unless you pass `responses: 'next'`. `prerender()` hands a
response state to its `respond` hook and writes a 2xx body at the path its url spells
(`badge.svg`), or a 3xx as a `_redirects` line, counting it in `result.tally.response`. See
[response states](https://lit-ui-router.dev/packages/ui-router-server#response-states).

## Server-side hrefs

`installServerLocation(router, { url, baseHref, urlConfig, html5Mode, urlPattern })` from
`ui-router-server/location` puts a `@uirouter/core` router on an in-memory location, so the links
a server render emits match the ones the client writes: paths by default, fragments under
`html5Mode: false`. Pass `url` without the `baseHref`, which every href gets. End `baseHref` with a `/`: as in
a `<base href>`, what follows the last one is dropped, so `/app` adds nothing.
See [server-side hrefs](https://lit-ui-router.dev/packages/ui-router-server#server-side-hrefs).

### A server location on ui-router-runtime

For a [`ui-router-runtime`](https://lit-ui-router.dev/packages/ui-router-runtime) router, `UIRouterLit` from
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
  `parameters()`. [What replaces each one](https://lit-ui-router.dev/packages/ui-router-runtime#what-replaces-each-core-member), or import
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

A mount's `config` can name the canonical spelling of a trailing slash per kind of state, so the
route table spells no slash and both sides agree on it:

```ts check
import type { RouterUrlConfig } from 'ui-router-server/url-config';

const urlConfig = {
  strict: false,
  trailingSlash: { pages: 'always' },
} satisfies RouterUrlConfig;
```

`pages` covers states answered with a page and `responses` covers response states, each
`'always'`, `'never'` or `'as-requested'` (the default). A delegating state's url belongs to its
host handler and keeps the spelling requested. A navigation in the other spelling verdicts as a
`308` redirect to the canonical one, so a shell's canonical `Link` names that spelling, a data `redirectTo` lands in its target's canonical spelling,
and a non-navigation request to a response state or delegate is answered at either spelling. The
policy needs `strict: false`, so both spellings match before it picks one; `createServerRouter`,
`compileRedirects` and `applyUrlConfig` throw without it. `applyUrlConfig` installs a
`stateRegistry` url decorator, so `href()` and the urls a transition pushes come out canonical on a
client router and on a server one built with `installServerLocation(router, { urlConfig })`. A
`ui-router-runtime` router needs [`viewsPlugin`](#a-server-location-on-ui-router-runtime) for it.
`prerender()` follows the mount's policy: it writes a `308` line from each page's or response
state's other spelling onto the canonical path it was listed at. A
Cloudflare `assets.html_handling` of `force-trailing-slash` maps to `{ pages: 'always' }`, and
`drop-trailing-slash` to `{ pages: 'never' }`. On a mount with [guards](#guards-on-simulate-mounts),
`afterGuard: true` answers a guard before the `308`. See
[trailing slashes](https://lit-ui-router.dev/packages/ui-router-server#trailing-slashes).

## URLPattern urls

**Experimental:** the three `url-pattern` entries can change in a minor release.

A state can declare its url in [URLPattern](https://developer.mozilla.org/en-US/docs/Web/API/URL_Pattern_API)
pathname syntax, and the client router and both server strategies then match it with the
platform's `URLPattern`, so one engine decides on both sides. For a walkthrough of declaring states
and wiring both sides, see [URLPattern URLs](https://lit-ui-router.dev/guides/url-pattern). The
work is split over three entries, and a bundle carries only the ones it imports:

- `ui-router-server/url-pattern`: `urlPattern(input, { query })` declares a url, validated when
  declared, and `urlPatternOf(url)` reads it back. No matching code.
- `ui-router-server/url-pattern/client`: `urlPatternPlugin`, for a `@uirouter/core` or `ui-router-runtime` router.
- `ui-router-server/url-pattern/server`: `urlPatternCompiler`, for a mount's `urlPattern` option,
  `compileRoutes(routes, config, { urlPattern })`, a `RedirectTable` and
  `installServerLocation(router, { urlPattern })`. A server with only `'matcher'` mounts and route
  tables can take `urlPatternMatcherCompiler` instead, which leaves the client plugin out of its
  bundle; a `'simulate'` mount, `createHeadlessRouter` or `installServerLocation` given it throws.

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

The [Shared URLPattern Routes example](https://lit-ui-router.dev/packages/ui-router-server#urlpattern-urls)
runs one such table on both sides: a server answers each url with a 200, a 302 or a 404, and the
client router renders it. Its
[source](https://github.com/simshanith/lit-ui-router/tree/main/examples/urlpattern-shared-routes)
is in `examples/urlpattern-shared-routes`.

A `urlPattern()` url is typed `string` but is a frozen `{ pathname, query }` object at runtime.
Coerced to a string, as in an error message, it reads `urlPattern(/users/:id?sort)`. That text is
deliberately not a url: a string url built from it never matches the paths it reads as. Declare a
child with its own `urlPattern()` instead of concatenating.

The plugin imports only types from `@uirouter/core`, so it works with any framework built on it.
Apply it before the first `urlPattern()` state registers, or core rejects that url. Applying it
again to the same router returns the plugin already applied, so each module that registers such
states can apply it.

The subset is what can also be formatted back into a url, since `URLPattern` only matches:
literal text, `:name` groups and `:name(regexp)` groups, in `pathname` only. `urlPattern()` throws
for a wildcard (`*`), an unnamed or `{}` group, a `?`, `*` or `+` modifier, a literal `.` or `..`
segment, a literal `\`, and any other component. A path the engine would rewrite before matching
(dot segments, unencoded characters) doesn't match, as it doesn't match a string url; a path with a
raw `\` doesn't match either. A group takes a regexp or a declared param `type`, not both, and no default or array
mode. Query params are declared by name and keep core's types, defaults and squash. Each param
takes its config from the `params` of the state whose url declares it. A child `urlPattern()` url
joins its parent's pathname, an abstract parent's included; a chain can't mix it with string urls,
in either direction. A future state (`name.**`) keeps a string url, which core widens with a
wildcard; the states it loads can use `urlPattern()`. `href()` and redirect targets return `null`
for values the pattern rejects. Apply the plugin before `applyUrlConfig`, so a trailing-slash
policy formats these urls too; applied after one, the plugin throws when it builds a url the
policy respells. `installServerLocation(router, { urlPattern, urlConfig })` applies the plugin
before the url config.

`urlPattern()` returns `UrlPatternUrl<Pathname, Query>`, a `string` brand that keeps the literal
pathname and query names it was given, so `url` stays assignable to core's `StateDeclaration` while
types can read the declaration. A bare `UrlPatternUrl` annotation accepts any of them.
[`ui-router-registry`](https://lit-ui-router.dev/packages/ui-router-registry) reads it to type the
state's params as it would a string url's.

A mount that declares a `urlPattern()` url without `urlPattern: urlPatternCompiler` throws at
construction, and a table of string urls loads no URLPattern code. `execRoute(route, path)` and
`formatRoute(route, params)` from `ui-router-server/redirects` match and format a compiled route
of either kind. `routeTrie` expresses a URLPattern route unless a regexp group may match a `/` or
its literal text holds a character URLPattern percent-encodes.

Node 24, Deno, workerd and current browsers ship `URLPattern`. Node 22 and older browsers need
[`urlpattern-polyfill`](https://www.npmjs.com/package/urlpattern-polyfill) loaded first; without a
global `URLPattern`, registering or compiling a URLPattern state throws an error naming it. See
[URLPattern urls](https://lit-ui-router.dev/packages/ui-router-server#urlpattern-urls).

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

## Values beyond plain JSON

`dehydrate` from `ui-router-server/ssr` and `seed` from `ui-router-server/ssr/client` take a
`transport`: a record of transporters, each carrying one type of value plain JSON can't, keyed by a
name both sides share. `encode` answers with plain JSON data for a value it carries and `false`,
`null` or `undefined` for any other, so an encoding of `false` or `null` must be wrapped, as in
`[false]`; `decode` rebuilds the value on the client. A value nested in an array or plain
object is carried too.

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

The payload lists where each carried value sits, apart from the values, so a value of the app's
own never passes for one. A resolve whose value the client can't rebuild, for want of a transporter
or because `decode` throws, runs its function, and `seed` warns in development. See
[values beyond plain JSON](https://lit-ui-router.dev/packages/ui-router-server#values-beyond-plain-json)
and [`dehydrate`](https://lit-ui-router.dev/reference/ui-router-server/ssr/functions/dehydrate).

## Attribution

URL-matching logic (`packages/shared/router-url/src/url-matcher.ts`, inlined as `dist/shared/url-matcher.js`) is derived from [@uirouter/core](https://github.com/ui-router/core) (MIT) — see [LICENSE](./LICENSE).
