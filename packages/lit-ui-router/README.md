# lit-ui-router

<img src="https://lit-ui-router.dev/images/lit-ui-router.svg" alt="Lit UI Router" width="120" height="120" />

[![npm version](https://img.shields.io/npm/v/lit-ui-router.svg)](https://npmx.dev/package/lit-ui-router)
[![GitHub Release](https://img.shields.io/github/v/release/simshanith/lit-ui-router?filter=lit-ui-router@*&color=blue)](https://lit-ui-router.dev/gh/releases/lit-ui-router/latest)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://opensource.org/licenses/MIT)
[![Website](https://img.shields.io/website?url=https%3A%2F%2Flit-ui-router.dev)](https://lit-ui-router.dev)
[![codecov](https://codecov.io/gh/simshanith/lit-ui-router/graph/badge.svg?component=lit-ui-router)](https://app.codecov.io/gh/simshanith/lit-ui-router?components%5B0%5D=lit-ui-router)

A [UI-Router](https://ui-router.github.io/) implementation for [Lit](https://lit.dev/).

## Installation

```bash
npm install lit-ui-router lit @uirouter/core
```

## Quick Start

```ts check
import {
  UIRouterLit,
  uiSref,
  uiSrefActive,
  type LitStateDeclaration,
} from 'lit-ui-router';
import { hashLocationPlugin } from '@uirouter/core';
import { LitElement, html, render } from 'lit';

class UserListElement extends LitElement {
  override render() {
    return html`<h1>Users</h1>`;
  }
}
customElements.define('user-list', UserListElement);

// 1. Create router and add location plugin
const router = new UIRouterLit();
router.plugin(hashLocationPlugin);

// 2. Define states
const states: LitStateDeclaration[] = [
  { name: 'home', url: '/home', component: () => html`<h1>Home</h1>` },
  { name: 'users', url: '/users', component: UserListElement },
];

// 3. Register states and start
states.forEach((state) => router.stateRegistry.register(state));
router.urlService.rules.initial({ state: 'home' });
router.start();

// 4. Render your app
render(
  html`
    <ui-router .uiRouter=${router}>
      <nav aria-label="Main">
        <a ${uiSref('home')} ${uiSrefActive({ activeClasses: ['active'] })}
          >Home</a
        >
        <a ${uiSref('users')} ${uiSrefActive({ activeClasses: ['active'] })}
          >Users</a
        >
      </nav>
      <ui-view></ui-view>
    </ui-router>
  `,
  document.getElementById('root')!,
);
```

## Entry Points

| Import                                             | Effect                                                                                                                                                                                                                                      |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `import { ... } from 'lit-ui-router'`              | The router, the elements, the directives and the controllers. Any value import registers the `<ui-router>`/`<ui-view>` custom elements as a side effect.                                                                                    |
| `import { ... } from 'lit-ui-router/pure'`         | The same API — element classes included — with no registration and no `HTMLElementTagNameMap` globals.                                                                                                                                      |
| `import { ... } from 'lit-ui-router/runtime'`      | Experimental entry backed by `ui-router-runtime` instead of `@uirouter/core`, registering `<ui-router>`/`<ui-view>`. See [below](#the-experimental-runtime-entry).                                                                          |
| `import { ... } from 'lit-ui-router/runtime/pure'` | The `lit-ui-router/runtime` API with no registration.                                                                                                                                                                                       |
| `import 'lit-ui-router/register'`                  | Registration only: defines `<ui-router>`/`<ui-view>` and carries their `HTMLElementTagNameMap` entries.                                                                                                                                     |
| `import 'lit-ui-router/ui-view.register'`          | Single-element registration: defines just that element with its tag-map entry (`ui-router.register` ditto).                                                                                                                                 |
| `import { ... } from 'lit-ui-router/context'`      | The only home of the [`context-request`](https://github.com/webcomponents-cg/community-protocols/blob/main/proposals/context.md) key, event and request helper, and of the tree-less router hand-off — no elements, and nothing from `lit`. |
| `lit-ui-router/custom-elements.json`               | The [Custom Elements Manifest](https://custom-elements-manifest.open-wc.org/) for `<ui-router>` and `<ui-view>`, also named by the `customElements` field. Bundlers load it as a URL or JSON, e.g. `?url` in Vite.                          |
| `import type { ... } from 'lit-ui-router'`         | Types are erased at compile time — always free, from any entry.                                                                                                                                                                             |

These entries are the supported import paths. Deep `lit-ui-router/dist/...` paths still resolve, but they are unsupported and 2.0 removes them.

The root entry is exactly `pure` + `register`: reach for `lit-ui-router/pure`
when you need the APIs (or the element classes themselves, e.g. for scoped
registries or custom tag names) without touching the global registry, and pair
it with `lit-ui-router/register` — or a single `*.register` entry — to opt
into registration explicitly. An app using `UiViewController` with an explicit
`router` option can import from `lit-ui-router/pure` alone and omit both custom
elements; see the
[UiViewController Outlet guide](https://lit-ui-router.dev/guides/ui-view-controller).

### The experimental runtime entry

`lit-ui-router/runtime` runs the same elements, directives and controllers on
[`ui-router-runtime`](https://lit-ui-router.dev/packages/ui-router-runtime) instead of `@uirouter/core`, so an app that
needs none of core's resolve, lazy loading or URL machinery bundles none of it.
Its JS and `.d.ts` import no `@uirouter/core`. Install `ui-router-runtime`
beside it; `@uirouter/core` stays a peer of the package for the root entry.

```ts check
import { html } from 'lit';
import { memoryLocationPlugin } from 'ui-router-runtime/location/memory';
import { urlRulesPlugin } from 'ui-router-runtime/url-rules';
import { UIRouterLit, type LitStateDeclaration } from 'lit-ui-router/runtime';

const home: LitStateDeclaration = {
  name: 'home',
  url: '/',
  component: () => html`<h1>Home</h1>`,
};

const router = new UIRouterLit();
router.plugin(memoryLocationPlugin);
router.plugin(urlRulesPlugin);
router.stateRegistry.register(home);
router.start();
```

- `UIRouterLit` from this entry installs `ui-router-runtime`'s `viewsPlugin`.
  Add a location plugin, plus `urlRulesPlugin` for state urls, or call
  `start()` with neither to run headless.
- A state declares no `resolve` or `lazyLoad`, and a view's `resolves` holds
  only `$transition$`.
- The entry declares no `HTMLElementTagNameMap` entries: they would clash with
  the root entry's in a program that loads both.
- Its surface may change in a minor release while it is experimental.

## Development and Production Builds

Every entry point above publishes twice: `dist/development/*.js` alongside `dist/*.js`, picked by the `development` export condition, which bundlers resolve automatically. Nothing to configure.

The development build carries five console warnings — `uiSref` writing an inert `href`, `uiSrefActive` taking over an `aria-current` it did not set, any binding finding no `<ui-router>` ancestor, swapping `uiRouter` on a `<ui-router>` after its first update, and a view component class extending a different copy of `LitElement`. Each is gated on lit's own development build as well, and none of them, message text included, is present in a production bundle. See the [Development and Production Builds guide](https://lit-ui-router.dev/guides/development-builds) for what each warning means and how the split is verified.

## Component Styles

| Style               | Best For                      | Example                    |
| ------------------- | ----------------------------- | -------------------------- |
| Template function   | Simple views, prototyping     | `` () => html`...` ``      |
| Template with props | Views needing params/resolves | `` (props) => html`...` `` |
| LitElement class    | Complex views with lifecycle  | `MyComponent`              |

## Controller-Style Outlet

`<ui-view>` is the recommended way to render routed views. For an app moving
to or from `@lit-labs/router`, whose `Routes.outlet()` idiom it mirrors, or for
an elements-free bundle via `lit-ui-router/pure`, `UiViewController` renders a single routed
view directly in a `LitElement` host's template:

```ts check
import { html, LitElement } from 'lit';
import { UiViewController } from 'lit-ui-router';

class AppShell extends LitElement {
  private readonly view = new UiViewController(this);

  override render() {
    return html`<main>${this.view.outlet()}</main>`;
  }
}
```

Avoid mixing `<ui-view>` and `UiViewController` in the same app. The outlet is
client-only and omits class-swap holds, built-in fallback content, the `routed`
attribute, and `parentUiViewContext`; see the
[UiViewController Outlet guide](https://lit-ui-router.dev/guides/ui-view-controller).

## Reacting to Transitions

Any element (routed or not) can stay synchronized with the router using the
`TransitionController` reactive controller. It registers transition hooks when
the host connects, calls `host.requestUpdate()` on matching transitions, and
deregisters everything when the host disconnects — no manual `requestUpdate()`
plumbing or leaked hooks.

```ts
import { TransitionController } from 'lit-ui-router';

class NavHeader extends LitElement {
  private transitions = new TransitionController(this);

  render() {
    // Re-evaluated after every successful transition
    return html`Current state: ${this.transitions.current?.name}`;
  }
}
```

Scope it to specific states or react to parameter changes with a callback:

```ts
class UserDetail extends LitElement {
  private transitions = new TransitionController(this, {
    criteria: { to: 'users.detail' },
    callback: () => this.loadUser(this.transitions.params.userId),
  });
}
```

## Navigation Links

`uiSref` and `uiSrefActive` bind a link from the element; `srefHref`, `srefActiveClass` and `srefAriaCurrent` bind the same link from inside the attribute it writes, so the `href` is real markup a static analyser or server renderer can read — see [Attribute-part forms](https://lit-ui-router.dev/packages/lit-ui-router#attribute-part-forms).

## Documentation

Visit [lit-ui-router.dev](https://lit-ui-router.dev) for full documentation, tutorials, and API reference.
