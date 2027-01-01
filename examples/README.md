# Examples

This folder contains standalone example projects demonstrating lit-ui-router usage. The tutorial examples escalate in scope — start with **helloworld**, then work outward through the solar system and into the galaxy. **helloworld-buildless** is the first rung again in plain JavaScript, loaded by the browser as written through an import map to [esm.sh](https://esm.sh), with no build step. **helloworld-buildless-runtime** is its sibling on the experimental `ui-router-runtime`, whose published files load straight from [jsDelivr](https://www.jsdelivr.com), with no CDN-side rewriting. **helloworld-nudeps** is **helloworld-buildless** with its dependencies installed from npm and served from the page's own origin by [nudeps](https://nudeps.dev), with no CDN, and its router built from the experimental `ui-router-runtime`. **helloworld-runtime** is the first rung once more, experimentally: its router is built from the modular [`ui-router-runtime`](https://lit-ui-router.dev/packages/ui-router-runtime) through `lit-ui-router/runtime`, with no `@uirouter/core` in the bundle. **design-system-links** is not a tutorial rung: it is live documentation for one API surface, embedded in the guide that explains it. **hellosolarsystem-mobx** is not a rung either: it is the solar-system rung rebuilt on the MobX bindings, embedded in the pages that document them. Nor is **hellosolarsystem-signals**: it is the solar-system rung with app state and router state joined through [TC39 Signals](https://lit-ui-router.dev/packages/signals), and handed to routed views through [`@lit/context`](https://lit.dev/docs/data/context/). Nor is **hellogalaxy-effect**: it is the galaxy rung rebuilt on [Effect](https://effect.website) and the [Effect bindings](https://lit-ui-router.dev/packages/lit-ui-router-effect). Nor is **hellogalaxy-effect-ui**: it is the galaxy rung drawn by Effect UI in place of Lit. Nor is **hellogalaxy-signals**: it is the galaxy rung with both Lit signal bindings, `@lit-labs/signals` and [`lit-ui-router-signals`](https://lit-ui-router.dev/packages/lit-ui-router-signals), on one signal graph. Nor is **hellosolarsystem-eleventy**: it is the solar-system rung prerendered to a static site by [Eleventy](https://www.11ty.dev) and [`lit-ui-router-ssr`](https://lit-ui-router.dev/packages/lit-ui-router-ssr), walked through in the [Prerender with Eleventy guide](https://lit-ui-router.dev/guides/prerender-with-eleventy). Nor is **hellosolarsystem-ssr**: it is the same prerender with Vite alone, through `serverRouterPlugin` from `lit-ui-router-ssr/vite`, walked through in the [Prerender with Vite guide](https://lit-ui-router.dev/guides/prerender-with-vite). Nor is **lint-eslint**: it is the consumer wiring of [`eslint-plugin-lit-ui-router`](https://lit-ui-router.dev/packages/eslint-plugin-lit-ui-router), installed from npm exactly as a consumer would, and it renders its own lint report in the page. Nor is **navigation-api**: it is the escape hatch documented on the [Navigation API plugin page](https://lit-ui-router.dev/packages/ui-router-navigation-location-plugin#reaching-past-the-router), a `navigate` listener for the one navigation the router does not own. Nor is **loading-and-error-views**: it is the [Loading and Error Views guide](https://lit-ui-router.dev/guides/loading-and-error-views)'s recipes in one app, built on transition hooks and state `data`. Nor is **urlpattern-shared-routes**: it is the [URLPattern urls](https://lit-ui-router.dev/packages/ui-router-server#urlpattern-urls) section of the `ui-router-server` page as an app, one table of `urlPattern()` states that a server and the client router both match. Nor is **uirouter-react**: it runs the framework-agnostic companion packages on [`@uirouter/react`](https://ui-router.github.io/react/) with no Lit installed, the proof behind the [Staying on UI-Router guide](https://lit-ui-router.dev/guides/staying-on-ui-router). Nor is **features-tour**: it is the live embed in the home page's [See it run](https://lit-ui-router.dev/#see-it-run) section, its three feature cards paged through one re-entrant state, drawn beside a diagram of the router's state.

## StackBlitz Integration

Each example is a self-contained TypeScript project (Vite for the tutorial rungs) designed to run directly on [StackBlitz](https://stackblitz.com/). You can open any example in the table below using the GitHub integration:

```text
https://stackblitz.com/github/simshanith/lit-ui-router/tree/main/examples/<example-name>
```

See [StackBlitz Tips & Best Practices](https://developer.stackblitz.com/guides/integration/open-from-github#tips-best-practices)

### Available Examples

| Example                          | Description                                                                                                                                                                                                                                                            | StackBlitz                                                                                                     |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| **helloworld**                   | Ultra-minimal starter: two states with `uiSref`/`uiSrefActive` navigation                                                                                                                                                                                              | [Open](https://stackblitz.com/github/simshanith/lit-ui-router/tree/main/examples/helloworld)                   |
| **helloworld-buildless**         | The same starter in plain JavaScript, with no TypeScript and no build step: an import map loads its packages from [esm.sh](https://esm.sh), a CDN that builds npm packages into browser ES modules                                                                     | [Open](https://stackblitz.com/github/simshanith/lit-ui-router/tree/main/examples/helloworld-buildless)         |
| **helloworld-buildless-runtime** | Experimental: the no-build starter on the modular `ui-router-runtime`, loaded as plain published files from [jsDelivr](https://www.jsdelivr.com) through an import map, with no CDN-side rewriting or bundling                                                         | [Open](https://stackblitz.com/github/simshanith/lit-ui-router/tree/main/examples/helloworld-buildless-runtime) |
| **helloworld-nudeps**            | The same starter with `nudeps`: npm packages self-hosted through a generated import map, no CDN and no build step, on the experimental `ui-router-runtime`                                                                                                             | [Open](https://stackblitz.com/github/simshanith/lit-ui-router/tree/main/examples/helloworld-nudeps)            |
| **helloworld-runtime**           | Experimental: the same starter with its router built from the modular `ui-router-runtime` through `lit-ui-router/runtime`, with a hash location and url rules as plugins, and no `@uirouter/core` in the bundle                                                        | [Open](https://stackblitz.com/github/simshanith/lit-ui-router/tree/main/examples/helloworld-runtime)           |
| **features-tour**                | The tour in the home page's [See it run](https://lit-ui-router.dev/#see-it-run) section, on the experimental `ui-router-runtime`: one state with a `cardId` param, re-entered as its pager steps through the cards. Runs alone or in a host page, sharing its fragment | [Open](https://stackblitz.com/github/simshanith/lit-ui-router/tree/main/examples/features-tour)                |
| **hellosolarsystem**             | Solar System tour: route parameters and async `resolve` data with a list/detail flow                                                                                                                                                                                   | [Open](https://stackblitz.com/github/simshanith/lit-ui-router/tree/main/examples/hellosolarsystem)             |
| **hellosolarsystem-mobx**        | The same tour rebuilt on `lit-ui-router-mobx`: an observable router store, reactions, and a computed tour                                                                                                                                                              | [Open](https://stackblitz.com/github/simshanith/lit-ui-router/tree/main/examples/hellosolarsystem-mobx)        |
| **hellosolarsystem-signals**     | The same tour on TC39 Signals with `lit-ui-router-signals` and `@lit/context`: a provided unit signal, the consumed router, and a tab title that follows the route through `ui-router-signals`                                                                         | [Open](https://stackblitz.com/github/simshanith/lit-ui-router/tree/main/examples/hellosolarsystem-signals)     |
| **hellosolarsystem-eleventy**    | The same tour prerendered by Eleventy and `lit-ui-router-ssr`: static pages, a 404 page and redirect rules, adopted on boot                                                                                                                                            | [Open](https://stackblitz.com/github/simshanith/lit-ui-router/tree/main/examples/hellosolarsystem-eleventy)    |
| **hellosolarsystem-ssr**         | The same tour prerendered by `vite build` alone: `serverRouterPlugin` from `lit-ui-router-ssr` and one prerender script                                                                                                                                                | [Open](https://stackblitz.com/github/simshanith/lit-ui-router/tree/main/examples/hellosolarsystem-ssr)         |
| **hellogalaxy**                  | Milky Way explorer: nested states and views, resolve inheritance, and a 3D model-viewer surprise                                                                                                                                                                       | [Open](https://stackblitz.com/github/simshanith/lit-ui-router/tree/main/examples/hellogalaxy)                  |
| **hellogalaxy-effect**           | The same explorer rebuilt on Effect, over the modular `ui-router-runtime`: resolves and hooks as Effects, state-scoped fibers, and interruptible loads                                                                                                                 | [Open](https://stackblitz.com/github/simshanith/lit-ui-router/tree/main/examples/hellogalaxy-effect)           |
| **hellogalaxy-effect-ui**        | Experimental: the same explorer drawn by Effect UI, the `effect/ui` modules, in place of Lit, over the modular `ui-router-runtime`'s states and urls through `ui-router-effect`                                                                                        | [Open](https://stackblitz.com/github/simshanith/lit-ui-router/tree/main/examples/hellogalaxy-effect-ui)        |
| **hellogalaxy-signals**          | The same explorer with both Lit signal bindings: a star chart shared by nested views, route-driven crumbs                                                                                                                                                              | [Open](https://stackblitz.com/github/simshanith/lit-ui-router/tree/main/examples/hellogalaxy-signals)          |
| **design-system-links**          | `uiSref` driving a design-system link element (`<sp-link>`): `assignHref: true` vs `'auto'`                                                                                                                                                                            | [Open](https://stackblitz.com/github/simshanith/lit-ui-router/tree/main/examples/design-system-links)          |
| **lint-eslint**                  | `eslint-plugin-lit-ui-router` the ESLint-only way, with the lint report rendered in the page                                                                                                                                                                           | [Open](https://stackblitz.com/github/simshanith/lit-ui-router/tree/main/examples/lint-eslint)                  |
| **navigation-api**               | `ui-router-navigation-location-plugin` with an app `navigate` listener that holds a link leaving the app                                                                                                                                                               | [Open](https://stackblitz.com/github/simshanith/lit-ui-router/tree/main/examples/navigation-api)               |
| **loading-and-error-views**      | Per-route pending and error views from transition hooks and inherited `data`, a NOWAIT resolve, and retry                                                                                                                                                              | [Open](https://stackblitz.com/github/simshanith/lit-ui-router/tree/main/examples/loading-and-error-views)      |
| **urlpattern-shared-routes**     | One table of `urlPattern()` states shared by a `ui-router-server` server and the client router: the platform's `URLPattern` decides the 200, the 302 and the 404 on both sides, an `int` param included                                                                | [Open](https://stackblitz.com/github/simshanith/lit-ui-router/tree/main/examples/urlpattern-shared-routes)     |
| **uirouter-react**               | `@uirouter/react` with no Lit: `ui-router-navigation-location-plugin`, `ui-router-signals`, and `ui-router-registry` on a React router                                                                                                                                 | [Open](https://stackblitz.com/github/simshanith/lit-ui-router/tree/main/examples/uirouter-react)               |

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

### helloworld-buildless-runtime

**helloworld-buildless** on the experimental modular runtime, loaded as plain files. The `lib-esm/` files of `@uirouter/core` import each other without file extensions, so **helloworld-buildless** goes through a CDN that rewrites them. The files of `ui-router-runtime` import each other with extensions, so a browser loads them exactly as published: every version is exact, and integrity hashes are possible.

- **An import map of published files.** `public/index.html` maps each bare specifier that the app and its packages import to a file or folder on [jsDelivr](https://www.jsdelivr.com), transitive packages included, at the versions its `package-lock.json` installs. `embeds.test.ts` fails when they drift apart, on a version range, and on a `+esm` URL, which is jsDelivr's own bundle
- **No integrity hashes in the page.** They work here, through the import map's `integrity` key, because the files never change. They are left out because the page loads about 90 modules, and each version bump would regenerate the hashes of that package's files
- **The same router setup as helloworld-runtime:** a hash location and url rules as plugins, from `ui-router-runtime`. `@uirouter/core` is installed as `lit-ui-router`'s peer and never loaded
- **Plain JavaScript, still typechecked**, as **helloworld-buildless** is: `checkJs` against the published types, enforced by `typecheck:example:helloworld-buildless-runtime`

### helloworld-nudeps

**helloworld-buildless** without esm.sh or any other CDN. The browser still loads `public/main.js` as written; its dependencies come from npm and are served from the same origin by [nudeps](https://nudeps.dev).

- **A generated import map.** `lit`, `lit-ui-router` and `ui-router-runtime` are ordinary `dependencies`. The `prepare` script runs `nudeps` on every `npm install` or `npm ci`: it copies the packages `main.js` reaches, transitive ones included, into versioned folders under `public/client_modules/`, and writes `importmap.js` beside them. The folder is generated and gitignored; `nudeps.js` holds the settings. No CDN URLs are pinned by hand
- **One classic script.** `public/index.html` loads `client_modules/importmap.js` before the module script. It injects the `<script type="importmap">` and rebases each URL against its own location, so `public/` works under any base path, `/examples/helloworld-nudeps/` on the docs site included
- **The router from `ui-router-runtime`, as published.** The runtime's ES modules import each other with the file extensions a browser needs, so nudeps serves them unpatched; core's `lib-esm/` files leave the extensions out. `main.js` adds `hashLocationPlugin`, `urlRulesPlugin` and `tracePlugin` to the `UIRouterLit` from `lit-ui-router/runtime`. `@uirouter/core` stays installed as `lit-ui-router`'s required peer, and the browser loads none of it. nudeps warns on install that it could not trace `lit-ui-router`'s exports: it also reads the root entry, which imports core, and nothing here needs that entry
- **Still typechecked**, as **helloworld-buildless** is: `checkJs` against the published types, enforced by `typecheck:example:helloworld-nudeps`

### helloworld-runtime

**helloworld** on the experimental modular runtime. Its [README](helloworld-runtime/README.md) lists what differs and compares the two bundles; [#2636](https://github.com/simshanith/lit-ui-router/issues/2636) tracks the runtime.

- **A router assembled from plugins.** `UIRouterLit` from `lit-ui-router/runtime` starts with views only; `hashNavigationLocationPlugin`, with `hashHistoryLocationPlugin` as its fallback, and `urlRulesPlugin` from `ui-router-runtime` add the location and the urls, and `router.start()` listens for Back and Forward
- **The runtime's types by import.** `lit-ui-router/runtime/types` types `<ui-router>`, `<ui-view>` and the router in `routerContext` for the runtime entry
- **Smaller bundle.** No `@uirouter/core` code is bundled, though it stays installed as `lit-ui-router`'s peer

### features-tour

The live example in the home page's [See it run](https://lit-ui-router.dev/#see-it-run) section: its three feature cards, paged through one state and drawn beside a diagram of the router's state.

- **One re-entrant state:** `card` at `/:cardId`. Moving between cards changes the param, so the router exits and re-enters the state, and a `resolve` on `$transition$` hands the component its card
- **Pagination from `uiSref` links** with `{ cardId }` params: a dot per card between Previous and Next, the current one marked by `uiSrefActive`'s `aria-current="page"`
- A `redirectTo` that sends an unknown `cardId` to the first card
- **A router on the experimental runtime.** It's built from [`ui-router-runtime`](https://lit-ui-router.dev/packages/ui-router-runtime) through `lit-ui-router/runtime`, as **helloworld-runtime**'s is: `urlRulesPlugin` adds the urls, `resolvesPlugin` the `resolve` and the `onSuccess` hook's `transition.injector()`, and the location is the example's own plugin. No `@uirouter/core` is in the bundle; it stays in `package.json` as `lit-ui-router`'s required peer
- **Two ways to run it.** `src/tour.ts` holds the elements and the state. `src/main.ts` runs them as a page of their own. `src/embed.ts` exports `mountTour(container, { prefix })`, which runs them inside a host page and returns a function that removes the app and stops its router listening
- **One hash location for both:** `src/replace-aware-hash-location.ts` does two jobs: it replaces history entries when a transition asks, so the pager moves in place, and, given a prefix, it shares the fragment with the page around the app. It implements the runtime's `LocationServices` itself. Its `replace` option picks how: `location.replace` for the standalone page, `history.replaceState` plus a dispatched `hashchange` inside a host page, which keeps the host's `history.state`
- **A fragment shared with the host page:** with a `prefix`, the location owns only the fragments that start `#<prefix>/`, so `#see-it-run/views` is a state and `#see-it-run` stays the page's own anchor. `src/state-links.ts` is the host's side of that: a link outside the section that names a state scrolls the section into view, and one inside it moves the app in place, replacing the history entry as the pager does. Both write only while the address is the page they belong to, so a click on the pager or on a state link in the section leaves the next page's URL alone while the host loads that page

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
- `src/prerender.ts` default-exports `definePrerender(...)`, whose options go to `lit-ui-router-ssr`'s `prerender()`. The script sets no `document`, so the default one puts each rendered page into the built `index.html` at its `<!--app-->` marker.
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

The same states, URLs, templates, star catalog and model-viewer as **hellogalaxy**, rebuilt on [Effect](https://effect.website). Resolves still arrive as `UIViewInjectedProps`; what changes is what a resolve, a hook and a state's lifetime are made of. All three come from [`ui-router-effect`](https://lit-ui-router.dev/packages/ui-router-effect), and the controllers that follow the route from [`lit-ui-router-effect`](https://lit-ui-router.dev/packages/lit-ui-router-effect), both installed from npm. The router is the modular [`ui-router-runtime`](https://lit-ui-router.dev/packages/ui-router-runtime)'s, through `lit-ui-router/runtime`, with no `@uirouter/core` in the bundle; the runtime is 0.x, so its minors can break.

`src/main.ts` adds `urlRulesPlugin`, `resolvesPlugin`, `tracePlugin` and `hashLocationPlugin` to the headless router, before it registers a state or an Effect. `@uirouter/core` stays a dependency because `lit-ui-router` and `lit-ui-router-effect` require it as a peer and `ui-router-registry` takes its types from it.

It layers on four things, each answering a different question:

- **Who provides what?** `galaxy.stars` declares its catalog with `effectResolve('catalog', ...)`, an Effect that asks for the `StarsApi` service; `declaredResolves(router)` runs every such declaration on the app's `ManagedRuntime`, which provides it. `galaxy.stars.star` inherits the catalog the router's own way, with `deps: ['catalog']` and `injector.get`. An unknown `:starId` is a typed `StarNotFound`, caught with `Effect.catchTag` in an Effect `onBefore` hook that returns `redirect(...)` instead of failing the transition
- **What lives as long as a state?** `stateScope(router, state, effect)` opens an Effect `Scope` when the state's transition settles and closes it when the state exits. `galaxy` opens an observatory session for the whole visit; `galaxy.stars.star` runs a one-second ticker. Star-to-star navigation closes and reopens the child scope while the session above it survives, and leaving for the astronaut releases only the star's
- **What happens when the user changes their mind mid-load?** The astronaut resolve is an Effect: the model-viewer import, then the ~9 MB `.glb` itself, downloaded with `effect/http`'s `HttpClient` under `Effect.timeout` and a short retry `Schedule`. The bytes become a blob URL the view hands to `<model-viewer src>`, so the model crosses the network once, and a `stateScope` finalizer revokes it on exit. Once a transition has started, its resolves and later hooks are interrupted when another one starts or the visitor clicks back to the current state, so clicking Astronaut then Stars aborts the download rather than racing it, and clicking Astronaut twice does not abort itself. An `onBefore` guard runs before that point and is not interrupted by a newer navigation: it runs to its end and its answer counts, so a slow one can bring the visitor back to the star they clicked first. When the second click goes to a different state, UI-Router's default error handler logs the superseded transition to the console, as it does in **hellogalaxy**; here the line comes at once rather than when the load finishes
- **Where am I now?** `lit-ui-router-effect`'s `RouterRefController` in the un-routed `<app-root>`, which never receives fresh view props. It follows the package's route ref — a `SubscriptionRef` fed from one `onSuccess` hook — and selects `route.includes('galaxy.stars')` so the marker stays lit on the nested detail view — the same reasoning as the MobX rung, on a stream instead of a reaction. `<star-detail>` and `<fiber-log>` follow the example's own refs through the base `RefController`, on the app's `ManagedRuntime`

The resolves, the hook and the state scopes are registered together in one `Layer`, so the runtime's scope owns them all. It is built once before `router.start()`, because a `ManagedRuntime` builds its layer on first use.

The states are declared `as const` and registered with [`ui-router-registry`](https://lit-ui-router.dev/packages/ui-router-registry), whose `/effect` entry point types the route ref: `route.includes('galaxy.stars')` and the hook's `TypedStateService` redirect take only registered state names.

`<fiber-log>` at the foot of the page renders the example's log ref, so every scope open and close, every resolve start, finish and interruption is visible in the order the fibers ran them.

It is the minimal layering, not a rewrite: the vanilla rung's plumbing stays put and Effect goes only where the router stops helping

### hellogalaxy-effect-ui

**Experimental.** The same states, URLs, star catalog, astronaut and look as **hellogalaxy**, drawn by [Effect UI](https://github.com/Effect-TS/effect/tree/main/ai-docs/src/90_ui), the frontend framework inside the `effect` package, over [`ui-router-effect`](https://lit-ui-router.dev/packages/ui-router-effect) on the modular [`ui-router-runtime`](https://lit-ui-router.dev/packages/ui-router-runtime), with no `@uirouter/core` in the bundle and no Lit in its own code (`<model-viewer>` brings its own copy in a separate chunk). Every `effect/ui` module is marked experimental, so a minor release of `effect` can change it; `ui-router-runtime` is 0.x, so its minors can too.

UI-Router owns the states and the url. Effect UI follows the router and draws; its own router is not used.

- **A router assembled from plugins.** `src/router.ts` adds `urlRulesPlugin` and `resolvesPlugin` to the runtime's headless router, and `src/main.ts` adds `hashLocationPlugin` and `tracePlugin`. The tests install `memoryLocationPlugin` in place of those two. `@uirouter/core` stays a dev dependency because `ui-router-registry` takes its types from it
- **One component for every state.** `src/app.ts` subscribes to `routeRef`, `pendingRef` and `errorRef`, and its view picks what to draw from the settled route. Nothing mounts a component per state
- **Navigation is a Command.** A click runs `go` from `ui-router-effect` in a `switch` Command, so a second click interrupts the first and aborts its transition. The links carry a real `href`, so they can be copied or opened in a tab
- **A child reads its parent's resolve as a service.** `galaxy.stars` resolves `Catalog` once, and `galaxy.stars.star` asks for it with `yield* Catalog`, typed by the service's key. `src/service-resolve.ts` does the joining: the key's id is the resolve token, and the child's `deps` name it
- **The page reads resolves in one place.** `src/settled-page.ts` turns a settled route into the plain data the component's Model holds
- **The astronaut waits for its code.** `galaxy.astronaut`'s resolve imports `<model-viewer>`, which the view draws through `Html.customElement`. The pill under the heading shows the state being loaded until then
- **A state's lifetime.** With one component for every state, no component lives exactly as long as an open star. `stateScope` does: it runs the "observing" counter and resets it when the star changes
- **Tested without a browser.** `npm test` clicks through the app on Effect UI's `TestHost` and a memory location, with time under `TestClock`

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
- **No Navigation API.** The plugin's `fallback` option installs `pushStateLocationPlugin` from `@uirouter/core` in its place, so Inbox and Archive still route. Only the `navigate`-event parts drop out: the log, the held Sign out, and the prefetch. `beforeunload` still guards the draft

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

### uirouter-react

A React app on `@uirouter/react` 1.0.8 and React 19, with no `lit` or `lit-ui-router` in its install. It exercises the packages whose peers stop at `@uirouter/core`.

- **`ui-router-navigation-location-plugin`** on a `UIRouterReact` instance. A router passed to `<UIRouter router>` needs `servicesPlugin` registered by hand; `<UIRouter plugins>` registers it itself
- **`ui-router-signals`**: `RouterSignals.for(router)` read through `watchSelection` in a small `useRouterSignal` hook, so `<RouteStatus>`, outside every `<UIView>`, shows the pending transition and then the settled route
- **`ui-router-registry`**: the states are declared `as const` and registered by module augmentation. A `Link` component types `useSref`'s name and params, `TypedStateService` types `stateService.go`, and `ui-router-registry/signals` narrows the signal snapshot's params. `src/typed-routes.ts` holds `@ts-expect-error` probes that fail the typecheck if the registry stops checking
- The resolve array sits outside the `as const` table, because core's `StateDeclaration` takes a mutable array
- Vite 8 compiles the `.tsx` sources with no React plugin

## Running Locally

To run an example locally:

```bash
cd examples/<example-name>
npm install
npm run dev
```

Most examples log each transition to the browser console with `router.trace.enable('TRANSITION')`, called right after the location plugin. **urlpattern-shared-routes** doesn't enable it, and **features-tour**, **helloworld-runtime** and **helloworld-buildless-runtime** leave out the `tracePlugin` that gives a runtime router its `router.trace`; **hellogalaxy-effect** and **hellogalaxy-effect-ui**, on the runtime too, install it. **hellosolarsystem**, **hellosolarsystem-signals**, **hellogalaxy**, **hellogalaxy-effect** and **hellogalaxy-signals** also load the [`ui-router-devtools`](https://lit-ui-router.dev/packages/ui-router-devtools) panel when the page url has `?devtools` before the `#`, as in `http://localhost:5173/?devtools#/galaxy/stars`.

The lint example runs the same way; `npm run lint` gives you the same report in the terminal, and `npm run lint:watch` re-lints on save without a browser.

In the monorepo, a root `pnpm install` also installs each example's own npm dependencies via this package's `postinstall` hook. pnpm skips lifecycle scripts when the workspace is already up to date, so `mise run setup` then installs each example whose `node_modules` is missing or older than its `package.json` or `package-lock.json`. To reinstall by hand, run the hook directly:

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

An entry with `devtools: true` in `examples/embeds.ts` is an example that mounts the panel on `?devtools`. Only such an entry takes `<LiveExample name="<example-name>" devtools />` on a docs page, which opens the embed and its new-tab link with that query; `embeds.test.ts` holds the flag to each example's `src/main.ts`.

## Project Structure

Every example follows the same structure (the lint example adds `eslint.config.js`; **helloworld-buildless** and **helloworld-buildless-runtime** have `public/index.html` and `public/main.js` in place of `index.html`, `src/main.ts` and `vite.config.ts`; **hellosolarsystem-eleventy** has `build.js`, `eleventy.config.js`, `render.js` and Eleventy's input in `site/` in place of `index.html`, with `src/prerender.ts` and `src/client.ts` as its two entries; **hellosolarsystem-ssr** has the same two entries, with `src/client.ts` loaded from `index.html`; **uirouter-react** has `src/main.tsx` in place of `src/main.ts`):

```text
<example-name>/
├── index.html          # Entry HTML file
├── package.json        # Dependencies and scripts
├── tsconfig.json       # TypeScript configuration
├── vite.config.ts      # Vite configuration
└── src/
    └── main.ts         # Application entry point
```
