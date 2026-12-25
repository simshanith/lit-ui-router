# ui-router-navigation-location-plugin

[![npm version](https://img.shields.io/npm/v/ui-router-navigation-location-plugin.svg)](https://npmx.dev/package/ui-router-navigation-location-plugin)
[![GitHub Release](https://img.shields.io/github/v/release/simshanith/lit-ui-router?filter=ui-router-navigation-location-plugin@*&color=blue)](https://lit-ui-router.dev/gh/releases/ui-router-navigation-location-plugin/latest)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://opensource.org/licenses/MIT)
[![Website](https://img.shields.io/website?url=https%3A%2F%2Flit-ui-router.dev)](https://lit-ui-router.dev)
[![codecov](https://codecov.io/gh/simshanith/lit-ui-router/graph/badge.svg?component=navigation-location-plugin)](https://app.codecov.io/gh/simshanith/lit-ui-router?components%5B0%5D=navigation-location-plugin)
[![Can I Use Navigation API](https://img.shields.io/badge/caniuse-Navigation%20API-orange)](https://caniuse.com/mdn-api_navigation)

A UI-Router location plugin that uses the modern browser Navigation API for URL management.

## Features

- Uses the modern [Navigation API](https://developer.mozilla.org/en-US/docs/Web/API/Navigation_API) instead of the History API
- Exposes UIRouter context in navigation events
- Proper `<base href>` handling for non-root deployments
- Supports navigation state and title metadata

## Installation

```bash
npm install ui-router-navigation-location-plugin
```

The type declarations reference the global `Navigation`, `NavigateEvent` and `NavigationInterceptOptions` types, which TypeScript ships from 6.0. On TypeScript 5.x, also install `@types/dom-navigation` and add `"dom-navigation"` to `compilerOptions.types`.

## Quick Start

Framework bindings (`UIRouterLit`, and likewise the React and Angular bindings) set up the router's services for you. A plain `@uirouter/core` `UIRouter` needs `servicesPlugin` registered before the location plugin:

```typescript check
import { UIRouter, servicesPlugin } from '@uirouter/core';
import { navigationLocationPlugin } from 'ui-router-navigation-location-plugin';

const router = new UIRouter();
router.plugin(servicesPlugin);
router.plugin(navigationLocationPlugin);
```

## Navigation Event Interception

The plugin intercepts the navigations it starts, so a router transition commits as a same-document navigation. The `intercept` option returns the [`NavigationInterceptOptions`](https://developer.mozilla.org/en-US/docs/Web/API/NavigateEvent/intercept#options) for each of those navigations, with the router available as `event.info.uiRouter` — it is where the app's extra work goes: view transitions, analytics, progress UI. The function runs after the router transition has committed, so `handler` governs when `navigation.transition.finished` settles and when the browser resets focus and restores scroll, not the transition itself.

```typescript
import {
  navigationLocationPlugin,
  type NavigationLocationPluginOptions,
} from 'ui-router-navigation-location-plugin';

router.plugin(navigationLocationPlugin, {
  intercept: (event) => ({
    async handler() {
      // the app's extra work: view transitions, analytics, progress UI…
    },
  }),
} satisfies NavigationLocationPluginOptions);
```

Without the option, the plugin intercepts with a handler that resolves immediately.

### Focus

The plugin intercepts with `focusReset: 'manual'`, so focus stays where it was across a router navigation, as it does under `pushStateLocationPlugin`. A `focusReset` returned from `intercept` takes precedence; `'after-transition'` restores the platform behaviour of moving focus to `<body>` after each navigation, as a full page load would.

Keeping focus in place suits list–detail and in-page navigation. When a navigation replaces the view that held focus, the focused element leaves the document and focus falls back to `<body>`; move it yourself, for example to the new view's heading:

```typescript
router.transitionService.onSuccess({}, () => {
  requestAnimationFrame(() =>
    document.querySelector<HTMLElement>('main h1')?.focus(),
  );
});
```

The heading needs `tabindex="-1"` to take focus. See [Focus handling](https://developer.chrome.com/docs/web-platform/navigation-api#focus_handling) for the platform behaviour.

### Scroll

The plugin leaves `scroll` at the platform default, `'after-transition'`: once `handler` settles, the browser scrolls each router navigation to its URL's fragment, or to the top of the page. `pushStateLocationPlugin` leaves the scroll position where it was. Back and forward are traversals the plugin leaves alone unless asked (see [Back and forward](#back-and-forward)); the browser then restores their scroll position straight away under either plugin.

The default handler resolves immediately, so the browser can scroll before the new view has rendered. `intercept` runs once per navigation, while the router's `globals.transition` is still the transition being committed, so the scroll behaviour can depend on the route. In this example, a state flagged `data: { keepScroll: true }` (say, a message opening beside its list) returns `scroll: 'manual'` and keeps the list where it was. Every other navigation waits a frame for the views to render, then calls `event.scroll()` before any slower work:

```typescript
router.plugin(navigationLocationPlugin, {
  intercept: (event) => {
    const { transition } = event.info.uiRouter.globals;
    if (transition?.to().data?.keepScroll) {
      return { scroll: 'manual' };
    }
    return {
      async handler() {
        await new Promise(requestAnimationFrame);
        event.scroll();
        // slower work: analytics, prefetching…
      },
    };
  },
} satisfies NavigationLocationPluginOptions);
```

The sample app runs this example in [`router.config.ts`](https://github.com/simshanith/lit-ui-router/blob/main/apps/sample-app-shared/src/router.config.ts), flagging its message and contact detail states with `keepScroll`.

See [Scroll handling](https://developer.chrome.com/docs/web-platform/navigation-api#scroll_handling) for the platform behaviour.

#### Back and forward

A back or forward traversal starts a router transition only once the browser has committed it, so the browser restores the scroll position before the previous view is back, and a page that is shorter in the meantime loses it. The `interceptTraverse` option makes the plugin intercept those traversals with a handler that waits for the router transition, including its redirects, so `scroll: 'after-transition'` restores the position once the view has rendered:

```typescript
router.plugin(navigationLocationPlugin, {
  interceptTraverse: true,
} satisfies NavigationLocationPluginOptions);
```

The sample app passes `interceptTraverse: true` alongside its `intercept` in [`router.config.ts`](https://github.com/simshanith/lit-ui-router/blob/main/apps/sample-app-shared/src/router.config.ts).

Pass a function instead of `true` to return the `NavigationTraverseInterceptOptions` for each traversal. The function runs at `navigate` time, before the router transition exists, so its `focusReset` and `scroll` are fixed before the destination state is known. Its `handler` runs after the router transition settles, which is the place to wait for views that render later, and receives that transition, or `undefined` when the traversal's URL started none. To restore scroll only for some states, return `scroll: 'manual'` and call `event.scroll()` from the handler:

```typescript
router.plugin(navigationLocationPlugin, {
  interceptTraverse: (event) => ({
    scroll: 'manual',
    async handler(transition) {
      if (!transition?.to().data?.keepScroll) {
        await new Promise(requestAnimationFrame);
        event.scroll();
      }
    },
  }),
} satisfies NavigationLocationPluginOptions);
```

`focusReset` defaults to `'manual'` as it does for `intercept`. Firefox, and WebKit in an iframe, restore scroll against the last layout, so the plugin forces a layout once `handler` settles. A navigation that supersedes the traversal ends the wait.

In WebKit, a traversal that supersedes another traversal (back, then back again) commits, but its `navigation.transition.finished` rejects with an `AbortError`; the router still ends on the state of the URL, so code that awaits `finished` should not treat that rejection as a failed navigation.

Listeners that only observe navigations can tell router-driven ones apart with `isUIRouterNavigateEvent`, which also narrows `event.info` to carry the router.

## What Else Observes Navigation

`navigation.navigate()` does not call `history.pushState`, does not call `history.replaceState`, and does not fire `popstate`. Anything that watches for navigation by patching those methods — Google Analytics' enhanced measurement is the common case, and most session-replay and RUM shims do the same — is blind to router-driven navigation under this plugin. Nothing throws; the events simply stop arriving.

The gap is narrower than it first looks. Taking gtag as the worked example:

| Navigation                | Who sees it                     |
| ------------------------- | ------------------------------- |
| Cold load                 | gtag, via its own `config` call |
| Router transition         | **nobody** — this is the gap    |
| Back/forward (`traverse`) | gtag, via `popstate`            |

So the fix is not "switch the integration off and send everything by hand" — that double-counts traversals. Send exactly what the observer cannot see, by reading the navigation kind off a second `navigate` listener:

```typescript
let lastNavigationType = '';

// records only — a `navigate` listener is an interception boundary
// solely when it calls `event.intercept()`
window.navigation.addEventListener('navigate', (event) => {
  lastNavigationType = event.navigationType;
});

router.transitionService.onSuccess({}, () => {
  // read once per transition: a transition with no `navigate` event of its
  // own must not reuse the previous one's kind
  const navigationType = lastNavigationType;
  lastNavigationType = '';

  if (navigationType === 'push' || navigationType === 'replace') {
    gtag('event', 'page_view', { page_location: location.href });
  }
});
```

See [What else observes navigation](https://lit-ui-router.dev/packages/ui-router-navigation-location-plugin#what-else-observes-navigation) for the full walkthrough.

## Reaching Past the Router

A `navigate` listener of the app's own is correct for a navigation the router does not own, such as a link that leaves the app while a draft is unsaved. On the router's own navigations it is a smell: guard those with transition hooks and do extra work through `intercept`. See [Reaching past the router](https://lit-ui-router.dev/packages/ui-router-navigation-location-plugin#reaching-past-the-router) for when each applies, with a live example.

## Cancelling Rejected Navigations Before They Commit

A link or `navigation.navigate()` that the plugin didn't start commits its URL before the router hears of it. The router transition starts at `currententrychange`, so a guard that rejects it runs after the URL has changed, and `@uirouter/core` puts the last good URL back by replacing the entry. The `precommit` option runs that transition first, inside the navigation's [`precommitHandler`](https://developer.mozilla.org/en-US/docs/Web/API/NavigateEvent/intercept#precommithandler), so the URL commits only once the router has taken it:

```ts check
import { UIRouter, servicesPlugin } from '@uirouter/core';
import {
  navigationLocationPlugin,
  type NavigationLocationPluginOptions,
} from 'ui-router-navigation-location-plugin';

const router = new UIRouter();
router.plugin(servicesPlugin);
router.plugin(navigationLocationPlugin, {
  precommit: true,
} satisfies NavigationLocationPluginOptions);
```

- A rejected or ignored transition cancels the navigation. The URL and history never change, and the `committed` and `finished` promises of `navigation.navigate()` reject with an `AbortError`.
- A redirect, from a state's `redirectTo`, a hook or a string url rule, commits the redirect target's URL as the navigation's single entry, through `NavigationPrecommitController.redirect()`.
- It takes push and replace navigations to a URL below the `<base href>` that a state's URL, a `when()` rule or another rule of the app's own matches, and commits them as same-document navigations with `focusReset: 'manual'`, so a plain link to a routed URL stays in the app without a `navigate` listener of your own. An `otherwise` rule alone doesn't make a URL the router's: a URL only it matches, such as a file download or another app on the same origin, is left to the browser, as are a URL outside the `<base href>`, a form submission, a download, a reload, a navigation an earlier listener cancelled, and any navigation while the router isn't listening to the URL.
- While the transition runs, the router reads the destination as the current URL, though `location` still shows the URL being left. `onChange` listeners receive `{ url }` with the destination before the commit, and nothing at the commit itself.
- `history.pushState()` and `history.replaceState()` calls commit first too: they apply at once, as their callers expect, and a rejected one is put back as without the option. A fragment navigation the option takes no longer fires `hashchange`.
- Where `NavigationPrecommitController` is missing (`'NavigationPrecommitController' in window`), or the browser won't let the plugin cancel the navigation, the navigation commits first, as without the option. Precommit handlers are [Baseline newly available](https://web-platform-dx.github.io/web-features-explorer/features/navigation-precommit-handlers/) since 2026-12-14, in Chrome and Edge 146, Firefox 148 and Safari 27.3; the plugin's own floor, Firefox 147 and Safari 26.2, predates them.
- Back and forward traversals keep committing first: browsers refuse a `precommitHandler` on a traversal. [`interceptTraverse`](#back-and-forward) and [`locationRollbackPlugin`](#rolling-back-rejected-url-changes) cover those.

## Rolling Back Rejected URL Changes

When a guard rejects a transition that came from a same-document URL change (a back or forward, a hash change, a `urlService.url()` push, or a link or `navigation.navigate()` that your own `navigate` listener intercepts), the browser has already moved to the new entry. `@uirouter/core` puts the last good URL back by **replacing** that entry, so a rejected back turns history `[A, B]` into `[B, B]`. The `ui-router-navigation-location-plugin/rollback` entry traverses back to the last good entry instead, and history stays `[A, B]`:

```ts check
import { UIRouter, servicesPlugin } from '@uirouter/core';
import { navigationLocationPlugin } from 'ui-router-navigation-location-plugin';
import { locationRollbackPlugin } from 'ui-router-navigation-location-plugin/rollback';

const router = new UIRouter();
router.plugin(servicesPlugin);
router.plugin(navigationLocationPlugin);
// after the location plugin
router.plugin(locationRollbackPlugin);
```

- It requires the Navigation API, and tracks its entry keys under this plugin and under core's `pushStateLocationPlugin`; `history.state` is left alone. Without the Navigation API, or under any other location service such as `memoryLocationPlugin`, it is a no-op and core's replace stands. The returned plugin's `strategy` reads `'navigation'` or `'none'`, so an app can check which it got.
- It detects the location service by its plugin name, so a push-state service you install yourself or through a subclass resolves `'none'`. Pass `{ strategy: 'navigation' }` to skip detection: `router.plugin(locationRollbackPlugin, { strategy: 'navigation' })`.
- Only an aborted transition rolls back, including a URL change redirected into a rejection. An ignored one keeps core's replace, which canonicalizes an equivalent URL.
- A rejected push still leaves the rejected URL as a forward entry; [`precommit`](#cancelling-rejected-navigations-before-they-commit) cancels a link or `navigation.navigate()` before it pushes one.
- A rejected move between two entries with the same URL (such as from a URL-less child state, or after a `location: false` transition) is not rolled back; the router state and URL stay right, and only the history position stays on the new entry.
- It registers as `'locationRollback'`, so `router.getPlugin('locationRollback')` returns it. Installing it again while a `'navigation'` install is live returns that plugin and ignores the new options; a `'none'` install, such as one made before the location plugin, is replaced.
- Core's `pushStateLocationPlugin` doesn't sync `navigation.navigate()`, so under it a rejected `navigate()` is never rolled back.
- A newer navigation that overtakes a rollback traversal wins. When the traversal still lands, the plugin traverses back to the entry that navigation left you on, so a replace to C during the rollback ends `[A, C]`.
- Firefox never lands or settles a rollback traversal overtaken by a push before its `navigate` event fires ([#2741](https://github.com/simshanith/lit-ui-router/issues/2741)). In every engine, half a second after such an overtake, the plugin treats the traversal as dropped: if no newer navigation took over, core's replace puts the last good URL back, and rollbacks to that entry use core's replace until a history traversal lands there. Chromium and WebKit fire the traversal's own `navigate` event before that timer, even across a long main-thread stall; if the timer ran first, the late landing would count as a plain traversal and leave you on the rolled-back entry. Firefox hands the dropped traversal's `info` to the next traversal to that entry, so in Firefox a back or forward there within that half second is taken for the late landing and bounced to the entry the newer navigation left you on. Separately, Firefox fires a traversal's `navigate` event a task before committing; a push in that gap rejects the traversal's promises with `AbortError`, yet the traversal still commits and pulls the router back to the rolled-back entry.
- A rollback traversal the browser refuses for any reason other than a newer navigation goes to `router.stateService.defaultErrorHandler()`, and core's replace puts the last good URL back.
- The rollback traversal's navigate `info` is the plugin's own, not a [`UIRouterNavigateInfo`](#uirouternavigateinfo), so under [`interceptTraverse`](#back-and-forward) your function runs for it, and its `handler` receives `undefined`: the landing starts no transition.
- It wraps `router.urlRouter.update` (deprecated) and `router.urlService.sync`. An optional `rollback()` hook on core's `LocationServices` would replace both.

## API

### `navigationLocationPlugin`

Factory function that creates a `LocationPlugin` for use with UIRouter. Options passed to `router.plugin()` reach the location service.

```typescript
router.plugin(navigationLocationPlugin);
router.plugin(navigationLocationPlugin, options);
```

```typescript
function navigationLocationPlugin(
  router: UIRouter,
  options?: NavigationLocationPluginOptions,
): LocationPlugin;
```

### `NavigationLocationPluginOptions`

```typescript
interface NavigationLocationPluginOptions {
  intercept?: (event: UIRouterNavigateEvent) => NavigationInterceptOptions;
  interceptTraverse?:
    | true
    | ((event: NavigateEvent) => NavigationTraverseInterceptOptions);
  precommit?: boolean;
  fallback?: (router: UIRouter) => LocationPlugin;
}

interface NavigationTraverseInterceptOptions extends Omit<
  NavigationInterceptOptions,
  'handler'
> {
  handler?: (transition: Transition | undefined) => void | PromiseLike<void>;
}
```

- `intercept` — called for each navigation the service starts, after the router transition has committed; its return value is handed to `event.intercept()`. See [Navigation Event Interception](#navigation-event-interception).
- `interceptTraverse` — opts back/forward traversals into interception that waits for the router transition they start; a function returns the `NavigationTraverseInterceptOptions` for each, whose `handler` receives the settled router transition. See [Back and forward](#back-and-forward).
- `precommit` — runs the router transition of a link or `navigation.navigate()` the plugin didn't start before its URL commits, cancelling a rejected one. See [Cancelling Rejected Navigations Before They Commit](#cancelling-rejected-navigations-before-they-commit).
- `fallback` — the location plugin to install instead where the Navigation API is missing. See [Browser Compatibility](#browser-compatibility).

### `NavigationLocationService`

The location service class. It implements `LocationServices` from `@uirouter/core` itself, with no runtime import of core, and handles URL reading and writing using the Navigation API. Its constructor takes the router and `NavigationLocationPluginOptions`.

#### `protected _navigation(): Navigation`

Returns the Navigation API object the service drives — the single seam through
which every `navigation` touch point goes (`addEventListener` on construct,
`navigate` on `_set`, `removeEventListener` on `dispose`).

Override it in a subclass to substitute a stub, so tests can assert against the
calls the service makes without booting a browser to spy on a global:

```typescript
class StubbedNavigationLocationService extends NavigationLocationService {
  readonly calls: string[] = [];

  protected override _navigation(): Navigation {
    return {
      addEventListener: () => {},
      removeEventListener: () => {},
      navigate: (url: string) => {
        this.calls.push(url);
        return { committed: Promise.resolve(), finished: Promise.resolve() };
      },
    } as unknown as Navigation;
  }
}
```

### `isUIRouterNavigateEvent(event)`

Type guard function to check if a `NavigateEvent` was triggered by UIRouter: its `info.uiRouter` is a router a `NavigationLocationService` serves. Use it in a `navigate` listener that observes navigations to read the router off `event.info`; the plugin intercepts its own navigations, and extra work on them goes through the `intercept` option.

```typescript
function isUIRouterNavigateEvent(
  event?: NavigateEvent,
): event is UIRouterNavigateEvent;
```

### `UIRouterNavigateEvent`

Extended `NavigateEvent` interface with UIRouter metadata in the `info` property.

### `UIRouterNavigateInfo`

Interface for the navigation event info containing the `uiRouter` instance.

```typescript
interface UIRouterNavigateInfo {
  uiRouter: UIRouter;
}
```

### `UrlChangeEvent`

What a url change listener registered with `onChange` receives: the Navigation API's `currententrychange` event, `{ url }` when `fireAfterUpdate` is on, or `undefined` when the service is disposed.

### `QueryValues`

The shape of the query parameters `search()` returns, by name; a repeated name collects its values in order. `search()` itself is typed `any`, as core types it.

### `locationRollbackPlugin`

Imported from `ui-router-navigation-location-plugin/rollback`. Pass it to `router.plugin(...)` after the location plugin; see [Rolling Back Rejected URL Changes](#rolling-back-rejected-url-changes).

## Browser Compatibility

The Navigation API is supported in all modern engines:

| Browser | Support |
| ------- | ------- |
| Chrome  | 102+    |
| Edge    | 102+    |
| Firefox | 147+    |
| Safari  | 26.2+   |

Check [caniuse.com](https://caniuse.com/mdn-api_navigation) for current support status.

Tested in Chromium, Firefox, and WebKit.

Without the Navigation API, the plugin throws an `Error` naming the missing API, unless you pass `fallback`: a location plugin it installs in its place. `pushStateLocationPlugin` from `@uirouter/core` keeps the same URLs on the History API:

```ts check
import {
  pushStateLocationPlugin,
  servicesPlugin,
  UIRouter,
} from '@uirouter/core';
import {
  navigationLocationPlugin,
  type NavigationLocationPluginOptions,
} from 'ui-router-navigation-location-plugin';

const router = new UIRouter();
router.plugin(servicesPlugin);
router.plugin(navigationLocationPlugin, {
  interceptTraverse: true,
  fallback: pushStateLocationPlugin,
} satisfies NavigationLocationPluginOptions);
```

The fallback is called with the router, and has none of `intercept`, `interceptTraverse` or `precommit`. State links still navigate in place there. A plain `<a href>` to a router URL loads a new document, as it does without `precommit` in any browser. `router.plugin()` returns the plugin it installed, so its `name` tells which one you got. Versions before 1.6 ignore `fallback` and throw; there, choose the plugin with `'navigation' in window`.

## Comparison with Other Location Plugins

| Feature            | Navigation API | pushState | hash      |
| ------------------ | -------------- | --------- | --------- |
| Modern standard    | Yes            | No        | No        |
| Event interception | Yes            | No        | No        |
| Browser support    | Modern engines | Wide      | Universal |
| SEO friendly       | Yes            | Yes       | No        |
| Clean URLs         | Yes            | Yes       | No        |

## Links

- [Docs - Navigation API Plugin](https://lit-ui-router.dev/packages/ui-router-navigation-location-plugin)
- [Docs - Location Plugins guide](https://lit-ui-router.dev/guides/location-plugins)
- [MDN - Navigation API](https://developer.mozilla.org/en-US/docs/Web/API/Navigation_API)
- [Chrome for Developers - Modern client-side routing: the Navigation API](https://developer.chrome.com/docs/web-platform/navigation-api)
- [@uirouter/core - LocationPlugin](https://ui-router.github.io/core/docs/latest/interfaces/_vanilla_interface_.locationplugin.html)
- [@uirouter/core - LocationServices](https://ui-router.github.io/core/docs/latest/interfaces/_common_coreservices_.locationservices.html)
- [Can I Use - Navigation API](https://caniuse.com/mdn-api_navigation)
