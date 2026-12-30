---
title: Reactive Components
description: Keep any component in sync with the router using TransitionController
type: guide
topic: reactivity
---

# Reactive Components

`<ui-view>` re-renders **routed** components automatically. But most apps
also have components _outside_ the viewport that depend on router state — a
nav header highlighting the active section, a breadcrumb trail, a user menu
that appears after login. Lit doesn't know these components care about the
router, so by default they render once and go stale.

[`TransitionController`](/reference/lit-ui-router/controllers/TransitionController) is
`lit-ui-router`'s built-in answer: a zero-dependency Lit
[ReactiveController](https://lit.dev/docs/composition/controllers/) that
calls `host.requestUpdate()` whenever a matching transition event fires.

## Basic usage

```ts check
import { html, LitElement } from 'lit';
import { TransitionController } from 'lit-ui-router';

class NavHeader extends LitElement {
  private transitions = new TransitionController(this);

  render() {
    // Re-evaluated after every successful transition
    return html`
      <span>Current state: ${this.transitions.current?.name}</span>
      ${this.transitions.includes('admin.**') ? html`<admin-toolbar></admin-toolbar>` : null}
    `;
  }
}
```

No wiring is needed: on `hostConnected` the controller discovers the router
from the nearest `<ui-router>` (or `<ui-view>`) ancestor with a
`context-request`, registers its transition hooks, and deregisters
them all on `hostDisconnected` — nothing leaks when elements come and go
from the DOM.

## Router discovery

Controllers find the router. Anything else — a store, an element
that is not a Lit host, a third-party component — asks the same provider
directly, over the community
[`context-request` protocol](https://github.com/webcomponents-cg/community-protocols/blob/main/proposals/context.md)
from the `lit-ui-router/context` entry.
[`requestRouter(target)`](/reference/lit-ui-router/core/requestRouter) returns the
router a provider answered with synchronously, or `undefined`, and takes any
`EventTarget`. [`routerContext`](/reference/lit-ui-router/core/routerContext) is the
key, in the protocol's branded shape, so `@lit/context` consumes it with
nothing in between:

```ts
import { consume } from '@lit/context';
import { routerContext } from 'lit-ui-router/context';
import type { UIRouterLit } from 'lit-ui-router';

class UserMenu extends LitElement {
  @consume({ context: routerContext })
  router!: UIRouterLit;
}
```

An app on `lit-ui-router/runtime` imports `UIRouterLit` from there, and loads
[`lit-ui-router/runtime/types`](/packages/lit-ui-router#the-experimental-runtime-entry)
(`lit-ui-router/runtime/tag-map` on 1.26 to 1.30), which fills in
`RouterContextTypes` so the key carries that router.

The [Hello Solar System (Signals)](/examples/#hello-solar-system-signals)
example consumes it this way, beside a context of its own that hands routed
views a signal.

Any `ContextProvider` of `routerContext` on an ancestor serves the controllers
and directives too. A `subscribe` request answered with the placeholder
router `<ui-router>` creates on connect is called again when the app replaces
it, and `<ui-view>` passes that on to its own subscribers; any other answer is
one call and a no-op unsubscribe.

`<ui-router>` also answers the house `ui-router-context` event, which
[`UIRouterLitElement.seekRouter(element)`](/reference/lit-ui-router/components/UIRouterLitElement)
dispatches, and `lit-ui-router`'s controllers and directives fall back to it
when no `context-request` provider answers. Both are deprecated in favor of
`context-request`.

`<ui-view>` answers the same way for its own key,
[`parentUiViewContext`](/reference/lit-ui-router/core/parentUiViewContext): a
`@consume({ context: parentUiViewContext })` or
`requestContext(element, parentUiViewContext)` gets the nearest enclosing
`<ui-view>` as a [`ParentUiView`](/reference/lit-ui-router/types/ParentUiView) — the
element itself, with the view name it fills and the router it renders for. A
nested view gets the view above it rather than itself; an element that needs
more than that surface narrows with `instanceof UiView`.
[`UiViewController`](./ui-view-controller) does not answer
`parentUiViewContext`, so a consumer inside an outlet's output receives the
nearest `<ui-view>` above it, if there is one; consume `routerContext` (which
`UiViewController` answers when passed `{ router }`) to reach the router
instead.

When there is no tree at all to bubble through — a server render, a test — the
same entry publishes a router directly: `withRouterSync(router, run)` scopes it
to one synchronous call, and code that call reaches gets it from
`getScopedRouter()`. `TransitionController` and
[`SrefStatusController`](#active-link-status) read it from there themselves
while their host is not connected, so a server render draws the state the
client starts from. `provideRouter(root, router)` is the event-target side of
the same hand-off, answering `context-request` on a plain `EventTarget`; see
[Server-Side Routing](./server-route-matching#the-router-on-the-server).

## Reading router state

The controller exposes the essentials directly:

| Member                | What it returns                                                                    |
| --------------------- | ---------------------------------------------------------------------------------- |
| `current`             | The current `StateDeclaration` (`globals.current`)                                 |
| `params`              | The current parameter values (`globals.params`)                                    |
| `transition`          | The most recent observed `Transition`; in a server render, the last successful one |
| `includes(state, p?)` | `StateService.includes` — supports glob patterns like `'admin.**'`                 |
| `router` / `globals`  | The discovered `UIRouter` instance and its globals                                 |

In a server render, `transition.from()` reflects the server router's history. If
one router draws several pages, reset it between them with
[`resetRouter(router)`](/reference/ui-router-server/ssr/functions/resetRouter), or
don't render `from()`.

## Scoping with criteria and callbacks

By default the controller observes every successful transition. Options
narrow that down and let you run logic before the re-render:

```ts
class UserDetail extends LitElement {
  private transitions = new TransitionController(this, {
    criteria: { to: 'users.detail' },
    callback: () => this.loadUser(this.transitions.params.userId),
  });
}
```

- `criteria` — a
  [HookMatchCriteria](https://ui-router.github.io/core/docs/latest/interfaces/_transition_interface_.hookmatchcriteria.html)
  limiting which transitions notify the host (`to`, `from`, glob patterns,
  predicate functions)
- `callback` — invoked before `requestUpdate()` with `(transition, reason)`
  (`'onSuccess'`, `'hostConnected'`, …). The `'hostConnected'` sync runs
  unconditionally on connect, ignoring `criteria`, and passes `undefined` for
  `transition` if none has succeeded yet.
- `events` — which lifecycle events to observe; defaults to `['onSuccess']`,
  and accepts any of `'onBefore' | 'onStart' | 'onSuccess' | 'onError'`
- `router` — an explicit router instance, skipping context discovery

For `'onBefore'` and `'onStart'` events, the callback's return value is
passed back to UI-Router as a
[HookResult](https://ui-router.github.io/core/docs/latest/modules/_transition_interface_.html#hookresult)
— so a controller can even cancel or redirect pending transitions.

## Reconnect safety

On every (re)connect the controller synchronizes once with the router's
current state before any new transition fires. Components that enter the DOM
_after_ navigation completed — or that are detached and re-attached, as with
[sticky states](https://github.com/ui-router/sticky-states) — render fresh
values immediately instead of waiting for the next transition.

## Active-link status

A nav link needs more than "the router moved": it needs to know whether _its_
state is the current one.
[`SrefStatusController`](/reference/lit-ui-router/controllers/SrefStatusController)
exposes exactly that — `active`, `exact`, `entering`, `exiting` — and leaves
the rendering to you:

```ts check
import { html, LitElement } from 'lit';
import { property } from 'lit/decorators.js';
import { classMap } from 'lit/directives/class-map.js';
import { srefHref, SrefStatusController } from 'lit-ui-router';

class NavLink extends LitElement {
  @property({ type: Boolean }) locked = false;

  private users = new SrefStatusController(this, { state: 'users' });

  render() {
    return html`<a
      href=${srefHref('users')}
      class=${classMap({ 'nav-link': true, active: this.users.active, disabled: this.locked })}
      aria-current=${this.users.ariaCurrent()}
      >Users</a
    >`;
  }
}
```

This is the composition path [`srefActiveClass`](/reference/lit-ui-router/directives/srefActiveClass)
cannot offer: `srefActiveClass` must be the only expression in a `class`
attribute, so it and `classMap` cannot share one. Reach for the directive when the
link's classes are all the component needs; reach for the controller when the
status is one input among several.

The controller takes the same target as the directives — `state`, `params`,
`options`, or no `state` at all to watch the `srefHref` or `uiSref` links the
host renders — plus:

- `retarget({ state, params, options })` — point it at another state, for a
  host that takes the state as a property
- `ariaCurrent(value?)` — the `aria-current` token for the current status, or
  `nothing`; `value` accepts a token or `{ exact, active }`
- `router` — an explicit router instance, skipping context discovery. Passing
  it also computes the status in the constructor, so it is there for the very
  first render and needs no DOM at all.

Only a change in one of the four flags or the watched targets requests a host
update, so transitions that leave the link alone cost no render.

The directives themselves are compared with `uiSref`/`uiSrefActive` in
[Design System Links](./design-system-links#element-part-or-attribute-part),
and their server-side story is in
[Server-Side Routing](./server-route-matching#links-a-server-renderer-can-read).

## See it live

The same problem, solved with the
[MobX bindings](/packages/lit-ui-router-mobx): `<app-root>` sits outside every
`<ui-view>`, so it never receives fresh view props, and reaction controllers
keep its breadcrumb and visit counter in sync. Swap
`RouterReactionController` for `TransitionController` and the shape is
identical — a controller on the host, a value read in `render()`.

In both idioms the controllers only read. The example's one write to app
state — recording an arrival — sits in an `onSuccess` hook, because an effect
caused by navigating belongs to the navigation, not to a component watching
it.

This is the minimal version — the solar-system tutorial with a store layered
in where the router stops helping, small enough to read in one sitting. For
the full comparison, the sample apps below build the same application four
times, once in each reactivity idiom.

<LiveExample name="hellosolarsystem-mobx" />

## See it in a real app

The <a href="/app" target="_self">vanilla sample app</a> is built on this
pattern — its
[`App`](https://github.com/simshanith/lit-ui-router/blob/main/apps/sample-app-lit-vanilla/src/app/main/App.ts),
nav header, and message compose view each use a `TransitionController`. The
behaviorally identical <a href="/app-mobx" target="_self">MobX</a>,
<a href="/app-effect" target="_self">Effect</a>, and
<a href="/app-signals" target="_self">Signals</a> sample apps solve the same
problems with their companion packages —
[`lit-ui-router-mobx`](/packages/lit-ui-router-mobx),
[`lit-ui-router-effect`](/packages/lit-ui-router-effect), and
[`lit-ui-router-signals`](/packages/lit-ui-router-signals). If your app already
uses one of those libraries, prefer its bindings; the
[four codebases](https://github.com/simshanith/lit-ui-router/tree/main/apps)
compare the idioms file-by-file.
