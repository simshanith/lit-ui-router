---
title: UiViewController Outlet
description: Render a routed view inside a LitElement template with UiViewController, when to use it over <ui-view>, and how the two differ
type: guide
topic: views
---

# UiViewController Outlet

`<ui-view>` is the recommended way to render routed views in `lit-ui-router`.
[`UiViewController`](/reference/lit-ui-router/controllers/UiViewController) is
an opt-in controller-style alternative: a `LitElement` host creates
`new UiViewController(this)` and calls `outlet()` where the routed view belongs
in its own template, without a `<ui-view>` wrapper element.

The outlet exists for two narrow purposes:

- **Migration to or from `@lit-labs/router`**: a host calling
  `this.view.outlet()` mirrors `@lit-labs/router`'s `Routes.outlet()` idiom,
  so a host's template keeps its shape when an app moves between the two.
  The two routers don't run together through it.
- **Elements-free bundles**: paired with `lit-ui-router/pure` and an explicit
  `router` option, an app that never uses `<ui-router>` or `<ui-view>` defines
  no `lit-ui-router` custom elements and bundles without them.

`UiViewController` is not meant for extensive use, and mixing `<ui-view>` and
`UiViewController` within one application is advised against. Choose `<ui-view>`
by default; reach for the outlet only when you're moving to or from `@lit-labs/router`
or want an elements-free bundle, and move views to `<ui-view>` if you later need
multiple named viewports on one host, built-in fallback content, class-swap
holds, or server rendering.

The experimental `lit-ui-router/runtime` and `lit-ui-router/runtime/pure`
entries export `UiViewController` too, typed for a `ui-router-runtime` router.

## Basic usage

Construct `UiViewController` on a `LitElement` (or any
`ReactiveControllerHost & HTMLElement`) and call `outlet()` once in `render()`,
in child position. Adapted from
[`packages/lit-ui-router/src/specs/ui-view-controller.spec.ts`](https://github.com/simshanith/lit-ui-router/blob/main/packages/lit-ui-router/src/specs/ui-view-controller.spec.ts):

```ts check
import { html, LitElement } from 'lit';
import { UiViewController } from 'lit-ui-router';

class OutletHost extends LitElement {
  private readonly view = new UiViewController(this);

  override render() {
    return html`<main>${this.view.outlet()}</main>`;
  }
}
```

The constructor takes an optional
[`UiViewControllerOptions`](/reference/lit-ui-router/controllers/UiViewControllerOptions)
object with two fields:

- **`name`**: the view name to fill. Omitting it (or passing `''`) selects the
  `$default` view, matching `<ui-view>`. The name is read when the outlet
  registers.
- **`router`**: an explicit [`UIRouterLit`](/reference/lit-ui-router/core/UIRouterLit)
  instance. When passed, the controller skips ancestor discovery and answers
  [`routerContext`](/reference/lit-ui-router/core/routerContext) requests from
  the host's descendants — so `uiSref` links in the host's template and nested
  views inside the routed output find the router with no `<ui-router>` element.
  The host's own router requests (for example from a sibling
  `TransitionController(this)`) still bubble to any provider above the host.

When `router` is omitted, the controller discovers the router from an ancestor
`<ui-router>` (or `<ui-view>`, or a `ContextProvider` for `routerContext`) on
connect and follows `<ui-router>`'s placeholder router to the instance that
replaces it. If the `<ui-router>` provider upgrades after the host has already
connected, the controller re-seeks in `hostUpdate()` before the render that
reads `outlet()`.

Binding `outlet()` outside child position (such as in an attribute or property
expression) throws `UiViewController.outlet() must be used in child position`.

### Elements-free setup with `lit-ui-router/pure`

Importing from `lit-ui-router/pure` and passing `{ router }` defines neither
`<ui-router>` nor `<ui-view>`. Adapted from
[`packages/lit-ui-router/src/specs/ui-view-controller-pure.spec.ts`](https://github.com/simshanith/lit-ui-router/blob/main/packages/lit-ui-router/src/specs/ui-view-controller-pure.spec.ts):

```ts check
import { html, LitElement } from 'lit';
import { memoryLocationPlugin } from '@uirouter/core';
import {
  type LitStateDeclaration,
  UIRouterLit,
  UiViewController,
  uiSref,
} from 'lit-ui-router/pure';

const router = new UIRouterLit();
router.plugin(memoryLocationPlugin);

const states: LitStateDeclaration[] = [
  { name: 'hello', url: '/hello', component: () => html`<h1>Hello</h1>` },
  { name: 'about', url: '/about', component: () => html`<h1>About</h1>` },
];
states.forEach((state) => router.stateRegistry.register(state));
router.start();

class HelloApp extends LitElement {
  private readonly view = new UiViewController(this, { router });

  override render() {
    return html`
      <nav>
        <a ${uiSref('hello')}>Hello</a>
        <a ${uiSref('about')}>About</a>
      </nav>
      <main>${this.view.outlet()}</main>
    `;
  }
}
```

A minified production consumer bundle importing only `UIRouterLit` and
`UiViewController` from `lit-ui-router/pure` — measured with
`import.meta.env.DEV` folded to `false` and `lit` and `@uirouter/core`
external — is approximately 10.0 kB (3.9 kB gzip) under Rolldown and
10.4 kB (4.0 kB gzip) under esbuild, and excludes both `<ui-view>` and
`<ui-router>`.

## Host and template constraints

- **One controller per host.** Constructing a second `UiViewController` on the
  same host element throws immediately:

  ```text
  lit-ui-router: <<tag>> already has a UiViewController, and a host holds one outlet. Render <ui-view name="…"> elements in its place for named views.
  ```

  Disconnecting and reconnecting the host keeps its single controller working.
  Use [`<ui-view name="…">`](./named-views) when a single host needs multiple
  named viewports.

- **One `outlet()` call per rendered template.** Calling `outlet()` more than
  once in the same rendered template (or inside `repeat()`) is not guarded. The
  controller tracks only the last `ChildPart` it rendered into, so a template
  component renders twice, a class component's single element moves into the
  last slot leaving earlier slots empty, and nested views inside an earlier copy
  miss the outlet and register under the view above. Moving `outlet()` between
  mutually exclusive branches of a conditional template works normally because
  only one branch renders at a time.

## Routed element, lifecycle hooks, and `viewRendered`

`controller.routedElement` returns the element currently rendered by the
outlet:

- the element instance for a `LitElement` class component;
- the first `Element` rendered by a template-function component;
- `null` for a template that renders only text, while no state fills the view,
  or after the host's template stops rendering `outlet()` while connected.

Both [`uiCanExit` and `uiOnParamsChanged`](./component-lifecycle) are invoked
on `routedElement`, so they run on a template component's root element as well
as on a routed `LitElement` class. Detaching and re-attaching the host retains
the routed element and replays dynamic parameter changes missed while detached
to `uiOnParamsChanged`.

[`viewRendered(router, transition?)`](/reference/lit-ui-router/core/viewRendered)
waits for the outlet host's update and for `routedElement`'s update — including
a template component's root element — just as it does for `<ui-view>`.

## Nesting and `<ui-view>` fallback content

Nesting scopes to the outlet's rendered output, not to the whole host template:

- **Inside `outlet()` output**: a nested `<ui-view>`, another
  `UiViewController` host, or a relative `uiSref` finds this outlet as its
  parent view. A view registered against a different router receives no parent
  from this outlet.
- **Elsewhere in the host template**: a sibling `<ui-view name="sidebar">` or
  relative `uiSref('.child')` rendered beside `this.view.outlet()` bubbles past
  the outlet and resolves against the view above the host.

If an outlet host is authored inside a `<ui-view>`'s
[fallback content](./view-fallback-content), its registration finds that
enclosing `<ui-view>` as its parent, matching a nested `<ui-view>` placed in
fallback content, while `uiSref` links there still resolve against the view
above. An unnamed outlet — like an unnamed `<ui-view>` — inside an unfilled
`<ui-view>`'s fallback content falls back to the root creation context, matches
the active root `$default` view, and renders that subtree inside itself without
end; pass `{ name }` when placing an outlet in fallback content.

## Missing-router development warning

In development builds (gated on both `import.meta.env.DEV` and Lit's
development build), if an outlet host completes an update with neither a
`router` option nor an ancestor router provider, it logs one warning per host
element:

```text
lit-ui-router: new UiViewController() on <<tag>> found no <ui-router> ancestor, so it will never render a routed view. Wrap this subtree in <ui-router>, or pass a router explicitly.
```

The warning runs in `hostUpdated()` after `hostUpdate()` has given a
late-upgrading `<ui-router>` a chance to answer, so a provider defined after
the host connects stays silent. The warning and its message text are stripped
from production builds; see
[Development and Production Builds](./development-builds).

## Differences from `<ui-view>`

`UiViewController` shares view registration and hook dispatch with `<ui-view>`,
but deliberately does not duplicate several `<ui-view>` features:

| Feature                  | `<ui-view>`                                                               | `UiViewController`                                                                         | What to do instead                                                                                              |
| ------------------------ | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| Class-to-class swap hold | Keeps the outgoing class element on screen until the incoming one updates | Replaces the element directly in the same Lit update, with no swap hold                    | Use `<ui-view>` if layout continuity during class-to-class swaps matters                                        |
| Fallback content         | Captures light-DOM children and shows them when unfilled                  | None; `outlet()` renders Lit's `nothing` when unfilled                                     | Render fallback conditionally in the host template (for example via `TransitionController`), or use `<ui-view>` |
| `routed` attribute       | Marks `routedElement` with `routed` for `ui-view > [routed]` CSS          | None                                                                                       | Style a wrapper around `${this.view.outlet()}` or read `this.view.routedElement`                                |
| SSR and hydration        | Prerendered and hydrated by `lit-ui-router-ssr`                           | Client-only; `lit-ui-router-ssr` neither prerenders nor hydrates outlets                   | Move views to `<ui-view>` when adopting `lit-ui-router-ssr`                                                     |
| `parentUiViewContext`    | Answers `parentUiViewContext` with itself (`ParentUiView`)                | Does not answer `parentUiViewContext`; consumers get the nearest `<ui-view>` above, if any | Consume [`routerContext`](/reference/lit-ui-router/core/routerContext) (or `requestRouter`) for the router      |

Note on fallback checks: `outlet()` returns a `DirectiveResult` whose rendered
value is `nothing` while unfilled, not the `nothing` sentinel itself. Because a
`DirectiveResult` is always truthy, ``this.view.outlet() || html`<p>Empty</p>` ``
never shows the fallback; drive fallback markup from router state instead, or
use `<ui-view>`.

## Moving from `@lit-labs/router`

Where a `@lit-labs/router` host owns a `Routes` controller and calls
`this.routes.outlet()`, the `lit-ui-router` equivalent owns a `UiViewController`
and calls `this.view.outlet()`:

```ts
// @lit-labs/router
class AppShell extends LitElement {
  private readonly routes = new Routes(this, [
    { path: '/hello', render: () => html`<h1>Hello</h1>` },
    { path: '/about', render: () => html`<h1>About</h1>` },
  ]);

  override render() {
    return html`<main>${this.routes.outlet()}</main>`;
  }
}
```

With `UiViewController`, state declarations live on `UIRouterLit` instead of on
the host class, and the host renders the outlet in the same spot:

```ts check
import { html, LitElement } from 'lit';
import { hashLocationPlugin } from '@uirouter/core';
import {
  type LitStateDeclaration,
  UIRouterLit,
  UiViewController,
} from 'lit-ui-router/pure';

const router = new UIRouterLit();
router.plugin(hashLocationPlugin);

const states: LitStateDeclaration[] = [
  { name: 'hello', url: '/hello', component: () => html`<h1>Hello</h1>` },
  { name: 'about', url: '/about', component: () => html`<h1>About</h1>` },
];
states.forEach((state) => router.stateRegistry.register(state));
router.start();

class AppShell extends LitElement {
  private readonly view = new UiViewController(this, { router });

  override render() {
    return html`<main>${this.view.outlet()}</main>`;
  }
}
```

If you later adopt named views, fallback content, or `lit-ui-router-ssr`,
replace `new UiViewController(this, { router })` and `${this.view.outlet()}`
with `<ui-view>`, pass `.uiRouter=${router}` or wrap the tree in
`<ui-router .uiRouter=${router}>`, and register `<ui-router>`/`<ui-view>` via
the root `lit-ui-router` entry. State declarations, resolves, hooks, and
`uiSref` links stay unchanged.

## Further reading

- [`UiViewController` API reference](/reference/lit-ui-router/controllers/UiViewController)
- [Routed Components](./routed-components) — `uiViewProps`, typed resolves,
  lazy loading, and `<ui-view>`'s `routedElement` and swap hold
- [Named Views](./named-views) — filling multiple `<ui-view name="…">` viewports
- [View Fallback Content](./view-fallback-content) — `<ui-view>` fallback capture
  and prerendered shells
- [Reactive Components](./reactive-components) — `TransitionController`,
  `routerContext`, and `parentUiViewContext`
- [`lit-ui-router` package page](/packages/lit-ui-router) — entry points,
  including `lit-ui-router/pure`
