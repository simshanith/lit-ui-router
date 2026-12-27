# lit-ui-router

<img src="www/lit-ui-router.dev/public/images/lit-ui-router.svg" alt="Lit UI Router" width="120" height="120">

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Main Branch CI](https://github.com/simshanith/lit-ui-router/actions/workflows/build-test.yml/badge.svg?branch=main)](https://github.com/simshanith/lit-ui-router/actions/workflows/build-test.yml?query=branch%3Amain)
[![Acceptance: a11y](https://img.shields.io/github/check-runs/simshanith/lit-ui-router/main?nameFilter=acceptance%20%28a11y%29&label=a11y)](https://github.com/simshanith/lit-ui-router/actions/workflows/acceptance.yml?query=branch%3Amain)
[![codecov](https://codecov.io/gh/simshanith/lit-ui-router/branch/main/graph/badge.svg)](https://codecov.io/gh/simshanith/lit-ui-router)
[![Publish Pipeline](https://github.com/simshanith/lit-ui-router/actions/workflows/publish-npm.yml/badge.svg?event=push)](https://github.com/simshanith/lit-ui-router/actions/workflows/publish-npm.yml)
[![Website](https://img.shields.io/website?url=https%3A%2F%2Flit-ui-router.dev)](https://lit-ui-router.dev)
[![workers-builds trigger drift](https://img.shields.io/github/check-runs/simshanith/lit-ui-router/main?nameFilter=workers-builds%20%28triggers%29&label=workers-builds)](https://github.com/simshanith/lit-ui-router/actions/workflows/release-signals.yml?query=branch%3Amain)

## Published packages

| Package                                | npm                                                                                                                                            | GitHub Release                                                                                                                                                                                                                    | Published diff                                                                                                                                                                                                                                                                                                                      |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `lit-ui-router`                        | [![npm](https://img.shields.io/npm/v/lit-ui-router.svg)](https://npmx.dev/package/lit-ui-router)                                               | [![GitHub Release](https://img.shields.io/github/v/release/simshanith/lit-ui-router?filter=lit-ui-router@*&color=blue)](https://lit-ui-router.dev/gh/releases/lit-ui-router/latest)                                               | [![lit-ui-router published diff](https://img.shields.io/github/check-runs/simshanith/lit-ui-router/main?nameFilter=published-diff%20%28lit-ui-router%29&label=published-diff)](https://github.com/simshanith/lit-ui-router/actions/workflows/release-signals.yml?query=branch%3Amain)                                               |
| `lit-ui-router-mobx`                   | [![npm](https://img.shields.io/npm/v/lit-ui-router-mobx.svg)](https://npmx.dev/package/lit-ui-router-mobx)                                     | [![GitHub Release](https://img.shields.io/github/v/release/simshanith/lit-ui-router?filter=lit-ui-router-mobx@*&color=blue)](https://lit-ui-router.dev/gh/releases/lit-ui-router-mobx/latest)                                     | [![lit-ui-router-mobx published diff](https://img.shields.io/github/check-runs/simshanith/lit-ui-router/main?nameFilter=published-diff%20%28lit-ui-router-mobx%29&label=published-diff)](https://github.com/simshanith/lit-ui-router/actions/workflows/release-signals.yml?query=branch%3Amain)                                     |
| `ui-router-navigation-location-plugin` | [![npm](https://img.shields.io/npm/v/ui-router-navigation-location-plugin.svg)](https://npmx.dev/package/ui-router-navigation-location-plugin) | [![GitHub Release](https://img.shields.io/github/v/release/simshanith/lit-ui-router?filter=ui-router-navigation-location-plugin@*&color=blue)](https://lit-ui-router.dev/gh/releases/ui-router-navigation-location-plugin/latest) | [![ui-router-navigation-location-plugin published diff](https://img.shields.io/github/check-runs/simshanith/lit-ui-router/main?nameFilter=published-diff%20%28ui-router-navigation-location-plugin%29&label=published-diff)](https://github.com/simshanith/lit-ui-router/actions/workflows/release-signals.yml?query=branch%3Amain) |
| `ui-router-server`                     | [![npm](https://img.shields.io/npm/v/ui-router-server.svg)](https://npmx.dev/package/ui-router-server)                                         | [![GitHub Release](https://img.shields.io/github/v/release/simshanith/lit-ui-router?filter=ui-router-server@*&color=blue)](https://lit-ui-router.dev/gh/releases/ui-router-server/latest)                                         | [![ui-router-server published diff](https://img.shields.io/github/check-runs/simshanith/lit-ui-router/main?nameFilter=published-diff%20%28ui-router-server%29&label=published-diff)](https://github.com/simshanith/lit-ui-router/actions/workflows/release-signals.yml?query=branch%3Amain)                                         |
| `eslint-plugin-lit-ui-router`          | [![npm](https://img.shields.io/npm/v/eslint-plugin-lit-ui-router.svg)](https://npmx.dev/package/eslint-plugin-lit-ui-router)                   | [![GitHub Release](https://img.shields.io/github/v/release/simshanith/lit-ui-router?filter=eslint-plugin-lit-ui-router@*&color=blue)](https://lit-ui-router.dev/gh/releases/eslint-plugin-lit-ui-router/latest)                   | [![eslint-plugin-lit-ui-router published diff](https://img.shields.io/github/check-runs/simshanith/lit-ui-router/main?nameFilter=published-diff%20%28eslint-plugin-lit-ui-router%29&label=published-diff)](https://github.com/simshanith/lit-ui-router/actions/workflows/release-signals.yml?query=branch%3Amain)                   |
| `lit-ui-router-effect`                 | [![npm](https://img.shields.io/npm/v/lit-ui-router-effect.svg)](https://npmx.dev/package/lit-ui-router-effect)                                 | [![GitHub Release](https://img.shields.io/github/v/release/simshanith/lit-ui-router?filter=lit-ui-router-effect@*&color=blue)](https://lit-ui-router.dev/gh/releases/lit-ui-router-effect/latest)                                 | [![lit-ui-router-effect published diff](https://img.shields.io/github/check-runs/simshanith/lit-ui-router/main?nameFilter=published-diff%20%28lit-ui-router-effect%29&label=published-diff)](https://github.com/simshanith/lit-ui-router/actions/workflows/release-signals.yml?query=branch%3Amain)                                 |
| `lit-ui-router-ssr`                    | [![npm](https://img.shields.io/npm/v/lit-ui-router-ssr.svg)](https://npmx.dev/package/lit-ui-router-ssr)                                       | [![GitHub Release](https://img.shields.io/github/v/release/simshanith/lit-ui-router?filter=lit-ui-router-ssr@*&color=blue)](https://lit-ui-router.dev/gh/releases/lit-ui-router-ssr/latest)                                       | [![lit-ui-router-ssr published diff](https://img.shields.io/github/check-runs/simshanith/lit-ui-router/main?nameFilter=published-diff%20%28lit-ui-router-ssr%29&label=published-diff)](https://github.com/simshanith/lit-ui-router/actions/workflows/release-signals.yml?query=branch%3Amain)                                       |
| `ui-router-signals`                    | [![npm](https://img.shields.io/npm/v/ui-router-signals.svg)](https://npmx.dev/package/ui-router-signals)                                       | [![GitHub Release](https://img.shields.io/github/v/release/simshanith/lit-ui-router?filter=ui-router-signals@*&color=blue)](https://lit-ui-router.dev/gh/releases/ui-router-signals/latest)                                       | [![ui-router-signals published diff](https://img.shields.io/github/check-runs/simshanith/lit-ui-router/main?nameFilter=published-diff%20%28ui-router-signals%29&label=published-diff)](https://github.com/simshanith/lit-ui-router/actions/workflows/release-signals.yml?query=branch%3Amain)                                       |
| `lit-ui-router-signals`                | [![npm](https://img.shields.io/npm/v/lit-ui-router-signals.svg)](https://npmx.dev/package/lit-ui-router-signals)                               | [![GitHub Release](https://img.shields.io/github/v/release/simshanith/lit-ui-router?filter=lit-ui-router-signals@*&color=blue)](https://lit-ui-router.dev/gh/releases/lit-ui-router-signals/latest)                               | [![lit-ui-router-signals published diff](https://img.shields.io/github/check-runs/simshanith/lit-ui-router/main?nameFilter=published-diff%20%28lit-ui-router-signals%29&label=published-diff)](https://github.com/simshanith/lit-ui-router/actions/workflows/release-signals.yml?query=branch%3Amain)                               |
| `ui-router-effect`                     | [![npm](https://img.shields.io/npm/v/ui-router-effect.svg)](https://npmx.dev/package/ui-router-effect)                                         | [![GitHub Release](https://img.shields.io/github/v/release/simshanith/lit-ui-router?filter=ui-router-effect@*&color=blue)](https://lit-ui-router.dev/gh/releases/ui-router-effect/latest)                                         | [![ui-router-effect published diff](https://img.shields.io/github/check-runs/simshanith/lit-ui-router/main?nameFilter=published-diff%20%28ui-router-effect%29&label=published-diff)](https://github.com/simshanith/lit-ui-router/actions/workflows/release-signals.yml?query=branch%3Amain)                                         |
| `ui-router-mobx`                       | [![npm](https://img.shields.io/npm/v/ui-router-mobx.svg)](https://npmx.dev/package/ui-router-mobx)                                             | [![GitHub Release](https://img.shields.io/github/v/release/simshanith/lit-ui-router?filter=ui-router-mobx@*&color=blue)](https://lit-ui-router.dev/gh/releases/ui-router-mobx/latest)                                             | [![ui-router-mobx published diff](https://img.shields.io/github/check-runs/simshanith/lit-ui-router/main?nameFilter=published-diff%20%28ui-router-mobx%29&label=published-diff)](https://github.com/simshanith/lit-ui-router/actions/workflows/release-signals.yml?query=branch%3Amain)                                             |
| `ui-router-registry`                   | [![npm](https://img.shields.io/npm/v/ui-router-registry.svg)](https://npmx.dev/package/ui-router-registry)                                     | [![GitHub Release](https://img.shields.io/github/v/release/simshanith/lit-ui-router?filter=ui-router-registry@*&color=blue)](https://lit-ui-router.dev/gh/releases/ui-router-registry/latest)                                     | [![ui-router-registry published diff](https://img.shields.io/github/check-runs/simshanith/lit-ui-router/main?nameFilter=published-diff%20%28ui-router-registry%29&label=published-diff)](https://github.com/simshanith/lit-ui-router/actions/workflows/release-signals.yml?query=branch%3Amain)                                     |
| `ui-router-devtools`                   | [![npm](https://img.shields.io/npm/v/ui-router-devtools.svg)](https://npmx.dev/package/ui-router-devtools)                                     | [![GitHub Release](https://img.shields.io/github/v/release/simshanith/lit-ui-router?filter=ui-router-devtools@*&color=blue)](https://lit-ui-router.dev/gh/releases/ui-router-devtools/latest)                                     | [![ui-router-devtools published diff](https://img.shields.io/github/check-runs/simshanith/lit-ui-router/main?nameFilter=published-diff%20%28ui-router-devtools%29&label=published-diff)](https://github.com/simshanith/lit-ui-router/actions/workflows/release-signals.yml?query=branch%3Amain)                                     |
| `ui-router-otel`                       | [![npm](https://img.shields.io/npm/v/ui-router-otel.svg)](https://npmx.dev/package/ui-router-otel)                                             | [![GitHub Release](https://img.shields.io/github/v/release/simshanith/lit-ui-router?filter=ui-router-otel@*&color=blue)](https://lit-ui-router.dev/gh/releases/ui-router-otel/latest)                                             | [![ui-router-otel published diff](https://img.shields.io/github/check-runs/simshanith/lit-ui-router/main?nameFilter=published-diff%20%28ui-router-otel%29&label=published-diff)](https://github.com/simshanith/lit-ui-router/actions/workflows/release-signals.yml?query=branch%3Amain)                                             |
| `ui-router-runtime`                    | [![npm](https://img.shields.io/npm/v/ui-router-runtime.svg)](https://npmx.dev/package/ui-router-runtime)                                       | [![GitHub Release](https://img.shields.io/github/v/release/simshanith/lit-ui-router?filter=ui-router-runtime@*&color=blue)](https://lit-ui-router.dev/gh/releases/ui-router-runtime/latest)                                       | [![ui-router-runtime published diff](https://img.shields.io/github/check-runs/simshanith/lit-ui-router/main?nameFilter=published-diff%20%28ui-router-runtime%29&label=published-diff)](https://github.com/simshanith/lit-ui-router/actions/workflows/release-signals.yml?query=branch%3Amain)                                       |

### Legend

| Badge                                                                        | Meaning                                     |
| ---------------------------------------------------------------------------- | ------------------------------------------- |
| ![passing](https://img.shields.io/badge/published--diff-passing-brightgreen) | The npm release matches `main`              |
| ![passing](https://img.shields.io/badge/published--diff-passing-orange)      | Unreleased ship-affecting changes on `main` |

The `workers-builds` badge at the top is the same kind of signal for the deploy pipeline that ships
[lit-ui-router.dev](https://lit-ui-router.dev) — see
[CD-pipeline verification signal](./www/DEPLOY.md#cd-pipeline-verification-signal) for what it diffs and
what each color means.

---

## State based routing for Lit

lit-ui-router is a client-side [Single Page Application](https://en.wikipedia.org/wiki/Single-page_application)
routing framework for [Lit](https://lit.dev/).

Routing frameworks for SPAs update the browser's URL as the user navigates through the app. Conversely, this allows
changes to the browser's URL to drive navigation through the app, thus allowing the user to create a bookmark to a
location deep within the SPA.

UI-Router applications are modeled as a hierarchical tree of states. UI-Router provides a
[_state machine_](https://en.wikipedia.org/wiki/Finite-state_machine) to manage the transitions between those
application states in a transaction-like manner.

## Features

- **Flexible Component Definitions** - Use template functions, LitElement classes, or both
- **State-based Routing** - Hierarchical states with nested views
- **Data Resolution** - Fetch data before rendering with built-in resolve system
- **Navigation Directives** - `uiSref` and `uiSrefActive` for declarative navigation, with `aria-current` on active links out of the box
- **Attribute-part forms** - `srefHref`, `srefActiveClass` and `srefAriaCurrent` bind the same links from inside the attribute, so the `href` is real markup a static analyser or server renderer can read — see [Attribute-part forms](https://lit-ui-router.dev/packages/lit-ui-router#attribute-part-forms)
- **Experimental runtime entry** - `lit-ui-router/runtime` runs the same elements, directives, and controllers on [`ui-router-runtime`](https://lit-ui-router.dev/packages/ui-router-runtime), a modular router that keeps `@uirouter/core`'s object model, so a bundle holds only what your app imports — see [The experimental runtime entry](https://lit-ui-router.dev/packages/lit-ui-router#the-experimental-runtime-entry)

## Get Started

- [Documentation](https://lit-ui-router.dev) - Full docs, tutorials, and API reference
- [Examples](./examples) - Try live examples on StackBlitz
- [Sample apps](./apps/README.md) - The same non-trivial app in four reactivity idioms (vanilla, MobX, Effect and Signals), compared side-by-side
- [About UI-Router](https://ui-router.github.io/about) - Core concepts

The UI-Router package is distributed using [npm](https://www.npmjs.com/), the node package manager.

```bash
npm install lit-ui-router lit @uirouter/core
```

Or, if you want tree-shaking with a modern bundler, add [`ui-router-runtime`](https://lit-ui-router.dev/packages/ui-router-runtime) and import from the experimental `lit-ui-router/runtime` entry:

```bash
npm install lit-ui-router lit @uirouter/core ui-router-runtime
```

The runtime is a modular re-imagining of `@uirouter/core` with a core-compatible API, where your app installs the location, URL rules, resolves, and lazy loading it uses. Extracted from the server-side route matcher `ui-router-server` for apps that do not use every subsystem, `ui-router-runtime` proved out on this project's own apps first, as the repo's runtime integrations do. Recent releases have narrowed what it does not support yet; the remaining gaps are tracked, and [`ui-router-runtime`'s page](https://lit-ui-router.dev/packages/ui-router-runtime) lists them. Built on the runtime, the [Hello World example](./examples/helloworld-runtime/README.md#bundle-size) is 104,746 bytes of JavaScript (35,046 gzipped) against 143,134 (42,668 gzipped) on core: 26.8% less raw and 17.9% less gzipped. The entry is experimental, so a minor release can break it, and `@uirouter/core` is a required peer of `lit-ui-router` that a runtime app installs but doesn't bundle. [The experimental runtime entry](https://lit-ui-router.dev/packages/lit-ui-router#the-experimental-runtime-entry) has the setup.

On the default path, import `UIRouterLit` into your project, register some states, and you're good to go!

```ts check
import { render, html } from 'lit';
import { hashLocationPlugin } from '@uirouter/core';
import { UIRouterLit, LitStateDeclaration } from 'lit-ui-router';

const router = new UIRouterLit();
router.plugin(hashLocationPlugin);

// Simple routes using template functions - no LitElement classes needed!
const states: LitStateDeclaration[] = [
  { name: 'home', url: '/home', component: () => html`<h1>Home</h1>` },
  { name: 'about', url: '/about', component: () => html`<h1>About</h1>` },
];
states.forEach((state) => router.stateRegistry.register(state));

router.start();

render(
  html`<ui-router .uiRouter=${router}>
    <ui-view></ui-view>
  </ui-router>`,
  document.getElementById('root')!,
);
```

## Component Styles

lit-ui-router supports multiple ways to define route components:

| Style               | Best For                      | Example                    |
| ------------------- | ----------------------------- | -------------------------- |
| Template function   | Simple views, prototyping     | `` () => html`...` ``      |
| Template with props | Views needing params/resolves | `` (props) => html`...` `` |
| LitElement class    | Complex views with lifecycle  | `MyComponent`              |

### With Route Parameters

```ts
{
  name: 'user',
  url: '/user/:id',
  component: (props) => html`<h1>User ${props?.transition?.params().id}</h1>`
}
```

### With LitElement Classes

For complex components with lifecycle, state, and styles:

```ts
{ name: 'dashboard', url: '/dashboard', component: DashboardElement }
```
