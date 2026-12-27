---
title: What is Lit UI Router?
description: State-based routing for Lit web components, built on @uirouter/core
type: concept
---

# What is Lit UI Router?

**Lit UI Router** (`lit-ui-router`) is a client-side routing framework for
[Lit](https://lit.dev) web components. It is an implementation of
[UI-Router](https://ui-router.github.io/), the state-based router that has
powered large AngularJS, Angular, and React applications for over a decade —
built directly on the framework-agnostic
[`@uirouter/core`](https://github.com/ui-router/core).

```ts check
import { render, html } from 'lit';
import { hashLocationPlugin } from '@uirouter/core';
import {
  UIRouterLit,
  uiSref,
  uiSrefActive,
  type LitStateDeclaration,
} from 'lit-ui-router';

const router = new UIRouterLit();
router.plugin(hashLocationPlugin);

// A state can render a template function; no LitElement class is required.
const states: LitStateDeclaration[] = [
  { name: 'home', url: '/home', component: () => html`<h1>Home</h1>` },
  { name: 'about', url: '/about', component: () => html`<h1>About</h1>` },
];
states.forEach((state) => router.stateRegistry.register(state));
router.urlService.rules.initial({ state: 'home' });

router.start();

render(
  html`<ui-router .uiRouter=${router}>
    <nav aria-label="Main">
      <a ${uiSref('home')} ${uiSrefActive({ activeClasses: ['active'] })}
        >Home</a
      >
      <a ${uiSref('about')} ${uiSrefActive({ activeClasses: ['active'] })}
        >About</a
      >
    </nav>
    <ui-view></ui-view>
  </ui-router>`,
  document.getElementById('root')!,
);
```

## Getting started

### Start a project

The Hello World starter is a Vite + TypeScript app. Copy it with
[tiged](https://npmx.dev/package/tiged):

```bash
npx tiged simshanith/lit-ui-router/examples/helloworld my-app
```

Then run `npm install` and `npm run dev` in `my-app`. The source is
[`examples/helloworld`](https://github.com/simshanith/lit-ui-router/tree/main/examples/helloworld)
on GitHub, and it runs in the browser on
[StackBlitz](https://stackblitz.com/github/simshanith/lit-ui-router/tree/main/examples/helloworld?file=src%2Fmain.ts).

### Add to an existing project

Install the router with its peers, `lit` and `@uirouter/core`:

```bash
npm install lit-ui-router lit @uirouter/core
```

The app renders into a host element, `<div id="root">` in the starter's
[`index.html`](https://github.com/simshanith/lit-ui-router/blob/main/examples/helloworld/index.html).
The tutorial uses TypeScript decorators (`@customElement`, `@property`), so set
`"experimentalDecorators": true` and `"useDefineForClassFields": false` in
`tsconfig.json`; Vite's `lit-ts` template
(`npm create vite@latest my-app -- --template lit-ts`) already sets both.

Then start with the [Hello World tutorial](./tutorial/helloworld).

### Use the experimental runtime entry

The steps above put your router on `@uirouter/core`. That's the default path,
and core is the reference these docs are written against. If you want
tree-shaking with a modern bundler, pick the `lit-ui-router/runtime` entry
instead. It runs the same elements, directives, and controllers on
[`ui-router-runtime`](./packages/ui-router-runtime), a modular re-imagining of
core with a core-compatible API.

Extracted from our server-side route matcher `ui-router-server` for apps that don't use every subsystem, `ui-router-runtime` proved out first on our apps, including the Altitude Atlas, as our runtime integrations do. Recent releases have narrowed what it doesn't support yet, and we track the remaining gaps in [#2636](https://github.com/simshanith/lit-ui-router/issues/2636).

A runtime router starts headless: `UIRouterLit` from this entry installs only
the views plugin. A browser app adds a location plugin and `urlRulesPlugin`, plus
`resolvesPlugin` and `lazyLoadPlugin` when its states use them, so the bundle
holds only what it imports. Install `ui-router-runtime` beside the usual peers:

```bash
npm install lit-ui-router lit @uirouter/core ui-router-runtime
```

`@uirouter/core` is a required peer of `lit-ui-router`, for the root entry, so
it's in the install line. A runtime app imports none of it, and none of it is in the
bundle.

The runtime starter is Hello World with its router built this way:

```bash
npx tiged simshanith/lit-ui-router/examples/helloworld-runtime my-app
```

The source is
[`examples/helloworld-runtime`](https://github.com/simshanith/lit-ui-router/tree/main/examples/helloworld-runtime)
on GitHub. Its production build is 104,746 bytes of JavaScript, or 35,046
gzipped, against 143,134 and 42,668 for the core starter: 26.8% less raw and
17.9% less gzipped. Both builds include `lit` and the app's own code, and the
starter's
[README](https://github.com/simshanith/lit-ui-router/blob/main/examples/helloworld-runtime/README.md#bundle-size)
has the versions and the method.

What you learn carries over. The runtime keeps core's object model, so the
[tutorial](./tutorial/helloworld), the [guides](./guides/), and
[UI-Router's own docs](https://ui-router.github.io/) teach the same states,
transitions, and resolves on either path. The imports and the router setup are
what differ: the runtime is finer grained, and your app installs the plugins it
uses. A few core members are also left out, and the runtime's package page
lists each with its replacement.

The runtime is directly inspired by core and tested against it. The
`*.differential.test.ts` files in
[its test suite](https://github.com/simshanith/lit-ui-router/tree/main/packages/ui-router-runtime/test)
run the same scenarios on `@uirouter/core` and on the runtime and compare the
results: scenarios ported from core's own specs, which run on the runtime's
compat entry, and seeded fuzzing of transitions and URLs. Where the runtime differs from core, its package
page says so: [what throws today](./packages/ui-router-runtime),
[how its locations differ](./packages/ui-router-runtime#location-services-and-core),
and
[the core members it leaves out](./packages/ui-router-runtime#core-members-on-compat),
with the ones the experimental `ui-router-runtime/compat` entry puts back. Expect
core's API, not each of core's quirks.

The entry is experimental, so a minor release of `lit-ui-router` can break it.
The release note for such a break starts with the entry's name and gives the
fix. `ui-router-runtime` is a 0.x package, where a minor release can break too.
[The experimental runtime entry](./packages/lit-ui-router#the-experimental-runtime-entry)
has the setup in full.

## Why state-based routing?

Most routers map **URLs to components**. UI-Router instead models your
application as a **hierarchical tree of states**, where each state may carry a
URL, a component, parameters, and data requirements. The URL is a serialization
of the active state — not the other way around.

This inversion pays off as applications grow:

- **Transitions are transactions.** Navigating from one state to another
  either fully succeeds or is rolled back. A half-loaded page is never shown.
- **Data arrives before the view.** [Resolves](./tutorial/hellosolarsystem#resolve-data)
  fetch data during the transition, so components render with their data
  already available — no loading-state plumbing in every view.
- **Hierarchy is first-class.** Child states render inside parent states via
  nested [`<ui-view>`](./tutorial/hellogalaxy#nested-ui-view-with-fallback-content) viewports, and
  inherit their parents' parameters and resolved data.
- **Navigation is interceptable.** Transition hooks implement cross-cutting
  concerns like authentication guards, analytics, and redirects in one place.
- **States don't need URLs.** Dialogs, wizards, and error views (like a
  [404 state](./guides/unmatched-urls)) can participate in routing without
  claiming an address.

## What `lit-ui-router` adds

`@uirouter/core` provides the state machine, URL handling, transitions, and
resolves. `lit-ui-router` layers the Lit integration on top:

- **`UIRouterLit`** — a `UIRouter` subclass that teaches the view system to
  render Lit templates and elements
- **`<ui-router>` and `<ui-view>`** — custom elements providing router context
  and rendering viewports
- **`uiSref` / `uiSrefActive`** — Lit directives for declarative navigation
  links and active-link styling
- **Flexible components** — define a routed view as an inline template
  function, a template with injected props, or a full `LitElement` class
- **`TransitionController`** — a zero-dependency
  [ReactiveController](https://lit.dev/docs/composition/controllers/) that
  keeps any component synchronized with router transitions

## The packages

This repository publishes a small family of packages. The core router is all
you need to start; the companions are optional layers.

| Package                                                                                                 | What it is                                                                                                                                                                                                                                                                                          |
| ------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`lit-ui-router`](https://npmx.dev/package/lit-ui-router)                                               | The Lit renderer: `<ui-router>`/`<ui-view>` elements, navigation directives, and `TransitionController`, on `@uirouter/core` by default or on `ui-router-runtime` through the experimental `lit-ui-router/runtime` entry. [Package →](./packages/lit-ui-router) [API →](./reference/lit-ui-router/) |
| [`lit-ui-router-mobx`](https://npmx.dev/package/lit-ui-router-mobx)                                     | [MobX](https://mobx.js.org) bindings: an observable `RouterStore` and reaction-based controllers. [Package →](./packages/lit-ui-router-mobx)                                                                                                                                                        |
| [`lit-ui-router-effect`](https://npmx.dev/package/lit-ui-router-effect)                                 | [Effect](https://effect.website) bindings: a `SubscriptionRef` of the route and ref-following controllers. [Package →](./packages/lit-ui-router-effect)                                                                                                                                             |
| [`lit-ui-router-signals`](https://npmx.dev/package/lit-ui-router-signals)                               | [TC39 Signals](https://github.com/tc39/proposal-signals) bindings: watcher-based controllers over `ui-router-signals`. [Package →](./packages/lit-ui-router-signals)                                                                                                                                |
| [`ui-router-navigation-location-plugin`](https://npmx.dev/package/ui-router-navigation-location-plugin) | A location plugin built on the modern browser Navigation API. [Package →](./packages/ui-router-navigation-location-plugin)                                                                                                                                                                          |
| [`ui-router-server`](https://npmx.dev/package/ui-router-server)                                         | Server-side routing verdicts at the edge — honest 404/302/200 for static SPAs (early `0.x`). [Package →](./packages/ui-router-server)                                                                                                                                                               |
| [`lit-ui-router-ssr`](https://npmx.dev/package/lit-ui-router-ssr)                                       | Static prerendering from a `ui-router-server` mount table, or per-request HTML from a Lit template and settled router. [Package →](./packages/lit-ui-router-ssr)                                                                                                                                    |
| [`ui-router-signals`](https://npmx.dev/package/ui-router-signals)                                       | [TC39 Signals](https://github.com/tc39/proposal-signals) for UI-Router: a framework-agnostic mirror of the router's state. [Package →](./packages/ui-router-signals)                                                                                                                                |
| [`ui-router-effect`](https://npmx.dev/package/ui-router-effect)                                         | [Effect](https://effect.website) for UI-Router: a framework-agnostic `SubscriptionRef` of the router's state. [Package →](./packages/ui-router-effect)                                                                                                                                              |
| [`ui-router-mobx`](https://npmx.dev/package/ui-router-mobx)                                             | [MobX](https://mobx.js.org) for UI-Router: a framework-agnostic observable store of the router's state. [Package →](./packages/ui-router-mobx)                                                                                                                                                      |
| [`ui-router-registry`](https://npmx.dev/package/ui-router-registry)                                     | Typed state names and params for UI-Router: a types-only registry for `@uirouter/core`. [Package →](./packages/ui-router-registry)                                                                                                                                                                  |
| [`ui-router-devtools`](https://npmx.dev/package/ui-router-devtools)                                     | Development tooling for UI-Router: a transition recorder, a Lit panel of the state tree and transition log, and Performance and console reporters. [Package →](./packages/ui-router-devtools)                                                                                                       |
| [`eslint-plugin-lit-ui-router`](https://npmx.dev/package/eslint-plugin-lit-ui-router)                   | ESLint rules that understand the router's directives — hrefless anchors, inert `href`s, `aria-current` conflicts, misplaced directives, and silent routing mistakes. [Package →](./packages/eslint-plugin-lit-ui-router)                                                                            |
| [`ui-router-otel`](https://npmx.dev/package/ui-router-otel)                                             | OpenTelemetry for UI-Router: reports each transition, with its phases and resolves, as spans on the tracer your app already has. [Package →](./packages/ui-router-otel)                                                                                                                             |
| [`ui-router-runtime`](https://npmx.dev/package/ui-router-runtime)                                       | A modular UI-Router runtime with `@uirouter/core`'s object model and no dependencies; location and url rules are plugins, so a bundle holds only what it imports. [Package →](./packages/ui-router-runtime)                                                                                         |

Because `lit-ui-router` is a `@uirouter/core` implementation, the wider
UI-Router plugin ecosystem works too. The <a href="/app" target="_self">sample
app</a> uses [`@uirouter/sticky-states`](https://github.com/ui-router/sticky-states),
[`@uirouter/dsr`](https://github.com/ui-router/dsr) (deep state redirect), and
its own devtools panel, which shows the state tree and each transition (see the
[Sample App overview](./sample-app) for the
[`@uirouter/visualizer`](https://github.com/ui-router/visualizer) query flag).
The Hello Solar System and Hello Galaxy examples load the
[`ui-router-devtools`](./packages/ui-router-devtools) panel when the page URL
has `?devtools`, as in
<a href="/examples/hellogalaxy/?devtools" target="_self">Hello Galaxy</a>.

## How these docs are organized

- **[Tutorial](./tutorial/helloworld)** — a three-part introduction: states
  and links ([Hello World](./tutorial/helloworld)), resolves and parameters
  ([Hello Solar System](./tutorial/hellosolarsystem)), nested states and views
  ([Hello Galaxy](./tutorial/hellogalaxy)). Each step runs live on StackBlitz.
- **[Guides](./guides/)** — focused, task-oriented pages on URLs and location,
  transitions and guards, views and links, reactivity, server-side routing, and
  builds.
- **[Packages](./packages/)** — installation, entry points, and usage for
  `lit-ui-router` and every companion package.
- **[Examples](./examples/)** — live runnable examples from the tutorials and
  guides.
- **<a href="/releases/" target="_self">Releases</a>** — release notes and
  version diffs across every published package.
- **[API](./reference/)** — a generated reference for each runtime
  package; the ESLint plugin's rules are documented on its
  [package page](./packages/eslint-plugin-lit-ui-router).
- **[Sample app](./sample-app)** — one non-trivial application written in four
  reactivity idioms, <a href="/app" target="_self">vanilla Lit</a>,
  <a href="/app-mobx" target="_self">MobX</a>,
  <a href="/app-effect" target="_self">Effect</a>, and
  <a href="/app-signals" target="_self">Signals</a>, with authentication, lazy
  loading, sticky states, and 404 handling. More mounts, such as
  <a href="/app-hash" target="_self">hash location</a>, serve it behind other
  server configurations. The
  [source](https://github.com/simshanith/lit-ui-router/tree/main/apps) compares
  the reactivity styles file-by-file.
