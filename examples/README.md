# Examples

This folder contains standalone example projects demonstrating lit-ui-router usage. The tutorial examples escalate in scope — start with **helloworld**, then work outward through the solar system and into the galaxy. **helloworld-buildless** is the first rung again in plain JavaScript, loaded by the browser as written through an import map to [esm.sh](https://esm.sh), with no build step. **helloworld-nudeps** is that same app with its dependencies installed from npm and served from the page's own origin by [nudeps](https://nudeps.dev), with no CDN. **design-system-links** is not a tutorial rung: it is live documentation for one API surface, embedded in the guide that explains it. **hellosolarsystem-mobx** is not a rung either: it is the solar-system rung rebuilt on the MobX bindings, embedded in the pages that document them. Nor is **hellosolarsystem-signals**: it is the solar-system rung with app state and router state joined through [TC39 Signals](https://lit-ui-router.dev/packages/signals), and handed to routed views through [`@lit/context`](https://lit.dev/docs/data/context/). Nor is **hellogalaxy-effect**: it is the galaxy rung rebuilt on [Effect](https://effect.website) and the [Effect bindings](https://lit-ui-router.dev/packages/lit-ui-router-effect), with the resolve-and-scope plugin it also needs inlined as a spike that neither Effect package ships. Nor is **hellogalaxy-signals**: it is the galaxy rung with both Lit signal bindings, `@lit-labs/signals` and [`lit-ui-router-signals`](https://lit-ui-router.dev/packages/lit-ui-router-signals), on one signal graph. Nor is **hellosolarsystem-eleventy**: it is the solar-system rung prerendered to a static site by [Eleventy](https://www.11ty.dev) and [`lit-ui-router-ssr`](https://lit-ui-router.dev/packages/lit-ui-router-ssr), walked through in the [Prerender with Eleventy guide](https://lit-ui-router.dev/guides/prerender-with-eleventy). Nor is **hellosolarsystem-ssr**: it is the same prerender with Vite alone, through `serverRouterPlugin` from `lit-ui-router-ssr/vite`, walked through in the [Prerender with Vite guide](https://lit-ui-router.dev/guides/prerender-with-vite). Nor is **lint-eslint**: it is the consumer wiring of [`eslint-plugin-lit-ui-router`](https://lit-ui-router.dev/packages/eslint-plugin-lit-ui-router), installed from npm exactly as a consumer would, and it renders its own lint report in the page. Nor is **navigation-api**: it is the escape hatch documented on the [Navigation API plugin page](https://lit-ui-router.dev/packages/ui-router-navigation-location-plugin#reaching-past-the-router), a `navigate` listener for the one navigation the router does not own. Nor is **loading-and-error-views**: it is the [Loading and Error Views guide](https://lit-ui-router.dev/guides/loading-and-error-views)'s recipes in one app, built on transition hooks and state `data`. Nor is **urlpattern-shared-routes**: it is the [URLPattern urls](https://lit-ui-router.dev/packages/ui-router-server#urlpattern-urls) section of the `ui-router-server` page as an app, one table of `urlPattern()` states that a server and the client router both match. Nor is **features-tour**: it is the live embed in the home page's [See it run](https://lit-ui-router.dev/#see-it-run) section, its three feature cards paged through one re-entrant state, drawn beside a diagram of the router's state. Nor is **effect-ui-interop**: it pairs a pinned [`@effect/ui`](https://github.com/Effect-TS/ui) preview shell with [`ui-router-effect`](https://lit-ui-router.dev/packages/ui-router-effect) and a Lit `<ui-view>` island on one shared [`ui-router-runtime`](https://lit-ui-router.dev/packages/ui-router-runtime) router.

## StackBlitz Integration

Each example is a self-contained TypeScript project (Vite for the tutorial rungs) designed to run directly on [StackBlitz](https://stackblitz.com/). You can open any example in the table below using the GitHub integration:

```text
https://stackblitz.com/github/simshanith/lit-ui-router/tree/main/examples/<example-name>
```

See [StackBlitz Tips & Best Practices](https://developer.stackblitz.com/guides/integration/open-from-github#tips-best-practices)

### Available Examples

| Example                       | Description                                                                                                                                                                                                                                                            | StackBlitz                                                                                                  |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| **helloworld**                | Ultra-minimal starter: two states with `uiSref`/`uiSrefActive` navigation                                                                                                                                                                                              | [Open](https://stackblitz.com/github/simshanith/lit-ui-router/tree/main/examples/helloworld)                |
| **helloworld-buildless**      | The same starter in plain JavaScript, with no TypeScript and no build step: an import map loads its packages from [esm.sh](https://esm.sh), a CDN that builds npm packages into browser ES modules                                                                     | [Open](https://stackblitz.com/github/simshanith/lit-ui-router/tree/main/examples/helloworld-buildless)      |
| **helloworld-nudeps**         | The same starter with `nudeps`: npm packages self-hosted through a generated import map, no CDN and no build step                                                                                                                                                      | [Open](https://stackblitz.com/github/simshanith/lit-ui-router/tree/main/examples/helloworld-nudeps)         |
| **features-tour**             | The tour in the home page's [See it run](https://lit-ui-router.dev/#see-it-run) section: one state with a `cardId` param, re-entered as its pager steps through the feature cards. Runs on its own, or inside a host page on a fragment shared with the page's anchors | [Open](https://stackblitz.com/github/simshanith/lit-ui-router/tree/main/examples/features-tour)             |
| **hellosolarsystem**          | Solar System tour: route parameters and async `resolve` data with a list/detail flow                                                                                                                                                                                   | [Open](https://stackblitz.com/github/simshanith/lit-ui-router/tree/main/examples/hellosolarsystem)          |
| **hellosolarsystem-mobx**     | The same tour rebuilt on `lit-ui-router-mobx`: an observable router store, reactions, and a computed tour                                                                                                                                                              | [Open](https://stackblitz.com/github/simshanith/lit-ui-router/tree/main/examples/hellosolarsystem-mobx)     |
| **hellosolarsystem-signals**  | The same tour on TC39 Signals with `lit-ui-router-signals` and `@lit/context`: a provided unit signal, the consumed router, and a tab title that follows the route through `ui-router-signals`                                                                         | [Open](https://stackblitz.com/github/simshanith/lit-ui-router/tree/main/examples/hellosolarsystem-signals)  |
| **hellosolarsystem-eleventy** | The same tour prerendered by Eleventy and `lit-ui-router-ssr`: static pages, a 404 page and redirect rules, adopted on boot                                                                                                                                            | [Open](https://stackblitz.com/github/simshanith/lit-ui-router/tree/main/examples/hellosolarsystem-eleventy) |
| **hellosolarsystem-ssr**      | The same tour prerendered by `vite build` alone: `serverRouterPlugin` from `lit-ui-router-ssr` and one prerender script                                                                                                                                                | [Open](https://stackblitz.com/github/simshanith/lit-ui-router/tree/main/examples/hellosolarsystem-ssr)      |
| **hellogalaxy**               | Milky Way explorer: nested states and views, resolve inheritance, and a 3D model-viewer surprise                                                                                                                                                                       | [Open](https://stackblitz.com/github/simshanith/lit-ui-router/tree/main/examples/hellogalaxy)               |
| **hellogalaxy-effect**        | The same explorer rebuilt on Effect: typed resolve inheritance, state-scoped fibers, and interruptible loads                                                                                                                                                           | [Open](https://stackblitz.com/github/simshanith/lit-ui-router/tree/main/examples/hellogalaxy-effect)        |
| **hellogalaxy-signals**       | The same explorer with both Lit signal bindings: a star chart shared by nested views, route-driven crumbs                                                                                                                                                              | [Open](https://stackblitz.com/github/simshanith/lit-ui-router/tree/main/examples/hellogalaxy-signals)       |
| **design-system-links**       | `uiSref` driving a design-system link element (`<sp-link>`): `assignHref: true` vs `'auto'`                                                                                                                                                                            | [Open](https://stackblitz.com/github/simshanith/lit-ui-router/tree/main/examples/design-system-links)       |
| **lint-eslint**               | `eslint-plugin-lit-ui-router` the ESLint-only way, with the lint report rendered in the page                                                                                                                                                                           | [Open](https://stackblitz.com/github/simshanith/lit-ui-router/tree/main/examples/lint-eslint)               |
| **navigation-api**            | `ui-router-navigation-location-plugin` with an app `navigate` listener that holds a link leaving the app                                                                                                                                                               | [Open](https://stackblitz.com/github/simshanith/lit-ui-router/tree/main/examples/navigation-api)            |
| **loading-and-error-views**   | Per-route pending and error views from transition hooks and inherited `data`, a NOWAIT resolve, and retry                                                                                                                                                              | [Open](https://stackblitz.com/github/simshanith/lit-ui-router/tree/main/examples/loading-and-error-views)   |
| **urlpattern-shared-routes**  | One table of `urlPattern()` states shared by a `ui-router-server` server and the client router: the platform's `URLPattern` decides the 200, the 302 and the 404 on both sides, an `int` param included                                                                | [Open](https://stackblitz.com/github/simshanith/lit-ui-router/tree/main/examples/urlpattern-shared-routes)  |
| **effect-ui-interop**         | A pinned `@effect/ui` preview shell reading `ui-router-effect` `routeRef`/`pendingRef` Subscriptions, navigating through a `Command`, and hosting a Lit `<ui-view>` island on one shared `ui-router-runtime` router                                                    | [Open](https://stackblitz.com/github/simshanith/lit-ui-router/tree/main/examples/effect-ui-interop)         |

## What Each Example Teaches

### helloworld

The smallest possible lit-ui-router app.

- Defining states with `LitStateDeclaration` and registering them with the router
- Navigating with the `uiSref` directive
- Highlighting the current route with `uiSrefActive`
- Rendering routed content with inline `html` template components in a `<ui-view>`

### helloworld-buildless

**helloworld** in plain JavaScript, with no build step. The browser loads `public/main.js` as written.

- **An import map** in `public/index.html` resolves `lit`, `@uirouter/core` and `lit-ui-router` to [esm.sh](https://esm.sh), at the exact versions its `package-lock.json` installs; `embeds.test.ts` fails when they drift apart. esm.sh builds each npm package into an ES module a browser can load: `@uirouter/core` arrives as one module, where its published `lib-esm/` files import each other without the file extensions a browser needs. `lit-ui-router`'s URL carries esm.sh's `*` prefix, which leaves its own imports bare for the map to resolve, so the page loads one copy of `lit`
- **No decorators or type annotations:** `customElements.define` registers the shell, and the state declarations are plain objects
- **No bundler.** `public/` is the whole site, served as written by [`serve`](https://github.com/vercel/serve); `npm run build` copies it to `dist/`
- **Still typechecked.** The other npm dependencies are for the editor: `tsconfig.json` checks `main.js` against the published types with `checkJs`, so the editor (StackBlitz included) shows completions, hover types and type errors without a single annotation, and `typecheck:example:helloworld-buildless` enforces it in CI. Nothing at runtime reads `node_modules`

### helloworld-nudeps

**helloworld-buildless** without esm.sh or any other CDN. The browser still loads `public/main.js` as written; its dependencies come from npm and are served from the same origin by [nudeps](https://nudeps.dev).

- **A generated import map.** `lit`, `@uirouter/core` and `lit-ui-router` are ordinary `dependencies`. The `prepare` script runs `nudeps` on every `npm install` or `npm ci`: it copies the packages `main.js` reaches, transitive ones included, into versioned folders under `public/client_modules/`, and writes `importmap.js` beside them. The folder is generated and gitignored; `nudeps.js` holds the settings. No CDN URLs are pinned by hand
- **One classic script.** `public/index.html` loads `client_modules/importmap.js` before the module script. It injects the `<script type="importmap">` and rebases each URL against its own location, so `public/` works under any base path, `/examples/helloworld-nudeps/` on the docs site included
- **A patch for `@uirouter/core` (npm 12 or later).** Core's `lib-esm/` build imports without file extensions (`'./common/queue'`), which bundlers and esm.sh fill in but a browser cannot, and nudeps serves packages as published. `patches/@uirouter/core@6.1.2.patch` adds them, and npm re-applies it on every install through `patchedDependencies`
- **Still typechecked**, as **helloworld-buildless** is: `checkJs` against the published types, enforced by `typecheck:example:helloworld-nudeps`

### features-tour

The live example in the home page's [See it run](https://lit-ui-router.dev/#see-it-run) section: its three feature cards, paged through one state and drawn beside a diagram of the router's state.

- **One re-entrant state:** `card` at `/:cardId`. Moving between cards changes the param, so the router exits and re-enters the state, and a `resolve` on `$transition$` hands the component its card
- **Pagination from `uiSref` links** with `{ cardId }` params: a dot per card between Previous and Next, the current one marked by `uiSrefActive`'s `aria-current="page"`
- A `redirectTo` that sends an unknown `cardId` to the first card
- **Two ways to run it.** `src/tour.ts` holds the elements and the state. `src/main.ts` runs them as a page of their own. `src/embed.ts` exports `mountTour(container, { prefix })`, which runs them inside a host page and returns a function that removes the app and stops its router listening
- **One hash location for both:** `src/replace-aware-hash-location.ts` does two jobs: it replaces history entries when a transition asks, and, given a prefix, it shares the fragment with the page around the app. It honours `{ location: 'replace' }`, which core's hash location pushes, so the pager moves in place. Its `replace` option picks how: `location.replace` for the standalone page, `history.replaceState` plus a dispatched `hashchange` inside a host page, which keeps the host's `history.state`
- **A fragment shared with the host page:** with a `prefix`, the location owns only the fragments that start `#<prefix>/`, so `#see-it-run/views` is a state and `#see-it-run` stays the page's own anchor. `src/state-links.ts` is the host's side of that: a link outside the section that names a state scrolls the section into view, and one inside it moves the app in place, replacing the history entry as the pager does

### hellosolarsystem

A tour of the Sun, all 8 planets, and a beloved dwarf-planet easter egg — real facts (distance, diameter, moons, orbital period) with CSS-gradient orbs log-scaled by diameter. No extra dependencies.

- Route parameters: a `planets` list state and a `planet` detail state at `/planets/:planetId`, keyed by a readable id such as `earth`
- A `redirectTo` function that sends numbered URLs such as `/planets/4` to the named ones
- Fetching data before a state activates with `resolve` and a data service with simulated async latency
- Reading route parameters inside a resolve via `deps: ['$transition$']`
- Consuming resolved data in components through `UIViewInjectedProps`

### hellosolarsystem-mobx

The same states, URLs, resolves and templates as **hellosolarsystem**, rebuilt with the [MobX bindings](https://lit-ui-router.dev/packages/lit-ui-router-mobx). Resolves still arrive as `UIViewInjectedProps`; everything that outlives a single activation is observed instead.

It layers on four things, each answering a different question:

- **Where am I now?** `RouterReactionController` in the un-routed `<app-root>`, which never receives fresh view props. These states are flat, as the vanilla rung's are — nesting is **hellogalaxy**'s lesson — so `uiSrefActive` cannot keep the nav lit on the detail view by itself. The controller selects `RouterStore.includes('planet')`, the observable form of the same primitive, and the nav goes on answering to the route rather than to app state
- **Where have I been, and what did the route resolve?** One `onSuccess` hook records both, because both are facts about the same completed arrival: it reads the state's own resolve and appends a stop. `onSuccess` rather than `onEnter` on purpose — an entering hook fires while the transition is still in flight, and a later hook can still redirect or fail it, so a tour built on `onEnter` can record arrivals that never happened. No component parses a route param
- **What is worth doing outside the component tree?** A plain MobX `reaction` over `RouterStore` drives the tab title. No host, no controller, nothing to re-render — the bindings' store is an ordinary observable, so application code can react to the router without a component in the middle
- **What follows from all that?** `visited` is a `computed` over the trail, so revisiting the list never inflates it. `<planet-list>` selects it through a `ReactionController`; `<app-root>` selects an object off the same store with `equals: compareStructural`, so it re-renders when that selection changes rather than on every stop added

The states are declared `as const` and registered with [`ui-router-registry`](https://lit-ui-router.dev/packages/ui-router-registry), whose `/mobx` entry point types `RouterStore`: `includes('planet')` takes only a registered state name.

It is the minimal layering, not a rewrite: the vanilla example's plumbing stays put and MobX goes only where the router stops helping. The [sample apps](../apps) are the direct side-by-side — two complete builds of the same application, one on `TransitionController` and one on these bindings

### hellosolarsystem-signals

**hellosolarsystem** on [`lit-ui-router-signals`](https://lit-ui-router.dev/packages/lit-ui-router-signals), with the router's `RouterSignals` and the app's own `Signal.State`s read side by side. The states and resolves are the vanilla ones.

- `<app-root>` sits outside every `<ui-view>`, so a `RouterSignalController` selects the body the URL names and renders previous/next links for it. The arrow keys step along the same links.
- The routed list and detail are constructed by the router, so `<app-root>` cannot pass them props. It `@provide`s a distance-unit `Signal.State` instead, and each view `@consume`s it. Context delivers the signal once, when the view connects; the signal carries every change after that, read through `SignalController`, so the provider never re-provides and no request subscribes.
- `<app-root>` `@consume`s `routerContext` from `lit-ui-router/context` for the arrow keys, rather than closing over the module's router. `<ui-router>` answers the request, the same one `RouterSignalController` makes to find the router.
- The detail view's light-travel clock is a `Signal.State` whose `watched`/`unwatched` callbacks start and stop its timer, so the clock runs only while a view reads it.
- `document.title` follows the route through a bare `watchSelection` from `ui-router-signals`, with no component involved.
- The states are declared `as const` and registered with [`ui-router-registry`](https://lit-ui-router.dev/packages/ui-router-registry). Its `/signals` entry point types the `RouterSignals.route` snapshot, so `includes('planet')` narrows `params.planetId` to a string with no cast, and a `TypedStateService` checks the arrow keys' `go('planet', { planetId })`.

### hellosolarsystem-eleventy

**hellosolarsystem** as a static site. The states and resolves are the vanilla ones; the router decides the pages and [Eleventy](https://www.11ty.dev) writes them.

- `src/routes.ts` holds the states as data: names, urls, the redirect, `otherwise` and `strict`. `src/prerender.ts` builds the server's mount from it, and `src/app.ts` spreads it into the states it registers, adding components and resolves, so the two halves can't drift. `src/bodies.ts` holds the solar-system data, which the prerender script also reads to list a path per body.
- One [`prerender()`](https://lit-ui-router.dev/packages/lit-ui-router-ssr) call in `src/prerender.ts` runs before each Eleventy build, in a fresh Node process, and its result becomes Eleventy's global data. It renders each path, the 404 page from the `otherwise` state, and the `legacy` redirect. Its `write` collects the files in memory: the page bodies, `_redirects`, and from `redirectPages()` a page per redirect, whose body is its target.
- Paginated templates in `site/` write each page and redirect page into the layout, which owns the document, and `_redirects` as `prerender()` wrote it.
- The base path is Eleventy's `pathPrefix`: `build.js` passes `--base=` on as `--pathprefix`, and `eleventy.config.js` hands `eleventyConfig.pathPrefix` to the Vite client build, to `prerender()`'s `base` and to the layout's `<base>`.
- `dehydrate: {}` puts each page's resolves in its hydration signature, so `bootstrap()` adopts the served `<ui-view>` without running them again.
- Links bind `href=${srefHref(...)}` and `class=${srefActiveClass(...)}` rather than `uiSref` and `uiSrefActive`, because the server renders attribute parts and skips element parts: the served pages carry working links before the client boots.
- It routes with `pushStateLocationPlugin` on real paths, not the hash. `npm run dev` serves the site with `eleventy --serve`, which rebuilds and renders it again on each save under `src/`.

### hellosolarsystem-ssr

**hellosolarsystem-eleventy** without Eleventy. `vite build` builds the client, then [`serverRouterPlugin`](https://lit-ui-router.dev/guides/prerender-with-vite) runs `src/prerender.ts` in a worker thread and writes the site into `dist/`.

- `src/routes.ts` holds the states as data: names, urls, the redirect, `otherwise` and `strict`. `vite.config.ts` builds the server router from it, and `src/app.ts` spreads it into the states it registers, adding components and resolves, so the two halves can't drift. `src/bodies.ts` holds the solar-system data, which the prerender script also reads to list a path per body.
- `src/prerender.ts` default-exports `definePrerender(...)`, whose options go to `lit-ui-router-ssr`'s `prerender()`. `document` puts each rendered page into the built `index.html` at its `<!--app-->` marker.
- `redirectPages({ redirectsFile: true })` writes `_redirects` and a page per redirect, for hosts that don't read `_redirects`.
- The route table stays at `/`. The script builds its router with `baseHref: site.base`, Vite's `base`, and the rules lines and redirect pages carry the base on their own, so the same script builds the site at any base.
- `src/client.ts` hydrates the prerendered page and turns on the router's transition trace, so the console logs each navigation. After the first page, navigation stays on the client, with no further requests.
- `npm run dev` builds and runs `vite preview`, where the plugin answers `/legacy` with a 302 and an unknown path with the 404 page. `npm run dev:base` does the same under `--base=/solar/`: `/solar/` and `/solar/planets/venus` answer their pages, `/solar/planets/3` answers its redirect page, which sends the browser to `/solar/planets/venus`, `/solar/legacy` answers 302 to `/solar/`, and a path outside `/solar/` gets a 404. `_redirects` reads `/solar/planets/3 /solar/planets/venus 308` for each numbered url, then `/solar/legacy /solar/ 302`.

### hellogalaxy

A Milky Way explorer built on a real star catalog (Sirius, Vega, Polaris, Betelgeuse, Proxima Centauri, and more) with spectral class, constellation, distance, and magnitude data — plus the Smithsonian's 3D scan of Neil Armstrong's spacesuit rendered with [`@google/model-viewer`](https://modelviewer.dev/).

- Nested states via dot notation: `galaxy` → `galaxy.stars` → `galaxy.stars.star`, with `redirectTo` on the parent
- Nested `<ui-view>` elements for a list/detail layout, with slotted fallback content
- Resolve inheritance: the `star` resolve declares `deps: ['$transition$', 'stars']` on the parent state's resolved catalog
- Relative sref targets (`.star`) for linking to child states
- Sibling states: `galaxy.astronaut` renders a 3D model alongside the star explorer, lazy-loading model-viewer via a resolve

### hellogalaxy-effect

The same states, URLs, templates, star catalog and model-viewer as **hellogalaxy**, rebuilt on [Effect](https://effect.website). Resolves still arrive as `UIViewInjectedProps`; what changes is what a resolve, a hook and a state's lifetime are made of. The route ref comes from [`ui-router-effect`](https://lit-ui-router.dev/packages/ui-router-effect) and the controllers that follow it from [`lit-ui-router-effect`](https://lit-ui-router.dev/packages/lit-ui-router-effect), both installed from npm. The plugin that bridges the rest — `src/effect-plugin.ts` — is inlined in the example on purpose: it is a spike that neither package ships, so it consumes `effect` directly and touches only public `@uirouter/core` API.

It layers on four things, each answering a different question:

- **Who provides what?** `galaxy.stars` resolves its catalog with `provide(StarCatalog, ...)` — a resolve whose token is the `Context.Service`'s key. `galaxy.stars.star` then writes `const catalog = yield* StarCatalog` with no `deps` array at all: the plugin builds a `Context` from every service-tagged resolve already resolved on the path, plus a `CurrentTransition` service, and provides it to the child's Effect. An unknown `:starId` is a typed `StarNotFound`, caught with `Effect.catchTag` in a hook-bridge `onBefore` that returns a `TargetState` redirect instead of a failed transition
- **What lives as long as a state?** A `scoped` property on the declaration, bracketed on `onSuccess` only — never `onEnter`/`onExit`, which fire while the transition can still be superseded. `galaxy` opens an observatory session for the whole visit; `galaxy.stars.star` forks a one-second ticker into its own `Scope`. Star-to-star navigation closes and reopens the child scope while the session above it survives, and leaving for the astronaut releases only the star's
- **What happens when the user changes their mind mid-load?** The astronaut resolve is an Effect: the model-viewer import, then the ~9 MB `.glb` itself, downloaded with `effect/http`'s `HttpClient` under `Effect.timeout` and a short retry `Schedule`. The bytes become a blob URL the view hands to `<model-viewer src>`, so the model crosses the network once and the state's `scoped` bracket revokes it on exit. Every hook effect and every resolve for a transition is forked into a per-transition `FiberSet`, interrupted the moment another transition **starts** — a transition's own promise only rejects once its in-flight resolves settle, which is far too late to abort them, and `onStart` rather than `onCreate` because core creates a transition before deciding it duplicates the one already running. So clicking Astronaut then Stars aborts the download rather than racing it, and clicking Astronaut twice does not abort itself
- **Where am I now?** `lit-ui-router-effect`'s `RouterRefController` in the un-routed `<app-root>`, which never receives fresh view props. It follows the package's route ref — a `SubscriptionRef` fed from one `onSuccess` hook — and selects `route.includes('galaxy.stars')` so the marker stays lit on the nested detail view — the same reasoning as the MobX rung, on a stream instead of a reaction. `<star-detail>` and `<fiber-log>` follow the example's own refs through the base `RefController`, on the app's `ManagedRuntime`

The states are declared `as const` and registered with [`ui-router-registry`](https://lit-ui-router.dev/packages/ui-router-registry), whose `/effect` entry point types the route ref: `route.includes('galaxy.stars')` and the hook's `TypedStateService` redirect take only registered state names.

`<fiber-log>` at the foot of the page renders the plugin's log ref, so every scope open and close, every resolve start, finish and interruption is visible in the order the fibers ran them.

It is the minimal layering, not a rewrite: the vanilla rung's plumbing stays put and Effect goes only where the router stops helping

### hellogalaxy-signals

**hellogalaxy** with a star chart. The two Lit signal bindings share one `signal-polyfill` graph. States, URLs and resolves are unchanged.

- The `charted` set is a `signal` from [`@lit-labs/signals`](https://www.npmjs.com/package/@lit-labs/signals). The star detail's toggle writes it, and the star list reads it through a `SignalController` from [`lit-ui-router-signals`](https://lit-ui-router.dev/packages/lit-ui-router-signals). The list stays mounted while `galaxy.stars.star` changes beneath it.
- The `galaxy` shell is a `SignalWatcher`. It binds a `computed` summary of the chart with `watch()`, so charting a star updates that text node and never re-renders the shell.
- The shell's own view props never change while its children do. A `RouterSignalController` builds its breadcrumb from `RouterSignals.current`, and the star's crumb takes its label from the transition's resolved `star` rather than a second lookup.
- The states are declared `as const` and registered with [`ui-router-registry`](https://lit-ui-router.dev/packages/ui-router-registry), whose `/signals` entry point types the `RouterSignals.route` snapshot by their names and params.

### design-system-links

Three links to two states, printing each element's live `href` attribute: an [`<sp-link>`](https://opensource.adobe.com/spectrum-web-components/components/link/) with `assignHref: true`, the same element with `'auto'`, and a plain `<a>` with `'auto'`. All three navigate; only the `href` differs. Embedded in the [Design System Links guide](https://lit-ui-router.dev/guides/design-system-links).

- `assignHref: true` — the escape hatch for a custom element that declares its own `href`
- `assignHref: 'auto'` — writes the attribute only to `<a>`, `<area>` and SVG `<a>`
- Spectrum Web Components (`@spectrum-web-components/link` + `theme`) as a real published design system, npm-installed like every other example dependency

### lint-eslint

A Vite project that lints itself: the same small lit app as **helloworld**, an `eslint.config.js` wired the way the [plugin README](../packages/eslint-plugin-lit-ui-router/README.md) documents, and a `<lint-report>` panel under the nav showing what ESLint found.

- `litA11y.configs.recommended` first, then `...litUiRouter.configs.recommended` — ours turns `lit-a11y/anchor-is-valid` off and enables `lit-ui-router/anchor-is-valid`
- `settings.linkElements: ['sp-link']` — the design system's link element declared once for both rules that ask whether a tag is a link, with its own ✓/✗ pair in the gallery
- `typescript-eslint` over `src/**/*.ts`, syntax-only: the rule reads the template AST, never type information
- `typescript` pinned to the 6 line, because typescript-eslint needs the TypeScript JS API that TS 7 no longer ships
- A local Vite plugin in `vite.config.ts` (no extra dependency) serving a `virtual:lint-report` module: `ESLint#lintFiles()` in its `load` hook, re-run on save via `server.reloadModule`, baked into `dist` by `vite build`
- Two views of the same results on a tab strip: a data-only `<lint-report>` lit element, and an `<iframe>` of ESLint's own built-in `html` formatter
- `uiSref` anchors that lint clean, with the positive control written up in the example's README
- `lint:tap` (one TAP line per file) alongside the plain `lint`, and `lint:watch` (chokidar-cli + `eslint-formatter-pretty`) as the terminal-only alternative to the dev server

The oxlint wiring (`jsPlugins` in `.oxlintrc.json`) has no example of its own: this monorepo's root config already lints every example with it, and oxlint ships native bindings with no `wasm32-wasi` build, so it cannot run on StackBlitz at all.

### navigation-api

An inbox on [`ui-router-navigation-location-plugin`](https://lit-ui-router.dev/packages/ui-router-navigation-location-plugin), with a draft field kept outside the `<ui-view>` and a log of every Navigation API event. Embedded in the plugin page's [Reaching past the router](https://lit-ui-router.dev/packages/ui-router-navigation-location-plugin#reaching-past-the-router) section, which says when an app's own `navigate` listener is correct and when it is a smell.

- **The navigation the router does not own.** Sign out is a plain `<a href>` to `signed-out.html`, a static page in `public/`. The router never sees it, so the app's `navigate` listener holds it with `preventDefault()` while the draft is unsaved, and "Leave anyway" re-issues it with an `info` the listener lets through. `beforeunload` covers the typed URL and the closed tab, which never fire `navigate`
- **The navigations the router does own.** Inbox and Archive are `uiSref` links. The listener only logs them, recognised with `isUIRouterNavigateEvent`; the plugin intercepts them itself
- **Work scoped to a navigation.** The plugin's `intercept` option runs a simulated prefetch on each router navigation, bound to `event.signal`, so a navigation that supersedes it aborts it and the log shows the `AbortError`
- **A static host.** `<base href="%BASE_URL%">` gives the plugin the embed's path prefix, and the one state keeps its URLs on that path with a `?folder` query parameter, so a reload or a back into the app never asks the host for a path it does not serve
- **No Navigation API.** The page says so and stops; an app falls back to `pushStateLocationPlugin`, which has no `navigate` event to listen to

### loading-and-error-views

Three pages behind a simulated server, with a _Fail requests_ checkbox that makes every request reject and a _Fast requests_ checkbox that answers in 200 ms instead of 1200 ms. Embedded in the [Loading and Error Views guide](https://lit-ui-router.dev/guides/loading-and-error-views).

- **Pending views.** A `TransitionController` in the shell observes `onStart` and clears its flag when the transition's `promise` settles, on success or failure. While it is set past a short delay, the shell hides the `<ui-view>` and renders the pending view the target state's `data.pending` names, or a default spinner, and keeps it for a minimum display time once shown
- **Inherited `data`.** `account` names a skeleton and an `account.error` state in its `data`; `account.profile` and `account.activity` inherit both, while the top-level `report` falls back to the shell's spinner and the `error` state
- **Error views.** An `onError` hook sends a transition whose resolve rejected to the error state its target inherits, with the failed `TargetState` as a param and `{ location: false }`. The error view's Retry is a new transition to that target
- **NOWAIT.** `account.activity`'s resolve does not hold the transition: the view renders the promise with `until()`, shows a skeleton, and retries a rejection in place with `stateService.reload`

### urlpattern-shared-routes

A route table of [`urlPattern()`](https://lit-ui-router.dev/packages/ui-router-server#urlpattern-urls) states in `src/routes.ts`, imported by a server and by the client router. Both match each url with the platform's `URLPattern`, so the status the server answers and the state the client renders come from one engine. Embedded in the `ui-router-server` page's [URLPattern urls](https://lit-ui-router.dev/packages/ui-router-server#urlpattern-urls) section.

- **The table.** `planets` at `/`, `planet` at `/planets/:position` with `position` typed `int`, `legacy` at `/solar-system` redirecting to `planets`, and a url-less `notFound`. It holds no components, so the server can import it
- **The server.** `src/server.ts` compiles the table into a mount with `urlPatternCompiler` from [`ui-router-server`](https://lit-ui-router.dev/packages/ui-router-server). `vite.config.ts` hands that router to `serverRouterPlugin`, so `npm run dev` answers `/planets/3` with the shell at 200, `/solar-system` with a 302 to `/`, and `/planets/abc` with the shell at 404
- **The client.** `src/main.ts` applies `urlPatternPlugin`, spreads each entry into a state and adds its view. `/planets/3` renders with `position` as the number `3`; `/planets/abc` matches no state and renders `notFound`
- **Both answers on the page.** `src/server.ts` also wraps the router in `createFetchHandler`, the `Request` to `Response` function a Worker, Deno or Bun would serve. The page calls it for every url it sends to the client router and prints the status beside the state. A browser has `URLPattern` too, so the embed on the docs site, a static host with no server of its own, still shows what a server answers
- **A static host.** The docs site serves the built example as files, so there a reload on `/planets/3` asks a host that has no such file and gets its 404. Under `npm run dev` the server router answers the reload
- **`/planets/9`.** It is an `int`, so both sides match it and the view says there is no ninth planet. The table types a param; which values exist is the app's data
- **No `URLPattern`.** `src/polyfill.ts` loads [`urlpattern-polyfill`](https://www.npmjs.com/package/urlpattern-polyfill) when there is no global `URLPattern`, as in Node before 24 and older browsers. `vite.config.ts` and `src/main.ts` import it first, because the server module compiles its mount as it loads

### effect-ui-interop

A hybrid [`@effect/ui`](https://github.com/Effect-TS/ui) + [`ui-router-effect`](https://lit-ui-router.dev/packages/ui-router-effect) showcase where one `UIRouterLit` instance from `lit-ui-router/runtime` (backed by [`ui-router-runtime`](https://lit-ui-router.dev/packages/ui-router-runtime) with `pushStateLocationPlugin` and `urlRulesPlugin`) owns the state tree and browser URL, `@effect/ui` owns the shell, and a Lit web component island renders routed views — with zero `@uirouter/core` in app source or the built bundle.

- **Preview snapshot pin.** `@effect/ui` is experimental and not yet published on npm, so this example pins an exact `pkg.pr.new` commit snapshot: `6679263b0b1ee6560c71656d39a2ae559b06a27c` (`https://pkg.pr.new/Effect-TS/ui/@effect/ui@6679263b0b1ee6560c71656d39a2ae559b06a27c`). No published workspace package depends on it.
- **Subscriptions over `ui-router-effect`.** `AppShell` subscribes to `SubscriptionRef.changes(routeRef(router))` and `SubscriptionRef.changes(pendingRef(router))` through `Subscription.make`, reading the router from an Effect `RouterService` `Layer`. Station routes simulate a 240 ms async `onEnter` hook so `pendingRef` visibly reports the in-flight target in the `@effect/ui` shell.
- **Command-driven navigation.** Nav buttons in `@effect/ui` dispatch a `Navigate` `Command.Service` (`mode: 'switch'`) calling a local `go` stand-in in `src/router.ts` until `ui-router-effect` exports `go` (it aborts `promise.transition` on fiber interruption and normalizes rejections by `RejectType`; the `Navigate` Command treats superseded and aborted transitions as non-failures). `@effect/ui`'s own `BrowserRouter` is not used: `ui-router-runtime` owns URL synchronization and transitions (`urlService.onChange` forwards `popstate` to `urlService.sync` until `urlService.listen()` ships).
- **Hybrid Lit island.** `Html.customElement` binds `<lit-router-island>` with a typed `.router` property and hands it the same `UIRouterLit` instance (`lit-ui-router/runtime`). Inside its Shadow DOM, `<ui-router>` and `<ui-view>` render the routed Lit components and `uiSref` links; clicking either an `@effect/ui` Command button or a Lit `uiSref` link keeps both frameworks and the URL in sync.
- **A static host.** `<base href="%BASE_URL%">` gives `pushStateLocationPlugin` the embed's path prefix; overview lives at `/` so reloads on the initial page stay valid, while reloading directly on `/stations/:stationId` or `/alerts` on a static host without a fallback returns 404.
- **Refreshing the pin.** Replace the commit SHA in `examples/effect-ui-interop/package.json`, then regenerate the lockfile and re-run the checks:

```bash
npm install --prefix examples/effect-ui-interop
mise exec -- turbo run build typecheck lint test format:check --filter=examples
mise exec -- turbo run build:embeds --filter=examples
```

- **Caveats.** pkg.pr.new deletes snapshot tarballs (objects six or more months old, and objects over a month old that have gone a month without a download), so this pin (commit dated 2026-11-30) stops installing by about 2027-05-30 at the latest and must be refreshed before then; the commit itself remains in the Effect-TS/ui git history. Dependabot cannot update a URL dependency. `@effect/ui` is a moving pre-release whose APIs may change across snapshots; its TypeScript surface requires `"exactOptionalPropertyTypes": true` in `tsconfig.json` and `effect ^4.1.4` as a peer; and npm 12 blocks remote tarball URLs by default, so `examples/effect-ui-interop/.npmrc` scopes `allow-remote=root` strictly to this example.

## Running Locally

To run an example locally:

```bash
cd examples/<example-name>
npm install
npm run dev
```

Every example logs each transition to the browser console with `router.trace.enable('TRANSITION')`, called right after the location plugin. **hellosolarsystem**, **hellosolarsystem-signals**, **hellogalaxy**, **hellogalaxy-effect** and **hellogalaxy-signals** also load the [`ui-router-devtools`](https://lit-ui-router.dev/packages/ui-router-devtools) panel when the page url has `?devtools` before the `#`, as in `http://localhost:5173/?devtools#/galaxy/stars`.

The lint example runs the same way; `npm run lint` gives you the same report in the terminal, and `npm run lint:watch` re-lints on save without a browser.

In the monorepo, a root `pnpm install` also installs each example's own npm dependencies via this package's `postinstall` hook. pnpm skips lifecycle scripts when the workspace is already up to date, so to restore a manually deleted `examples/<example-name>/node_modules` run the hook directly:

```bash
pnpm --filter examples postinstall
# or a single example:
pnpm --filter examples example:install:<example-name>
```

`pnpm --filter examples lint:examples` fans out over each example's own `lint` script; `lint:oxlint` is one `oxlint` pass against the repo's root config, which covers every example with the same plugin rule. `turbo run lint` runs both.

## Docs Embeds

Each example is also built for the docs site (`turbo run build:embeds --filter=examples`) and embedded same-origin at `/examples/<example-name>/`. The docs reserve the embed's height up front — before the iframe loads, so the page doesn't shift when the example paints — from the `EXAMPLES` map in `www/lit-ui-router.dev/.vitepress/theme/components/examples.ts`.

Changing what an example renders can outgrow that reservation, which shows up as a scrollbar inside the embed. Reservations are capped (see `examples/embeds.ts`); an example taller than the cap reserves the cap and scrolls inside the embed. Measure it:

```bash
turbo run check:embeds --filter=@www/lit-ui-router.dev
```

It drives every state each built example's own links reach, in headless Chromium at the docs content column, and reports the tallest against the declared height — with the value to use when one no longer fits. Text wraps at engine-specific metrics, so the numbers are host-dependent by a percent or so; that is why the reservations carry slack and why this is a local check rather than a CI gate.

## Project Structure

Every example follows the same structure (the lint example adds `eslint.config.js`; **helloworld-buildless** has `public/index.html` and `public/main.js` in place of `index.html`, `src/main.ts` and `vite.config.ts`; **hellosolarsystem-eleventy** has `build.js`, `eleventy.config.js`, `render.js` and Eleventy's input in `site/` in place of `index.html`, with `src/prerender.ts` and `src/client.ts` as its two entries; **hellosolarsystem-ssr** has the same two entries, with `src/client.ts` loaded from `index.html`):

```text
<example-name>/
├── index.html          # Entry HTML file
├── package.json        # Dependencies and scripts
├── tsconfig.json       # TypeScript configuration
├── vite.config.ts      # Vite configuration
└── src/
    └── main.ts         # Application entry point
```
