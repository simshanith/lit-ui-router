---
title: ui-router-runtime
description: A modular UI-Router runtime with @uirouter/core's object model and no dependencies, where location and url rules are plugins
type: package
---

# ui-router-runtime

<p class="badges">
<a href="https://npmx.dev/package/ui-router-runtime" target="_blank" class="badge"><img alt="NPM Version" src="https://img.shields.io/npm/v/ui-router-runtime" /></a>
<a href="https://lit-ui-router.dev/gh/releases/ui-router-runtime/latest" target="_blank" class="badge"><img alt="GitHub Release" src="https://img.shields.io/github/v/release/simshanith/lit-ui-router?filter=ui-router-runtime@*&color=blue" /></a>
</p>

[`ui-router-runtime`](https://npmx.dev/package/ui-router-runtime) is a modular [UI-Router](https://ui-router.github.io) runtime with `@uirouter/core`'s object model and no dependencies. The headless router holds the state tree, the transition pipeline, and `StateService`; location, url compilation, url rules, views, resolves, and lazy loading arrive through plugins on their own entries, so a bundle holds only what it imports.

`memoryLocationPlugin` and the browser location plugins (hash, push-state, navigation, hash-history, and hash-navigation) install only their location and the lightweight `UrlService` location facade (`url()`, `path()`, `search()`, `hash()`, `parts()`, and location config). Without `urlRulesPlugin`, `router.urlMatcherFactory` is `undefined`, state urls are not compiled (`state.url` and `$current.url` stay `null`, `stateService.href()` returns `null`, and `urlService.config` matcher settings throw), and `params` resolves only the headless types (`any`, `hash`, `json`) plus inline `ParamType` objects; naming url built-in types (`int`, `bool`, `date`, `string`, `path`, `query`), or declaring an array param (`array: true`, or a name ending in `[]`), requires installing `urlRulesPlugin` first.

`urlRulesPlugin` installs `UrlMatcherFactory`, compiles states already registered as well as future ones (url parse errors for earlier-registered states surface when `urlRulesPlugin` installs), wires `href()` and transition url updates, and registers url rules in either plugin install order. Installed after the router's first transition, it adds the params declared in state urls to the active path, and the url follows on the next transition. Installing it again returns the installed plugin until that one is disposed. `viewsPlugin` installs `router.viewService`, `stateRegistry.decorator()`, and the view transition hooks; `resolvesPlugin` installs core's resolves; and `lazyLoadPlugin` installs future states and `lazyLoad`.

It's a 0.x package, so a minor release can break. A differential suite checks each module against `@uirouter/core`, and [issue 2636](https://github.com/simshanith/lit-ui-router/issues/2636) tracks the remaining work. Without [compat](#core-members-on-compat), function param defaults and `replace` param configs throw when a state registers. An injected type definition throws everywhere: pass the finished definition as the second argument of `urlService.config.type()` or `urlMatcherFactory.type()` instead. The standalone matcher in `ui-router-runtime/url-matcher` rejects array params as well, as `ui-router-server/url-matcher` does. Without `resolvesPlugin`, a state that declares `resolve` throws when it registers; so does a future state (`name.**`), or one that declares `lazyLoad`, without `lazyLoadPlugin`.

## Installation

```bash
npm install ui-router-runtime
```

It has no dependencies and no peers.

## Entries

| Entry                                             | Exports                                                                                                                                                                                                                                                                                          |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `ui-router-runtime`                               | `UIRouter`, the classes core names the same (`StateService`, `Transition`, and others), and the types their methods take and return, such as `HrefOptions` and `TransitionPromise`                                                                                                               |
| `ui-router-runtime/location/hash`                 | `hashLocationPlugin`, `HashLocationService`, and `BrowserLocationConfig`                                                                                                                                                                                                                         |
| `ui-router-runtime/location/hash-history`         | `hashHistoryLocationPlugin`, `HashHistoryLocationService`, and `BrowserLocationConfig`                                                                                                                                                                                                           |
| `ui-router-runtime/location/hash-navigation`      | `hashNavigationLocationPlugin` and `BrowserLocationConfig`                                                                                                                                                                                                                                       |
| `ui-router-runtime/location/memory`               | `memoryLocationPlugin`                                                                                                                                                                                                                                                                           |
| `ui-router-runtime/location/memory-history`       | Experimental: `memoryHistoryLocationPlugin`, a memory location with a history, and the type of its service                                                                                                                                                                                       |
| `ui-router-runtime/location/navigation`           | `navigationLocationPlugin`, `NavigationLocationService`, `isUIRouterNavigateEvent`, and `BrowserLocationConfig`                                                                                                                                                                                  |
| `ui-router-runtime/location/navigation-precommit` | `navigationPrecommit`                                                                                                                                                                                                                                                                            |
| `ui-router-runtime/location/push-state`           | `pushStateLocationPlugin`, `PushStateLocationService`, and `BrowserLocationConfig`                                                                                                                                                                                                               |
| `ui-router-runtime/url-rules`                     | `urlRulesPlugin`                                                                                                                                                                                                                                                                                 |
| `ui-router-runtime/custom-url-matchers`           | `customUrlMatchersPlugin`, which lets a state's url be a matcher that is not the runtime's `UrlMatcher`                                                                                                                                                                                          |
| `ui-router-runtime/on-invalid`                    | `onInvalidPlugin`, which installs `stateService.onInvalid()`                                                                                                                                                                                                                                     |
| `ui-router-runtime/go-after-abort`                | `goAfterAbortPlugin`, which lets a navigation start while an aborted one to the same target is still running a hook                                                                                                                                                                              |
| `ui-router-runtime/installed`                     | `RouterWith`, `withPlugins`, `requireUrlService`, and `requireUrlRules`: types and helpers for a router whose plugins are known                                                                                                                                                                  |
| `ui-router-runtime/lazy-load`                     | `lazyLoadPlugin`, which installs future states (`name.**`), states' `lazyLoad`, and `stateService.lazyLoad()`                                                                                                                                                                                    |
| `ui-router-runtime/resolves`                      | `resolvesPlugin`, `Resolvable`, `ResolveContext`, `services`, and the resolve policy types                                                                                                                                                                                                       |
| `ui-router-runtime/trace`                         | `tracePlugin`, `Trace`, and `Category`: core's trace, as console lines for transitions, resolves, and views                                                                                                                                                                                      |
| `ui-router-runtime/transition-status`             | `trackTransitionStatus`, which reports the newest transition as pending, settled, or failed                                                                                                                                                                                                      |
| `ui-router-runtime/url-matcher`                   | the public subset of the standalone url matcher [`ui-router-server/url-matcher`](/packages/ui-router-server) exports                                                                                                                                                                             |
| `ui-router-runtime/views`                         | `viewsPlugin`, `ViewService`, and core-neutral view types (`ActiveUIView`, `ViewConfig`, `ViewContext`, …)                                                                                                                                                                                       |
| `ui-router-runtime/compat` (experimental)         | the root, memory, hash, push-state, and navigation location, url rules, on-invalid, lazy load, resolves, views, and trace entries under core's names, with `onInvalid()` on every router, and url rules, custom url matchers, lazy load, and core's `trace` singleton installed by each location |

## Usage

```ts check
import { UIRouter } from 'ui-router-runtime';
import { memoryLocationPlugin } from 'ui-router-runtime/location/memory';
import { urlRulesPlugin } from 'ui-router-runtime/url-rules';

const router = new UIRouter();
router.plugin(memoryLocationPlugin);
router.plugin(urlRulesPlugin);

router.stateRegistry.register({ name: 'home', url: '/home' });
await router.stateService.go('home');
```

Install `urlRulesPlugin` with a location, in either order, whenever state urls matter. A location plugin alone holds a url without compiling state urls, so a transition leaves the url unchanged and `urlService.config` matcher settings throw `No url rules plugin is installed`. Params declared only in a state's url pattern, such as `id` and `q` in `/user/:id?q`, aren't state params then: `go()` drops their values and `is()` ignores them. The compat entry's location plugins install `urlRulesPlugin` too.

`memoryLocationPlugin` keeps the url in memory, for a headless router, a test, or a server render. It takes `html5Mode`, for path hrefs (`/home`) in place of core's fragments (`#/home`), and `baseHref`, the prefix the app is mounted under: with `{ html5Mode: true, baseHref: '/docs/' }`, `href('home')` is `/docs/home`. A fragment href carries the base only when it's absolute, as in core. The location's own url stays relative to the base, so set and read it as `/home`.

`router.plugin()` checks options against the plugin's own options type. It can't read that type from a plugin passed straight from `.bind()` or a generic helper, so valid options fail there, with an error such as `Type 'true' is not assignable to type 'never'` ([issue 3096](https://github.com/simshanith/lit-ui-router/issues/3096)). Assign the plugin to a `const` first:

```ts check
import { UIRouter } from 'ui-router-runtime';
import { memoryLocationPlugin } from 'ui-router-runtime/location/memory';

const router = new UIRouter();
const locationPlugin = memoryLocationPlugin.bind(null);

router.plugin(locationPlugin, { html5Mode: true });
```

## Installed services

`router.urlService`, `urlService.rules`, and `router.viewService` are optional types, because a headless router has none of them. Core's `urlService` is always there. With `?.`, a forgotten plugin does nothing at all, so `ui-router-runtime/installed` and the plugin instances say what is installed instead.

A plugin's instance carries the service it installed, under the router's name for it: `urlService` for `urlRulesPlugin`, with the rules on it, `urlService` for a location, and `viewService` for `viewsPlugin`. A location's instance keeps core's names for its other two, `service` and `configuration`:

```ts check
import { UIRouter } from 'ui-router-runtime';
import { memoryLocationPlugin } from 'ui-router-runtime/location/memory';
import { urlRulesPlugin } from 'ui-router-runtime/url-rules';

const router = new UIRouter();
router.plugin(memoryLocationPlugin);
const { urlService } = router.plugin(urlRulesPlugin);

urlService.rules.otherwise('/home');
urlService.listen();
```

`withPlugins(router, ...plugins)` installs the plugins in order and returns the same router, typed with what they installed. Pass a plugin alone, or as `[plugin, options]`. It takes up to ten; for more, call it again on what it returns. It's a function rather than a router method, so a bundle that doesn't import it pays nothing, and `router.plugin()` keeps core's shape.

`RouterWith` names that router's type for a field, a context value, or a parameter far from the setup. It covers `locationService`, `locationConfig`, and `urlMatcherFactory` too. A union of plugins means every one of them is installed, and a router subclass goes in the second argument: `RouterWith<typeof urlRulesPlugin, UIRouterLit>`. `withPlugins` rejects a value that may be one of several plugins, such as `flag ? memoryLocationPlugin : urlRulesPlugin`, as only one of them would be installed; call it in each branch instead.

```ts check
import { UIRouter } from 'ui-router-runtime';
import { withPlugins, type RouterWith } from 'ui-router-runtime/installed';
import {
  memoryLocationPlugin,
  type MemoryLocationOptions,
} from 'ui-router-runtime/location/memory';
import { urlRulesPlugin } from 'ui-router-runtime/url-rules';

const addRules = (router: RouterWith<typeof urlRulesPlugin>) =>
  router.urlService.rules.otherwise('/home');

const router = withPlugins(
  new UIRouter(),
  [memoryLocationPlugin, { html5Mode: true } satisfies MemoryLocationOptions],
  urlRulesPlugin,
);

addRules(router);
router.urlService.listen();
```

`requireUrlService(router)` and `requireUrlRules(router)` are for code that is handed a plain router, such as a hook or a `redirectTo` function, where `transition.router` has the plain type whatever the app installed. Each returns the service, or throws an error that says no url service or url rules plugin is installed.

```ts check
import type { UIRouter } from 'ui-router-runtime';
import { requireUrlRules } from 'ui-router-runtime/installed';

export const addFallback = (router: UIRouter) =>
  requireUrlRules(router).otherwise('/home');
```

In a hook and a `redirectTo`:

```ts check
import type { StateDeclaration, UIRouter } from 'ui-router-runtime';
import { requireUrlService } from 'ui-router-runtime/installed';

export const logUrls = (router: UIRouter) =>
  router.transitionService.onSuccess({}, (transition) => {
    console.log(requireUrlService(transition.router).url());
  });

export const home: StateDeclaration = {
  name: 'home',
  redirectTo: (transition) =>
    requireUrlService(transition.router).search().tour ? 'tour' : undefined,
};
```

A plugin of your own joins in the same way: declare its member as optional on `UIRouter`, and carry a member of that name and type on the instance. `RouterWith` and `withPlugins` read it from there.

## Browser locations

`pushStateLocationPlugin` is core's HTML5 History location. Like `memoryLocationPlugin`, it installs only the location; install `urlRulesPlugin` with it. It takes `baseHref`, `window`, and `document` overrides, and `service`: a service class it builds with the router and window, such as a subclass of `PushStateLocationService`, or a service you built yourself.

`hashLocationPlugin` is core's hash location: the url lives in the fragment (`#/path`), so an app runs on any static host without server rewrites. Like the other locations, it installs only the location; install `urlRulesPlugin` with it. It takes the push-state plugin's options, with `service` a subclass of `HashLocationService` or a service you built yourself, and its `window` needs a writable `location.hash`, `location.href`, `location.replace()`, and `hashchange` in place of `history` and `popstate`. As in core, a url write notifies no listener itself; the browser's `hashchange` does. As in core, `urlService.config.hashPrefix('!')` gives `#!/path` hrefs.

A location service can roll back a rejected url itself through the optional `LocationServices.rollback(url, transition)` hook, in place of core's replace. The browser location plugins and the [memory-history one](#memory-location-with-a-history) install the call, and it reaches instances of their location classes and subclasses, however they are installed; any other service, even one handed to a plugin, keeps core's replace. `urlRulesPlugin` makes the call where it would replace, so without url rules a rejected transition leaves the url as it is, as with any location. It is asked even when the url already equals the last good one, as a rollback in flight may still be about to change it. The hash service rolls back as core's does, by setting `location.hash`, so a rejected Back keeps history `[A, B]`, with a new entry for `B` in place of the old one, and swallows the `hashchange` that causes. The push-state service implements none, so a rejected Back still turns history `[A, B]` into `[B, B]`, as core's push-state location does.

`navigationLocationPlugin` is the runtime's counterpart to `ui-router-navigation-location-plugin` (the Navigation API location plugin for `@uirouter/core` 6). Like the other locations, it installs only the location; install `urlRulesPlugin` with it. It takes the push-state plugin's options, plus `navigation`, `intercept`, and `interceptTraverse`, and its service rolls back: when a guard aborts a transition the url started, it traverses back to the entry of the last successful transition, so history stays `[A, B]`. An ignored transition keeps core's replace. If a newer navigation overtakes that traversal and the browser lands it anyway, as Chromium does, the service traverses back to where the user went. If the router writes the rejected url itself before the traversal lands, such as a `go()` to that url's state, the entry stays and a landing traverses back to it. When the browser refuses a rollback traversal for any other reason, the error goes to `router.stateService.defaultErrorHandler()` and core's replace puts the last good url back, without syncing, so a URL-less state opened meanwhile stays. A rejected move between two entries with the same url, such as from a URL-less child state or after a `location: false` transition, isn't rolled back: the router state and url stay right, and only the history position stays on the new entry.

Firefox never lands or settles a rollback traversal overtaken by a push before its `navigate` event fires ([#2741](https://github.com/simshanith/lit-ui-router/issues/2741)). In every engine, half a second after such an overtake, the service treats the traversal as dropped: if no newer navigation took over, core's replace puts the last good url back, and rollbacks to that entry use core's replace until a history traversal lands there. Chromium and WebKit fire the traversal's own `navigate` event before that timer, even across a long main-thread stall. Firefox hands the dropped traversal's `info` to the next traversal to that entry, so in Firefox a Back or Forward there within that half second is taken for the late landing and bounced to the entry the newer navigation left you on.

Pass `precommit: navigationPrecommit`, from `ui-router-runtime/location/navigation-precommit`, to run the transition of a push or replace navigation the service didn't start, such as a link click or `navigation.navigate()`, before the browser commits its url. It's `ui-router-navigation-location-plugin`'s `precommit: true`, as a function on its own entry, so a bundle holds its code only with that import; `ui-router-runtime/compat`'s `navigationLocationPlugin` takes the same function. The service intercepts each such navigation to a url below the base href that a url rule other than `otherwise` matches, with a `precommitHandler` that runs the transition, including its redirects. A rejected or ignored transition cancels the navigation, so the url and history never change and there's nothing to roll back. A redirect, or a string url rule, commits its target's url as the navigation's single entry, through `NavigationPrecommitController.redirect()`; a `state` passed to `url()` during that transition isn't written. The navigation commits same-document, with `focusReset: 'manual'`. Navigations the browser won't let the service cancel or intercept, form submissions, downloads, traversals, and reloads keep the commit-first behaviour and the rollback, as does every navigation in a browser without `NavigationPrecommitController`, and every navigation while the router isn't listening to the url. `NavigationPrecommitController` is looked up on the `window` option when you pass one, and on `globalThis` otherwise, also when you pass only `navigation`; a `window` without it turns the option off, and the development build warns when `globalThis` has one. `hashNavigationLocationPlugin` takes the option too: there the navigation is one to a fragment of the page's own path and query, such as a `#/path` link.

`history.pushState()` and `history.replaceState()` calls keep the commit-first behaviour too: they apply at once, as their callers expect, and a rejected one is rolled back. So does a navigation to the fragment the page is already on, such as a click on `#x` while at `#x`, which changes no url. A fragment navigation the service takes no longer fires `hashchange`. The router you pass must have core's `globals.lastStartedTransitionId` and `urlService.match()`, and its transitions core's `$id` and `success`, as the runtime's and core 6's do.

Where the Navigation API is missing the plugin throws, unless you pass `fallback`: a location plugin it installs in its place with `baseHref` and `document`, such as `pushStateLocationPlugin`. The fallback has none of `intercept`, `interceptTraverse`, `precommit`, or the traversal rollback.

```ts check
import { UIRouter } from 'ui-router-runtime';
import {
  navigationLocationPlugin,
  type NavigationLocationPluginOptions,
} from 'ui-router-runtime/location/navigation';
import { pushStateLocationPlugin } from 'ui-router-runtime/location/push-state';
import { urlRulesPlugin } from 'ui-router-runtime/url-rules';

const router = new UIRouter();
router.plugin(navigationLocationPlugin, {
  interceptTraverse: true,
  fallback: pushStateLocationPlugin,
} satisfies NavigationLocationPluginOptions);
const { urlService } = router.plugin(urlRulesPlugin);

urlService.listen();
urlService.sync();
```

`hashHistoryLocationPlugin`, from `ui-router-runtime/location/hash-history`, keeps the hash location's `#/path` urls but writes them with `history.pushState` and `replaceState` on the page's own path, and listens to `popstate`, as the push-state location does. Its writes carry `state`, a `<base href>` that differs from the page path can't turn one into a page load, and its rollback is a `pushState` that fires no event, so a rejected Back keeps history `[A, B]`, with a new entry for `B` in place of the old one, and there's nothing to swallow. It takes the hash plugin's `baseHref`, `window`, `document`, and `service` options, with `window` the push-state plugin's and `service` a subclass of `HashHistoryLocationService` or a service you built yourself. `urlService.config.hashPrefix('!')` gives `#!/path` urls, read and written.

`hashNavigationLocationPlugin`, from `ui-router-runtime/location/hash-navigation`, is `navigationLocationPlugin` with hash urls: it navigates to `#/path` on the page's own path, with `state`, and rolls back by traversing history. It takes the navigation plugin's options; pass `hashHistoryLocationPlugin` as its `fallback` where the Navigation API is missing.

```ts check
import { UIRouter } from 'ui-router-runtime';
import { hashHistoryLocationPlugin } from 'ui-router-runtime/location/hash-history';
import {
  hashNavigationLocationPlugin,
  type HashNavigationLocationOptions,
} from 'ui-router-runtime/location/hash-navigation';
import { urlRulesPlugin } from 'ui-router-runtime/url-rules';

const router = new UIRouter();
router.plugin(hashNavigationLocationPlugin, {
  fallback: hashHistoryLocationPlugin,
} satisfies HashNavigationLocationOptions);
router.plugin(urlRulesPlugin);
```

Core has neither location, so `hashLocationPlugin` stays the core-compatible choice for an app moving off core.

The hash location reports each hash change (`hashchange`) to its `onChange` listeners; the push-state and hash-history locations report Back, Forward, and in-page `#` links (`popstate`); the navigation location reports link navigations only with `intercept`; and the hash-navigation location reports `#` links too, as they stay in the page. `urlService.listen()` registers the one that syncs each change, as core's does, and returns its stop function; `listen(false)` stops it, and `dispose()` does too. `urlService.sync()` applies the url the page loaded with. `lit-ui-router/runtime`'s `UIRouterLit.start()` calls both.

`NavigationLocationService` keeps its state private, and types the router, transition, and navigate `info` it reads structurally, so an adapter for `@uirouter/core` 6 wraps it with core's router without a cast.

## Memory location with a history

**Experimental:** a minor release can change this entry, and its release note names it.

`memoryHistoryLocationPlugin`, from `ui-router-runtime/location/memory-history`, is a memory location that keeps its history: a list of entries and the index of the current one. It's for an app whose host has no session history, such as a native one. Install `urlRulesPlugin` with it, and connect the host's Back to `service.back()`. It takes `memoryLocationPlugin`'s `html5Mode` and `baseHref`, plus `history`.

```ts check
import { UIRouter } from 'ui-router-runtime';
import {
  memoryHistoryLocationPlugin,
  type MemoryHistory,
} from 'ui-router-runtime/location/memory-history';
import { urlRulesPlugin } from 'ui-router-runtime/url-rules';

export function createRouter(history?: MemoryHistory) {
  const router = new UIRouter();
  const { service } = router.plugin(memoryHistoryLocationPlugin, { history });
  const { urlService } = router.plugin(urlRulesPlugin);

  // Register states here, before the first sync.
  urlService.listen();
  urlService.sync();

  return {
    router,
    // false: nothing to go back to, so the host closes the app.
    onBack: () => service.back(),
    onLink: (url: string) => urlService.url(url, false),
    save: () => JSON.stringify(service.history),
  };
}
```

- **Writes.** `go()` pushes an entry, and `location: 'replace'` replaces the current one. A push drops the entries after it. `urlService.url(url)` replaces, as it does on the browser locations; pass `false` to push, as for a link that arrives while the app runs. Pushing the current url adds no entry; pushing one that redirects to the current state adds one, as on the push-state location. So does a url whose `when()` or `otherwise()` rule returns a state: with such a rule for `/old`, Back from `/old [/b]` gives `/old [/a]`, the next one `[/a] /a` on the same screen, and the one after returns `false`. A rule that returns a url replaces the entry instead. The `state` argument isn't kept.
- **Back.** `back()` goes to the previous entry, never to the parent state. It returns `false` when there is none, which leaves the press to the host. `canGoBack` says the same ahead of a press. While a guard on a Back to the first entry is still deciding, both stay `true`, so a double press doesn't close the app. At the first entry it cancels nothing, so a loading navigation still opens. A Back that moves wins over every other navigation in flight, where `go()` to the current state cancels only the started one. One that Back cancels rejects as aborted, and its `onError` hooks and the default error handler don't run; one already started when Back goes to another state rejects as superseded, and they do, if Back's navigation starts straight away, and as aborted if an async `onBefore` hook holds it. Until the hook a cancelled navigation was running settles, opening the same link again is ignored, and so is a Back that returns to that navigation's state: the press can be lost, leaving the app on its screen, or can use up the entries before it, so that the next Back closes the app. `goAfterAbortPlugin` prevents both. `forward()` goes the other way.
- **Refused navigation.** When a guard aborts a transition, the whole history goes back to what it was, so a refused Back leaves `[A, B]` at `B`, and a refused push leaves the entries it would have dropped. Listeners aren't called. Before any navigation has succeeded there is no state to go back to, so a refused url stays in the history, as on the push-state location. To refuse, return `false`: a Back that redirects to the current state counts as completed, whether a parent's `redirectTo` or a guard does it. The index stays on the entry Back landed on, and that entry takes the current url, so a guard on `b` that returns `target('b')` turns `/a [/b]` into `[/b] /b`, and the next Back returns `false`.
- **Failed navigation.** When a Back's transition fails with an error, such as a resolve that can't load, the history stays on the target entry, as core leaves the url, while the router stays on the old state. So after a failed Back to the first entry, the next Back returns `false` and the host closes the app, except while another navigation is loading: then `canGoBack` is `true`, and `back()` returns `true` without moving. If a navigation is refused after a failed Back, the last successful history comes back, which matches the screen: `[/a] /b` turns into `/a [/b]`, where the push-state location ends at `[/b] /b`. If another navigation fails while an async `onBefore` hook holds a Back, the history stays on Back's target too, even if the hook then refuses it.
- **Save and restore.** `service.history` is plain data, `{ entries: [{ url }], index }`. Pass it back as `history`, then `urlService.sync()` enters the current entry. Save after a navigation succeeds (`onSuccess`): while a guard is deciding, `history` holds the position it may still refuse. A value that isn't a valid history, such as a damaged save, starts an empty one. The list has no maximum length.
- **Deep links.** An app opened on a nested state has no previous entry, so list the ones Back should go through: `{ entries: [{ url: '/stars' }, { url: '/stars/sol' }], index: 1 }`. Leave out a parent that redirects to the state you open: Back onto it lands on the same screen.

## Location services and core

- **`dispose()` drops the url change listeners without calling them.** Core's location services call each listener once, with no event, because they dispose through core's `deregAll`. The `./compat` entry's location plugins restore core's behaviour.
- **The push-state, navigation, hash-history, and hash-navigation locations write `state` to the history entry.** Core's `UrlService.url(url, replace, state)` documents `state` for locations that support it, but core's `BaseLocationServices.url(url, replace)` drops it, so none of core's locations write it.
- **The hash location's replace writes replace the history entry.** Core's `HashLocationService` sets `location.hash` on every write, so a url redirect, which writes with `location: 'replace'`, adds an entry, and Back lands on the url that redirects again. The runtime's calls `location.replace()` with the page's own url for a replace write; a rejected url still goes back with a `location.hash` write, as in core.
- **The hash location reads and writes the hash prefix.** Core's hrefs put `hashPrefix()` after the `#`, but core's `HashLocationService` neither strips it on read nor adds it on write, so a `#!/path` link matches no state. The runtime's strips the prefix from a hash that starts with it and adds it on each write.
- **The navigation service's `onChange` returns a function that returns nothing.** `ui-router-navigation-location-plugin`'s returns the remaining listener list, which would hand out the service's private state.

## Types and core

These values are `any` in core and `unknown` here, on the root entry and on `ui-router-runtime/compat`:

- `data`, on a state's declaration and on its `StateObject`, until the app [declares its type](#declare-the-type-of-data)
- `Rejection#detail`
- `TransitionOptions#custom`, which hooks read from `transition.options()`
- the result of `Param#value()`

This is by design. The router can't know what an app stores in these values, and `any` switches off type checking for everything read from them. `unknown` makes the app say what it expects: type safety is worth more here than convenience.

### Declare the type of `data`

An app can say once what its states' `data` holds, in any file its `tsconfig.json` includes, such as `src/app-types.d.ts`:

```ts
interface UIRouterAppTypes {
  data: { title?: string; requiresAuth?: boolean };
}
```

`transition.to().data?.title` then compiles without a cast, as does `current.data` through `ui-router-signals`, `ui-router-mobx` and `ui-router-effect`. The `data` of each state you register is checked against the type too. To turn checking off instead, as in core, declare `data: any`.

- **Where it goes:** in a file with an `import` or `export`, wrap the interface in `declare global { }` and export the type it names, or declaration emit may fail with TS4023.
- **One type covers every state,** so make its fields optional: a child state would have to repeat a required one. `data:` and `data?:` mean the same.
- **Only an app declares it, never a library.** If a library declares it too, the two collide. TypeScript may report TS2717, or say nothing under `skipLibCheck`, and the app may get the library's type. A library exports its type for the app to use.
- **Nothing checks the type at run time.** For that, [check the value](#check-or-cast-a-value).
- **Upgrade together.** An app that declares a type needs `ui-router-runtime` 0.10 or later and, for each companion package it uses, the release that came out with 0.10 or a later one. With an older one, TypeScript may reject the router or leave `data` as `unknown`.
- **On `@uirouter/core`,** direct reads stay `any`, because core fixes the type. `current.data` through the three packages above takes the declared type.

The other values stay `unknown`. What `Rejection#detail` holds depends on the rejection, so one type for the app would usually be wrong.

### Check or cast a value

Setting these values needs no change. Code moved from core stops compiling where it reads a property from one, as in `transition.to().data?.title` and `rejection.detail.message`, or passes one on as another type, as in `const id: string = param.value(raw)`. Check the value first, with a schema library such as [valibot](https://valibot.dev/) or with `instanceof`:

```ts check
import { UIRouter } from 'ui-router-runtime';
import * as v from 'valibot';

const PageData = v.object({ title: v.optional(v.string(), 'My app') });

const router = new UIRouter();

router.transitionService.onSuccess({}, (transition) => {
  const { title } = v.parse(PageData, transition.to().data ?? {});
  console.log(title);
});

router.transitionService.onError({}, (transition) => {
  const detail = transition.error()?.detail;
  console.error(detail instanceof Error ? detail.message : detail);
});
```

A cast is the short form. It compiles, but nothing checks the value at run time:

```ts
const { title } = (transition.to().data ?? {}) as { title?: string };
```

## Hook criteria and core

Pass a string, a glob, an array of them, a function or `true` as a hook's criterion, and it matches as on core. A value of another type is read as on core too: by its `length`, as a list of globs, so one without a `length`, such as `{ to: 0 }`, matches nothing. Leave a key out instead of setting it to `undefined`. These differ:

| Criteria                                                                          | Core                                                                              | Runtime                                          |
| --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------ |
| A key set to `undefined`, such as `{ to: undefined }` or `{ exiting: undefined }` | throws a `TypeError` when a transition with a state on that path reaches the hook | doesn't throw, and the hook doesn't run          |
| A non-enumerable `to` of the criteria object's own                                | ignores it, so the hook runs for every target                                     | reads it, so the hook runs only where it matches |

Core also reads a matching hook's criteria twice per event, where the runtime reads them once, so a criterion that changes between reads can throw or stop matching on core where the hook runs here.

The first row matters most on a server. With an `onBefore` or `onStart` guard registered for `{ to: undefined }`, `settle(router, url)` from `ui-router-server/ssr` rejects on core and lands on the page on the runtime; the guard runs on neither.

`null` or `undefined` in place of the whole criteria object matches every transition, as on core. The registered hook's `matchCriteria`, which `transitionService.getHooks()` returns, then reads `{}`, where core keeps the `null` or `undefined`.

## Objects shared between routers

The runtime makes some of its built-in objects once, and every router in the process shares them. A change made through one router is visible to every router, which matters most on a server, where one process builds many. Treat these objects as read-only:

- **The hook event types and tree-change paths,** which `transitionService._pluginapi` returns and a registered hook's `eventType` holds. Core makes its own for each router. To change what a transition does, register a hook with `transitionService.onBefore()` or another of the hook methods.
- **The built-in param types `any`, `json` and `hash`,** which `urlService.config.type(name)` and `urlMatcherFactory.type(name)` return and a param's `type` holds. Core makes these for each router too. For other behaviour, register a type under a name of your own with `urlService.config.type(name, definition)`, which adds it to that router alone.
- **The default `custom` object,** which a transition's `options()` holds when the navigation passed none. Core shares its default the same way. Pass an object of your own instead, as in `go('home', {}, { custom: { source: 'menu' } })`.
- **The default injector, `services.$injector`,** which resolves fall back to for a token no state provides, and which `transition.injector()` holds as `native`. Core shares its default the same way. To provide a value, declare it in a state's `resolve`. Its `strictDi` setting is the exception: you can [set it](#resolves), and it applies to every router.

## Unknown targets

A target that names no registered state rejects INVALID straight away. Core first runs the `stateService.onInvalid()` callbacks, which may redirect it; install `onInvalidPlugin` to get them:

```ts check
import { UIRouter } from 'ui-router-runtime';
import { onInvalidPlugin } from 'ui-router-runtime/on-invalid';

const router = new UIRouter();
router.plugin(onInvalidPlugin);
router.stateRegistry.register({ name: 'home' });
router.stateService.onInvalid(() => router.stateService.target('home'));
```

`ui-router-runtime/compat` installs it on every router.

## Going again after an abort

`transition.abort()` takes effect at the next hook boundary, so an aborted transition stays in flight while the hook it is running settles. Until then a `go()` to the same state and params is ignored, as on core: it resolves with the current state, and its own transition rejects IGNORED. `goAfterAbortPlugin` lets it start a new transition at once instead:

```ts check
import { UIRouter } from 'ui-router-runtime';
import { goAfterAbortPlugin } from 'ui-router-runtime/go-after-abort';

const router = new UIRouter();
router.plugin(goAfterAbortPlugin);
router.stateRegistry.register({ name: 'report' });

router.stateService.go('report').transition?.abort();
await router.stateService.go('report');
```

Without the plugin, `go('report', {}, { reload: true })` starts at once too, but it exits and enters every state again, not only those the navigation changes. The plugin differs from core in that one check, and no entry installs it for you, `ui-router-runtime/compat` included. Either way the new transition's hooks overlap the aborted one's:

- `onExit` hooks the aborted transition already ran run again, so they can run twice for one state, and so can `onRetain` hooks. Resolves are fetched again.
- What an abandoned `onEnter` did stays done, and no `onExit` runs for it.
- The aborted transition rejects ABORTED once its hook settles, whatever the hook returns. If the hook throws, the transition rejects with that error, which `defaultErrorHandler()` gets as usual.
- If the new transition is still in an async `onBefore` when a navigation the url started settles ABORTED, the url goes back first and is written again when the new transition succeeds.

A `go()` with `supercede: false` is still ignored while the aborted transition is in flight.

## Lazy loading

`lazyLoadPlugin` installs core's future states and `lazyLoad`. A state named `name.**` stands in for `name` and every state under it, and its `url` matches every url it prefixes. A transition to one waits for its `lazyLoad`, registers the `states` it promises, which replace the placeholder, and then goes to its target again, or, after a url sync, to the state the url matches by now:

```ts check
import { UIRouter } from 'ui-router-runtime';
import { lazyLoadPlugin } from 'ui-router-runtime/lazy-load';

const router = new UIRouter();
router.plugin(lazyLoadPlugin);

router.stateRegistry.register({
  name: 'contacts.**',
  url: '/contacts',
  lazyLoad: () =>
    Promise.resolve({
      states: [
        { name: 'contacts', url: '/contacts' },
        { name: 'contacts.detail', url: '/:id' },
      ],
    }),
});

await router.stateService.go('contacts.detail', { id: '1' });
```

A real `lazyLoad` returns a dynamic `import()` of a module that exports `states`. A plain state can declare `lazyLoad` too, for code it needs before it is entered. The function runs until it succeeds once: transitions that need it while it loads share the one load, and a failed load fails their transitions and runs again for the next. `stateService.lazyLoad('contacts')` loads ahead of a transition. Install the plugin before you register these states: without it, they throw. When two placeholders match one name the first registered wins, as in core, but only the development build logs it.

The location plugins on `ui-router-runtime/compat` install it for you. A compat router without a location installs it as above.

## Views

`viewsPlugin` installs `router.viewService`, `stateRegistry.decorator()` and `Transition#views()`, and the hooks that create, load and activate views. A headless router has none of them, so its bundle holds no view code:

```ts check
import { UIRouter } from 'ui-router-runtime';
import { viewsPlugin } from 'ui-router-runtime/views';

const router = new UIRouter();
const { viewService } = router.plugin(viewsPlugin);

router.stateRegistry.decorator('views', (state) => state.views);
viewService._pluginapi._onSync((tuples) => console.log(tuples.length));
```

Views activate before any `onSuccess` hook of the same priority, as core's built-in hook does, even one the app registered before installing the plugin. Where the plugin differs from core:

- A builder reads the declaration's properties off the state, as core's state inherits its declaration, but the runtime copies them when the state registers, so a later change to the declaration doesn't reach the state. A router with one of compat's location plugins reads the declaration itself, [as core's does](#core-members-on-compat).
- The function `decorator()` returns removes the builder it registered. Core's removes the last one registered when it is called for the first.
- `ViewService#active()` returns the `fqn` of each `ui-view` holding a `config`, as `available()` returns `fqn`s. Core's checks the legacy `$config` property and returns each view's `name`.

On a router with `urlRulesPlugin`, a `'url'` builder returns the state's url, as on core. The builders run in place of url compilation's own builder, which the last of them reaches through `parent(state)`, and the state's url params are the ones the returned matcher holds. A builder that returns nothing leaves the state without a url. A state's `url` can also be a matcher itself, such as one `urlMatcherFactory.compile()` returned: it appends to the parent state's url, as a string url without `^` does.

```ts check
import { UIRouter } from 'ui-router-runtime';
import { withPlugins } from 'ui-router-runtime/installed';
import { urlRulesPlugin } from 'ui-router-runtime/url-rules';
import { viewsPlugin } from 'ui-router-runtime/views';

const router = withPlugins(new UIRouter(), urlRulesPlugin, viewsPlugin);
const { urlMatcherFactory } = router;

router.stateRegistry.decorator('url', (state, parent) =>
  state.name === 'report'
    ? urlMatcherFactory.compile('/reports/{id:int}')
    : parent(state),
);
```

A router without `urlRulesPlugin` compiles no url, so there a `'url'` builder's result is only set on the state.

## Custom url matchers

`customUrlMatchersPlugin` lets a state's url be a matcher of another kind: an object that is no `UrlMatcher` but has the functions the runtime calls on one, `exec()`, `format()`, `validates()`, `parameters()` and `append()`, such as a matcher built on `URLPattern`. The state declares it as its `url`, or a `'url'` [builder](#views) returns it. The plugin installs `urlRulesPlugin` when the router has none, and adds what core gives such a matcher:

- `urlMatcherFactory.paramFactory.fromPath()` and `fromSearch()` build the `Param`s its `parameters()` returns, from the state's `params` declaration. Each carries core's `array`, `raw` and `replace`.
- `urlMatcherFactory.isMatcher()` says whether a value has those five functions.
- Its url rule sorts among the others by the weights in its `_cache.weights`, as on core: 1 for a `/`, 2 for static text and 3 for a param.
- `urlService.config._decodeParams` is `true`, as a matcher written for core reads it. Setting it to `false` changes only what such a matcher does with it: the runtime's own matcher, a string url's, always decodes a matched path value, so `/a%20b` still gives `a b`. Compat's [location plugins](#core-members-on-compat) apply the flag to string urls too.

```ts check
import { UIRouter } from 'ui-router-runtime';
import { customUrlMatchersPlugin } from 'ui-router-runtime/custom-url-matchers';
import { withPlugins } from 'ui-router-runtime/installed';
import { viewsPlugin } from 'ui-router-runtime/views';

const router = withPlugins(
  new UIRouter(),
  viewsPlugin,
  customUrlMatchersPlugin,
);
const { paramFactory } = router.urlMatcherFactory;
const state = { name: 'user', params: { id: { type: 'int' } } };

// What a matcher of another kind returns from its parameters().
const id = paramFactory.fromPath('id', null, state);

console.log(id.type.name, id.raw); // 'int', false
```

`RouterWith<typeof customUrlMatchersPlugin>` types `urlMatcherFactory` with the two members, and `urlService` with its `rules` and `config._decodeParams`; a router typed without the plugin has neither factory member. A router that never installs it bundles none of it.

Install the plugin before you register states. Without it, a url that is a matcher of another kind throws `UIR5` as the state's url compiles, and the development message names the plugin. A state that declares one while the router has no url rules yet registers with no url, and throws `UIR5` once the url rules install, which is inside this plugin's own install when it is the one that installs them.

### Writing a matcher

`CustomUrlMatcher` is the contract:

- It has the five functions. `exec(path, search, hash)` returns the param values of a url that matches, else null; `format(values)` returns the url, or null when the values don't validate; `validates(values)` says whether they do.
- `toString()` supplies `state.urlPattern` and the url in error messages.
- `parameters()` returns the matcher's `Param`s, its parents' first, each built by `paramFactory`. With `{ inherit: false }` it must return only its own: those become the state's params.
- `append()` receives the runtime's `UrlMatcher` of a child state whose url is a string. What it returns is the child's url, and a throw refuses the child.
- A matcher of another kind under a parent whose url is the runtime's is used as is: `append()` isn't called on the parent, so the matcher carries the parent's part of the url itself.
- `_cache.weights` holds one number per piece of the pattern, in order: 1 for a `/`, 2 for static text and 3 for a param. Its url rule sorts among the others by them, as on core. A matcher without weights sorts as the empty pattern does, ahead of every other url, and any other number is dropped. That includes a fresh `UrlMatcher` from `@uirouter/core`, whose weights core fills in during its own sort. Set the weights before the state registers: the plugin reads them as the state's url compiles, where core reads them at each sort.
- The object must be extensible, not frozen: the plugin keeps the sort's reading of the weights on it, as `_parts`.

## Resolves

`resolvesPlugin` installs core's resolve system: a state's `resolve` and `resolvePolicy`, `Resolvable` and `ResolveContext`, `Transition#injector()`, `getResolveTokens()` and `addResolvable()`, and the hooks that fetch resolvables as a transition starts, as it enters each state and before it finishes. Without it, a state that declares `resolve` throws when it registers.

```ts check
import { UIRouter } from 'ui-router-runtime';
import { resolvesPlugin } from 'ui-router-runtime/resolves';

const router = new UIRouter();
router.plugin(resolvesPlugin);

router.stateRegistry.register({
  name: 'user',
  params: { id: null },
  resolve: [
    {
      token: 'user',
      deps: ['$stateParams'],
      resolveFn: ({ id }: { id: string }) => ({ id }),
    },
  ],
});

router.transitionService.onSuccess({ to: 'user' }, (transition) => {
  console.log(transition.injector().get('user'));
});
```

It takes both of core's forms: an array of resolvables (`{ token, deps, resolveFn, policy, data }` literals, Angular-style providers and `Resolvable`s), or an object of injectables by token. In the object form a function's dependencies come from array notation (`['dep', fn]`), from `fn.$inject`, or else from its parameter names, which core's vanilla `$injector.annotate` reads from `fn.toString()`. A minifier renames parameters, so in code you minify, name each dependency with `deps`, array notation or `$inject`. To turn inference off, set `services.$injector.strictDi` or pass `{ strictDi: true }` to the plugin, which sets that global for every router: a function that takes parameters without naming them then throws when its state registers, as in Angular. The default is core's, non-strict.

As on core, every transition provides the `$transition$`, `$state$` and `$stateParams` tokens, and the `UIRouter` and `Transition` classes as tokens. A resolvable's policy is its own, then its state's `resolvePolicy`, then `defaultResolvePolicy`: `EAGER` resolvables are fetched as the transition starts, `LAZY` ones (the default) as their state is entered, and the transition waits for neither when the policy's `async` is `NOWAIT`. A retained state keeps its resolved values, and a redirect keeps the values of the states it enters again.

Where the plugin differs from core:

- Strict DI throws with Angular's wording. Core passes `strictDi` to its injector's `annotate()`, but its vanilla injector ignores it, so on core only an Angular injector turns inference off.
- `services` holds `$injector` alone. Core's also holds `$q`, which the runtime has no use for: it uses native promises, as core's vanilla `$q` does.

## Transition status

`trackTransitionStatus` calls back with `{ pending, error }` each time the newest transition starts or settles, enough for a progress bar or an error banner without a reactive library:

```ts check
import { UIRouter } from 'ui-router-runtime';
import { trackTransitionStatus } from 'ui-router-runtime/transition-status';

const router = new UIRouter();

const stop = trackTransitionStatus(router, ({ pending, error }) => {
  if (pending) console.log(`loading ${pending.to().name}`);
  else if (error) console.error(error.detail);
});

stop();
```

`error` is set only when a hook or resolve fails, and clears when the next transition starts; a superseded, redirected, aborted or ignored transition leaves it `undefined`. A transition that rejects before it starts, because its target names no state or an `onBefore` hook throws, is never reported. The function it returns stops the tracking. `ui-router-signals`, `ui-router-mobx` and `ui-router-effect` run the same tracker, so an app that uses one of them doesn't need this entry.

## Trace

`tracePlugin` installs core's trace: console lines for a router's transitions, resolves, and views, under core's category names. A router has none of it until you install the plugin, so only a bundle that imports this entry holds the message text:

```ts check
import { UIRouter } from 'ui-router-runtime';
import { tracePlugin } from 'ui-router-runtime/trace';

const router = new UIRouter();
const { trace } = router.plugin(tracePlugin);

trace.enable('TRANSITION', 'VIEWCONFIG');
trace.disable('VIEWCONFIG');
console.log(trace.enabled('TRANSITION'));
```

The plugin also sets `router.trace` to the tracer it returns, which is where `lit-ui-router`'s `<ui-view>` looks for it. `withPlugins(router, tracePlugin)` and `RouterWith<typeof tracePlugin>` type it as present. Every category starts off. `enable()`, `disable()`, and `enabled()` take core's names or numbers (the entry exports `Category`), and `enable()` or `disable()` with no argument covers every category. A transition gets its trace hooks when it's created, for the categories on at that moment, so a category that's off adds no step to a transition.

| Category     | Logs                                                                                                                              | Needs            |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| `TRANSITION` | each transition's start, then its success or its rejection with the reason; an ignored transition                                 | nothing          |
| `RESOLVE`    | each path a transition fetches resolvables for, and each value it resolves                                                        | `resolvesPlugin` |
| `VIEWCONFIG` | the view configs a transition removes and activates, each `ui-view` registered, and each sync's pairing through `console.table()` | `viewsPlugin`    |
| `UIVIEW`     | what the view layer reports through `traceUIViewEvent()` and `traceUIViewConfigUpdated()`, as `lit-ui-router`'s `<ui-view>` does  | a view layer     |
| `HOOK`       | nothing yet                                                                                                                       |                  |

The lines are core's, word for word, except where the list below says otherwise. Trace logs in both builds, so an app can turn it on in production. Where the plugin differs from core:

- **Each router has its own tracer.** Core has one `trace` for every router in the program. To share one, make it yourself and hand it to each router: `router.plugin(tracePlugin, { trace: shared })`, with `shared` a `new Trace()`. A router's first install decides its tracer: a later install returns the same plugin, and the development build warns if it names another tracer.
- **A category you turn on during a transition applies from the next one.** Core logs the rest of the running transition too. Turning one off stops its lines at once, as in core.
- **`registerCategory(name)` adds a category.** Core's five are fixed. A registered name is covered by `enable()` and `disable()` with no argument; a name you never registered still switches by itself, where core folds every unknown name into one switch.
- **`HOOK` logs nothing.** Core logs each hook as it runs, from inside its hook runner, and the runtime has no seam for that yet ([issue 2977](https://github.com/simshanith/lit-ui-router/issues/2977)). Its switch still reads back through `enabled()`, and the development build warns when you name it in `enable()`.
- **A `RESOLVE` path prints its state names.** Core's prints `[object Object]` for each node.
- **A resolved value prints when the hook that fetched it settles,** in path order, where core prints each as it resolves. A value the transition doesn't wait for (`NOWAIT`) prints when it resolves. Values print as JSON, with an `Error` as its message, so a function or an `undefined` inside one prints as JSON has it, not as core's `stringify` does.
- **A value one of your hooks fetches prints under its transition's number,** where core prints `Transition #undefined-undefined`.
- **With `RESOLVE` on, the lines of overlapping transitions can interleave differently.** The plugin's `RESOLVE` hooks add steps to a transition. One that a newer transition supersedes, while an `onExit` or `onRetain` hook is pending for example, can print its rejection a line or more later than core does. Your own callbacks can change order the same way: a superseded transition's `onError` hooks, the default error handler, and its `go()` promise's rejection can run at a different point among the other transitions' callbacks. Each transition still ends the same way, with the same callbacks.
- **A `ui-view`'s deregistration prints with the next sync,** and its registration after that sync's updates. The view service has no listener for either, so the plugin compares the registered views at each sync.
- **Only a transition's view configs are logged.** A config you activate or remove yourself, through `viewService.activateViewConfig()` or `deactivateViewConfig()`, prints nothing until the sync.
- **The start of a transition prints from an `onBefore` hook at priority -9998,** after every other `onBefore` hook but core's ignored and invalid checks. Core prints it between the `onBefore` and `onStart` phases, so the line sits in the same place unless a hook has a lower priority still.
- **A transition to an abstract state, or with an invalid param, prints its rejection as type 4, invalid.** Core prints type 6, an error that wraps that rejection, and marks the target state with `(X)`.
- **A rejection's reason is the runtime's `Rejection#toString()`:** core's text in the development build, the id, type, and message in the production build. A detail whose `toString()` is [compat only](#core-members-on-compat), such as the transition that superseded this one, prints as `[object Object]` without compat.

Disposing the plugin, by itself with `router.dispose(plugin)` or with its router, removes its hooks and leaves `router.trace` in place, as core's stays on a disposed router. A transition already running still logs its end. The tracer's switches still answer, and a view layer's lines still print under `UIVIEW`. Installing `tracePlugin` again replaces `router.trace`.

Install `tracePlugin` after `viewsPlugin` to log syncs from the start. Installed first, it logs them from the next transition on. `lit-ui-router/runtime`'s `UIRouterLit` installs `viewsPlugin` in its constructor, so any install is after it.

## Core members on compat

The runtime's classes leave out some of `@uirouter/core`'s members to keep client bundles small. Importing `ui-router-runtime/compat` puts each back, with core's behaviour, on the same classes the root entry exports. Without it, [write the replacement](#what-replaces-each-core-member).

### What replaces each core member

Compat adds every member here but `router.urlService`, which a location or `urlRulesPlugin` installs. A replacement gives core's result, except where its row says otherwise.

| Core member                                                                                                                 | Without compat                                                                                                                                                                                                 |
| --------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `router.urlService` in a hook or `redirectTo`, always there in core                                                         | `requireUrlService(transition.router)`: see [Installed services](#installed-services). The type is optional on compat too                                                                                      |
| `Transition#dynamic()`                                                                                                      | `isDynamic(transition)`, [below](#dynamic-and-paramschanged)                                                                                                                                                   |
| `Transition#paramsChanged()`                                                                                                | `paramsChanged(transition)`, [below](#dynamic-and-paramschanged)                                                                                                                                               |
| `Transition#entering()`, `retained()`                                                                                       | `transition.treeChanges('entering').map((node) => node.state.self)`, or `'retained'`                                                                                                                           |
| `Transition#exiting()`                                                                                                      | `transition.treeChanges('exiting').map((node) => node.state.self).reverse()`: core lists the deepest state first                                                                                               |
| `Transition#is({ to, from })`                                                                                               | `new Glob('admin.**').matches(transition.$to().name)`, with `Glob` from the root entry; `$from()` for `from`                                                                                                   |
| `Transition#is(other)`                                                                                                      | compare `to()` and `from()` with `===`. Core's matches any `from` when `other` starts at the root state                                                                                                        |
| `Transition#originalTransition()`                                                                                           | follow `redirectedFrom()` until it returns `null`                                                                                                                                                              |
| `TargetState.isDef`                                                                                                         | `isTargetStateDef` from the root entry                                                                                                                                                                         |
| `Rejection.isRejectionPromise`                                                                                              | `isRejectionPromise` from the root entry                                                                                                                                                                       |
| `router.trace`, and the `trace` singleton                                                                                   | `tracePlugin` from `ui-router-runtime/trace`, with a tracer for each router                                                                                                                                    |
| `StateService#onInvalid()`                                                                                                  | `onInvalidPlugin` from `ui-router-runtime/on-invalid`                                                                                                                                                          |
| `transitionService._pluginapi._definePathType()`, `_defineEvent()`                                                          | none: the events and paths are fixed                                                                                                                                                                           |
| `StateObject#parameters()`                                                                                                  | `stateParameters(state)` from the root entry                                                                                                                                                                   |
| `StateObject#parameter()`                                                                                                   | `stateParameter(state, id)` from the root entry                                                                                                                                                                |
| `StateObject#is()`                                                                                                          | `===` for a state, `state.self ===` for a declaration, `state.name ===` for a name. Core's compares a name with `fqn()`, so `'a.b'` never matches                                                              |
| `StateObject#fqn()`                                                                                                         | `state.name`. Core's repeats the parent of a dotted name, `'a.a.b'` for `a.b`, as `String(state)` does                                                                                                         |
| `StateObject#root()`                                                                                                        | `state.path[0]`, or `router.stateRegistry.root()`                                                                                                                                                              |
| `StateObject#$$state()`                                                                                                     | `state` itself, or `state.self.$$state()`                                                                                                                                                                      |
| `onEnter`, `redirectTo` and the declaration's other properties, read from the `StateObject`, with compat's location plugins | `state.self`                                                                                                                                                                                                   |
| `stateRegistry.register()` of a class marked `__uiRouterState`, with compat's location plugins                              | register `new Class()`; the class itself throws                                                                                                                                                                |
| `StateMatcher#isRelative()` on `stateRegistry.matcher`                                                                      | `/^[.^]/.test(name)`                                                                                                                                                                                           |
| `StateMatcher#resolvePath()` on `stateRegistry.matcher`                                                                     | `matcher.find(name, base)?.name` for a relative name. Core's also names a state that isn't registered                                                                                                          |
| `Param#array`                                                                                                               | none on a state's param: read the declaration. `customUrlMatchersPlugin`'s factory puts it on the params it builds                                                                                             |
| `Param#raw`                                                                                                                 | `param.type.raw`, the type's. A `raw` in the param's declaration shows only on compat, or on a param `customUrlMatchersPlugin`'s factory builds                                                                |
| `Param#replace`                                                                                                             | none on a state's param; `customUrlMatchersPlugin`'s factory puts it on the params it builds                                                                                                                   |
| `urlMatcherFactory.isMatcher()`, `paramFactory.fromPath()` and `fromSearch()`, with compat's location plugins               | `customUrlMatchersPlugin` from `ui-router-runtime/custom-url-matchers`                                                                                                                                         |
| `paramFactory.fromConfig()`, with compat's location plugins                                                                 | none: a state builds its own, in `state.params`                                                                                                                                                                |
| `UrlMatcher#parameter()`, with compat's location plugins                                                                    | `matcher.parameters().reverse().find((param) => param.id === id)`; `undefined`, not `null`, for an unknown id                                                                                                  |
| `urlRuleFactory.compile()`, with compat's location plugins                                                                  | `urlMatcherFactory.compile()`                                                                                                                                                                                  |
| `equals()` on the built-in param types, with compat's location plugins                                                      | `Param#equals()`; `date`, `json` and `any` have their own `equals()`                                                                                                                                           |
| Function param defaults and `replace` param configs; on a url's params, with compat's location plugins                      | none: they throw when the state registers                                                                                                                                                                      |
| `urlService.config._decodeParams`, with compat's location plugins                                                           | none for string urls; `customUrlMatchersPlugin` sets it for a matcher of another kind to read                                                                                                                  |
| `toString()` on `Transition`, `TargetState` and `Param`                                                                     | none: print the fields you need, such as `$id`, `from().name` and `to().name`                                                                                                                                  |
| `Rejection#toString()`                                                                                                      | core's format in the development build, though a detail whose `toString()` only compat adds, such as a superseding `Transition`, prints as `[object Object]`; the id, type and message in the production build |
| `peekHead()` and `size()` on the globals' `transitionHistory` and `successfulTransitions` queues                            | `peekTail()`: each queue holds one transition at most                                                                                                                                                          |
| `dequeue()` and `remove()` on the same queues                                                                               | `clear()`, which returns what the queue held in an array                                                                                                                                                       |

#### `dynamic()` and `paramsChanged()`

Both give core's result in any hook:

```ts check
import { Param, type RawParams, type Transition } from 'ui-router-runtime';

/** Core's `transition.dynamic()`. */
export const isDynamic = (transition: Transition): boolean => {
  const { from, to, entering, exiting } = transition.treeChanges();

  return (
    !transition.options().reload &&
    transition.$to() === transition.$from() &&
    entering.length + exiting.length === 0 &&
    to.some((node, index) =>
      (node.diff(from[index]) || []).some((param) => param.dynamic),
    )
  );
};

/** Core's `transition.paramsChanged()`. */
export const paramsChanged = (transition: Transition): RawParams => {
  const { from, to } = transition.treeChanges();
  const after = transition.params();

  return Object.fromEntries(
    Param.changed(
      [...to, ...from].flatMap((node) => node.paramSchema),
      transition.params('from'),
      after,
    ).map(({ id }) => [id, after[id]]),
  );
};
```

Once a transition has started, `entering.length + exiting.length === 0` alone is close to `dynamic()`. It's also `true` when `reload` names a state outside the current path, when the transition goes back to a kept [sticky state](#sticky-states), and when a dynamic object param gains a key set to `undefined`. Before the start, it's also `true` for a transition the router is about to ignore.

### What compat changes

The queues keep `onEvict()` without compat, bound to each queue as core's is, so a plugin can listen for evicted transitions. It returns a function that removes the listener, where core's returns the listener itself.

`TransitionPromise`, on compat and the root entry, is typed as what `go()`, `transitionTo()` and `reload()` return, on core too: a promise of the state's declaration, with no `transition` when the target names no state. Core's type of that name says it resolves with a `StateObject` and always has a `transition`.

Compat doesn't change the values that are [`unknown` where core has `any`](#types-and-core), such as a state's `data`.

Compat also exports names from core that the root entry leaves out: `isFunction`, and those a plugin written for core imports. Those are `defaultTransOpts`, `TransitionHookPhase`, `TransitionHookScope`, `PathUtils`, `UIRouterPluginBase`, the `HookRegOptions` type, and the helpers `anyTrueR`, `assertMap`, `extend`, `identity`, `inArray`, `isArray`, `isString`, `not`, `pushTo`, `removeFrom`, `tail` and `uniqR`. `PathUtils` has the functions the router itself uses; core's `equals()`, `subPath()`, `makeTargetState()` and `applyViewConfigs()` are left out.

Each of compat's location plugins also makes its router's states read through to their declarations, custom properties included, so a hook criterion such as `{ to: (state) => Boolean(state.redirectTo) }` matches as on core. As in core, a later change to the declaration shows on the state, `abstract` included; a value set on the state hides the declaration's; `'redirectTo' in state` is `true`; and `state instanceof StateObject` is `false`. The properties the router builds itself, such as `views` and `resolvables`, never come from the declaration. Install the location before you register states: on a router with `viewsPlugin` and a `decorator()` builder, a state registered or queued earlier keeps the copy of its declaration the runtime made for the builder. Importing compat alone changes no router: one with another entry's location, or none, keeps `state.self` for these, and there `state.abstract` is the value the state registered with.

A state's url can be a [custom url matcher](#custom-url-matchers), declared as its `url` or returned by a `'url'` [builder](#views). Core's `isMatcher()` asks for every function of its own `UrlMatcher`, so a matcher written for core passes here too. Each of compat's location plugins installs [`customUrlMatchersPlugin`](#custom-url-matchers) for it, as core builds the same into every router. A string url under it goes to its `append()`, which decides whether a string can extend it. Where compat differs from core here:

- `UrlMatcher#append()` returns a new matcher and leaves both of its own untouched, where core's changes and returns its argument. A matcher of another kind comes back as it is.
- Appending a matcher that was itself appended keeps its whole chain, where core keeps only its last pattern.
- Inside a `'url'` builder, `state.url` is `null`, `state.params` is `{}` and `state.navigable` is already set, where core shows the declared url and `undefined` for the other two. Read the declared url from `state.self.url`.
- When `urlRulesPlugin` installs after states have registered, the `'url'` builders run for each of those states, including one registered before its builder; core runs a builder only as a state registers. They never run for the root state.
- `_decodeParams` applies to the urls compiled after it is set.
- A function param default, such as `params: { since: () => Date.now() }`, runs each time the default is read, as on core: up to twice in one `go()` or `href()`, and never cached. One whose value changes gives each navigation that neither passes nor inherits the param a new target.
- A function default takes no arguments and nothing is injected into it. One that declares parameters throws when its state registers, a bound or native function such as `String` included: wrap it, as in `() => getDefault()`. Core reads the names a function depends on. It calls one that names none, such as a bound or native function or one with `$inject = []`, and throws on read for one that names any, unless the app replaced its injector. An array that ends with a function, `[() => v]` or `['token', fn]`, is an array value, not an annotated function.
- A string `squash` isn't added to the declared `replace` array, as core adds it; two states can share the array.
- A type or matcher you read before the location installs keeps the types it had: `type === urlMatcherFactory.type('int')` is `false` afterwards, and the old one still has no `equals()`.
- `UrlMatcher#parameter()` is typed `Param | null`, as it returns `null` for an id it doesn't have. Core types it `Param`.

Core also exports the `StateMatcher` class, whose `find()` is a prototype method; compat leaves the class out, and `find` is a property of each `stateRegistry.matcher`. The root entry exports `StateMatcher` as a type only.

Compat leaves out core's deprecated `router.urlRouter`, so it's `undefined`: use `router.urlService` for `sync()`, `listen()`, `match()`, and `deferIntercept()`, and `router.urlService.rules` for `when()`, `otherwise()`, `initial()`, and the other rule methods. `UrlRouter`'s `update()`, `push()`, and `href()` have no public equivalent there. A call that treats it as optional, such as `router.urlRouter?.update(true)`, does nothing.

Core builds url rules, future states and `lazyLoad` into every router, so each of compat's location plugins installs `urlRulesPlugin` and `lazyLoadPlugin` as well. Core's recipe, a location and neither plugin, then works as it does on core: state urls compile, `href()` formats them, each transition writes the url, params declared in a state's url are state params, and states can [lazy load](#lazy-loading). Install the location before you register lazy states. Installing either plugin again, from compat or from its own entry, returns the one already installed, as it does without compat. A compat router with no location plugin has neither until you install it. The other entries' location plugins install only the location, so an app that composes its router without compat bundles lazy loading only if it installs `lazyLoadPlugin`.

Core's `trace` is one object: the singleton you import and every router's `router.trace`. Compat exports a `trace` singleton, a [`Trace`](#trace) of its own making, with `Category`, so `import { trace, Category } from '@uirouter/core'` and `trace.enable(Category.TRANSITION)` work through an alias to compat. It reaches a router the way url rules and lazy load do: each of compat's location plugins installs `tracePlugin` on its router with that one tracer. Importing compat changes no other router. The limits:

- A router with no compat location plugin has no trace, whichever entry made it. Give it the singleton with `router.plugin(tracePlugin, { trace })`, both from compat.
- A router that installed `tracePlugin` before its compat location keeps the tracer that install made, and the singleton's switches don't reach it. The development build warns when the location plugin installs.
- A transition created before the location plugin installs isn't logged.
- `router.trace` is typed present on a router typed with its compat location, such as `withPlugins(new UIRouter(), memoryLocationPlugin)` or `RouterWith<typeof memoryLocationPlugin>`. On a plain `UIRouter` it's optional, as on the root entry, so core code that calls `router.trace.enable()` there needs that type, `router.trace?.enable()`, or the imported `trace`.
- `Category` maps names to numbers. It isn't a TypeScript enum, so `Category[1]` isn't `'TRANSITION'`.
- Core's `Trace` has more `trace…()` methods, which core's own code calls. Compat's has the two a view layer calls: `traceUIViewEvent()` and `traceUIViewConfigUpdated()`.
- Everything in [Trace](#trace)'s list applies: `HOOK` logs nothing, and the lines differ where that list says.

::: warning
Compat's types reach the whole TypeScript program: one import of `ui-router-runtime/compat` anywhere, even `import type`, types these members on the root entry's classes everywhere. They exist at runtime only once compat's module has run, so an app that reaches them must import `ui-router-runtime/compat` for its side effects, not just its types.
:::

### Sticky states

The published `@uirouter/sticky-states` plugin runs on a compat router as it is. It imports `@uirouter/core`, so alias that name to compat. In Vite:

```js
resolve: { alias: { '@uirouter/core': 'ui-router-runtime/compat' } }
```

In `tsconfig.json`, where `skipLibCheck` is needed because the plugin's own typings give four errors without it:

```json
{
  "compilerOptions": {
    "skipLibCheck": true,
    "paths": {
      "@uirouter/core": ["./node_modules/ui-router-runtime/dist/compat.d.ts"]
    }
  }
}
```

Don't skip the alias. Without it this sample still looks right, but the bundle also holds the real `@uirouter/core`, and `sticky.exitSticky()` resolves without exiting anything.

```ts
import { memoryLocationPlugin, UIRouter } from 'ui-router-runtime/compat';
import { StickyStatesPlugin } from '@uirouter/sticky-states';

const router = new UIRouter();
router.plugin(memoryLocationPlugin);
const sticky = router.plugin(StickyStatesPlugin);

router.stateRegistry.register({ name: 'inbox', sticky: true });
router.stateRegistry.register({ name: 'compose' });

await router.stateService.go('inbox');
await router.stateService.go('compose');
sticky.inactives(); // inbox, kept
```

- **The paths and events a plugin defines belong to its router.** Other routers in the process, on a server or in a test, keep their own.
- **Import compat in the module that creates the router,** as the sample does. The plugin's own import can run too late, even with the alias. A router created before compat loads never gets `_definePathType()` and `_defineEvent()`, and installing the plugin on it throws `_definePathType is not a function`.
- **It needs one of compat's location plugins, or a state builder.** The plugin reads `sticky`, `onInactivate` and `onReactivate` from the `StateObject`, which has only the declaration's fields that something puts there:
  - Each of compat's location plugins does, for every state. Install it before the first transition.
  - With `viewsPlugin`, any builder you add with `stateRegistry.decorator()` does, for the states you register after it. The location can then come from any entry, or be left out. `lit-ui-router/runtime`'s `UIRouterLit` adds a builder itself, so its states can be sticky as they are.
  - With neither, no state is sticky. The development build warns the first time a transition would leave one that declares `sticky`, once per state. An aborted or redirected transition counts too.
- **`transitionService.onInactivate()` and `onReactivate()` exist once the plugin is installed,** so compat types both as optional.
- **`defaultTransOpts` is one object for every router, as in core.** Once the plugin is installed on one, each router's transitions carry an empty `exitSticky` option, which only the plugin reads.
- **A hook on a last-state path that its plugin never sets doesn't run.** Core runs it once, with no state on that path. The sticky-states plugin always sets its paths.

## Development and production builds

Each entry ships two builds. The `development` and `node` export conditions resolve the development build, which throws full error and rejection messages: `@uirouter/core`'s wording wherever core has the same error. Every other condition (`production`, `deno` and the default) resolves the production build, which throws a short code instead, so a client bundle doesn't carry the message text. Vite's dev server resolves `development` on its own. With esbuild and `--platform=node`, pass `--conditions=production` to bundle the production build.

In the production build:

- a rejection's `message` is its type's name, such as `SUPERSEDED` or `ABORTED`;
- a thrown error's `message`, and a string rejection `detail`, is a code from the table below, followed by the names its message carries, where there are any: `UIR3 home`.

Each code's message is the one the development build throws, in core's wording where core raises the same error. The runtime's limits (`UIR18` to `UIR21`), a `resolve` (`UIR27`), a future state or a `lazyLoad` (`UIR4`) without its plugin, strict DI's Angular wording (`UIR29`), the navigation location's missing Navigation API (`UIR26`), an injected type definition (`UIR51`), and some of the url matcher's checks have no core counterpart. `UIR2` is also what registering a class, or an object, with a truthy `__uiRouterState` throws: core registers an instance of a class marked that way, which the runtime does only on a router with one of [compat's location plugins](#core-members-on-compat). `UIR5` comes from url compilation, as core's comes from its url builder, so a router without `urlRulesPlugin` never throws it. A router without [`customUrlMatchersPlugin`](#custom-url-matchers) throws it too for a url that is a matcher of another kind, declared or returned by a `'url'` builder, and the development message names the plugin.

| Code    | Development message                                                                                                                                                                                                     |
| ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `UIR1`  | States that specify the 'parent:' property should not have a '.' in their name                                                                                                                                          |
| `UIR2`  | State must have a valid name                                                                                                                                                                                            |
| `UIR3`  | State '…' is already defined                                                                                                                                                                                            |
| `UIR4`  | State '…' is lazy loaded, but the lazy load plugin is not installed: install lazyLoadPlugin from ui-router-runtime/lazy-load                                                                                            |
| `UIR5`  | Invalid url '…' in state '…'                                                                                                                                                                                            |
| `UIR6`  | No reference point given for path '…'                                                                                                                                                                                   |
| `UIR7`  | Can't deregister state; not found: …                                                                                                                                                                                    |
| `UIR8`  | Path '…' not valid for …                                                                                                                                                                                                |
| `UIR9`  | Invalid reload state object                                                                                                                                                                                             |
| `UIR10` | No such reload state '…'                                                                                                                                                                                                |
| `UIR11` | Another transition is in progress and supercede has been set to false in TransitionOptions for the transition. So the transition was ignored in favour of the existing one in progress. (an IGNORED rejection's detail) |
| `UIR12` | Required property `name` missing on plugin: …                                                                                                                                                                           |
| `UIR13` | Too many consecutive Transition redirects (20+)                                                                                                                                                                         |
| `UIR14` | Cannot transition to abstract state '…' (an INVALID rejection's detail)                                                                                                                                                 |
| `UIR15` | The following parameter values are not valid for state '…': … (an INVALID rejection's detail)                                                                                                                           |
| `UIR16` | Hook aborted transition (an ABORTED rejection's detail)                                                                                                                                                                 |
| `UIR17` | UIRouter instance #… has been stopped (disposed) (an ABORTED rejection's detail)                                                                                                                                        |
| `UIR18` | Array parameters need the url rules plugin (param '…')                                                                                                                                                                  |
| `UIR19` | Function defaults and 'replace' configs need ui-router-runtime/compat (param '…')                                                                                                                                       |
| `UIR20` | A function default takes no arguments, as nothing injects them: wrap it, as in () => getDefault() (param '…')                                                                                                           |
| `UIR21` | Unknown type '…' for '…'                                                                                                                                                                                                |
| `UIR22` | Could not resolve '…' from state '…' (an invalid target's error)                                                                                                                                                        |
| `UIR23` | No such state '…' (an invalid target's error)                                                                                                                                                                           |
| `UIR24` | No location plugin is installed                                                                                                                                                                                         |
| `UIR25` | No url rules plugin is installed                                                                                                                                                                                        |
| `UIR26` | NavigationLocationService requires the Navigation API (globalThis.navigation); use pushStateLocationPlugin (hashHistoryLocationPlugin for hash urls) where it is unavailable                                            |
| `UIR27` | State '…' declares resolve, but the resolves plugin is not installed: install resolvesPlugin from ui-router-runtime/resolves                                                                                            |
| `UIR28` | Invalid resolve value: …                                                                                                                                                                                                |
| `UIR29` | … is not using explicit annotation and cannot be invoked in strict mode                                                                                                                                                 |
| `UIR30` | Invalid squash policy: '…'. Valid policies: false, true, or arbitrary string                                                                                                                                            |
| `UIR31` | Default value (…) for parameter '…' is not an instance of ParamType (…)                                                                                                                                                 |
| `UIR32` | Param type '…' is not supported by the standalone matcher                                                                                                                                                               |
| `UIR33` | Param '…' has two type configurations.                                                                                                                                                                                  |
| `UIR34` | Unknown type '…' for param '…'; known types: …                                                                                                                                                                          |
| `UIR35` | Array parameters are not supported by the standalone matcher (param '…' in pattern '…')                                                                                                                                 |
| `UIR36` | 'replace' is not supported by the standalone matcher (param '…' in pattern '…') (in a state's params, import `ui-router-runtime/compat` and install its location plugin)                                                |
| `UIR37` | Function (injected) defaults are not supported by the standalone matcher (param '…' in pattern '…') (in a state's params, as `UIR36`)                                                                                   |
| `UIR38` | Invalid parameter name '…' in pattern '…'                                                                                                                                                                               |
| `UIR39` | Duplicate parameter name '…' in pattern '…'                                                                                                                                                                             |
| `UIR40` | Unbalanced capture group in route '…'                                                                                                                                                                                   |
| `UIR41` | Param type '…' is registered with name '…'; a type's name must be its key                                                                                                                                               |
| `UIR42` | Invalid squash policy: …. Valid policies: false, true, arbitrary-string                                                                                                                                                 |
| `UIR43` | Could not find Dependency Injection token: …                                                                                                                                                                            |
| `UIR44` | Resolvable async .get() not complete:…                                                                                                                                                                                  |
| `UIR45` | new Resolvable(): token argument is required                                                                                                                                                                            |
| `UIR46` | Not an injectable function: …                                                                                                                                                                                           |
| `UIR47` | DI can't find injectable: '…'                                                                                                                                                                                           |
| `UIR48` | Can not lazy load …                                                                                                                                                                                                     |
| `UIR49` | 'auto' array mode is for query parameters only                                                                                                                                                                          |
| `UIR50` | No url service is installed: install a location plugin or urlRulesPlugin                                                                                                                                                |
| `UIR51` | Injected type definitions are not supported by the runtime: pass the finished definition as the second argument (type '…')                                                                                              |

`UIR30` to `UIR42` and `UIR49` come from the url matcher this package shares with `ui-router-server/url-matcher`; only this package's production build shortens them, and `ui-router-server` throws their full messages in every build. Apart from the missing-plugin codes `UIR24`, `UIR25` and `UIR50` and the injected type's `UIR51`, the url service, url rules and the runtime's url matcher factory still throw their own errors with full messages in both builds; a pattern that fails to compile, through `compile()` or a state's `url`, throws the shared matcher's code.

## Bundle size

`test/bundle-size.test.ts` gates each plugin combination's minified and gzip size, under esbuild and rolldown.

## Releases

<ReleaseDiffPicker name="ui-router-runtime" />

## Further reading

- [API reference](/reference/ui-router-runtime/)
- [Releases](/releases/ui-router-runtime/){target="_self"} — every version, newest first, with its release notes
- [`@uirouter/core`](https://ui-router.github.io/core/docs/latest/)
