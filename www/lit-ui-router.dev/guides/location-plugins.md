---
title: Location Plugins
description: Choosing a URL strategy — hash, pushState, or the Navigation API
type: guide
topic: urls
---

# Location Plugins

UI-Router delegates all URL reading and writing to a pluggable **location
service**. Exactly one location plugin must be registered before
`router.start()`; which one you choose determines what your URLs look like
and what your server must do.

| Plugin                      | URL format | Browser support                              | Server requirements          |
| --------------------------- | ---------- | -------------------------------------------- | ---------------------------- |
| `hash`                      | `/#/path`  | All browsers                                 | None                         |
| `pushState`                 | `/path`    | Modern browsers                              | Rewrite URLs to `index.html` |
| `navigation`                | `/path`    | Chrome/Edge 102+, Firefox 147+, Safari 26.2+ | Rewrite URLs to `index.html` |
| `hash-history` (runtime)    | `/#/path`  | All browsers                                 | None                         |
| `hash-navigation` (runtime) | `/#/path`  | Chrome/Edge 102+, Firefox 147+, Safari 26.2+ | None                         |

## Which to choose

For a new SPA, register `navigationLocationPlugin` with
`pushStateLocationPlugin` as its `fallback`, for browsers without the
Navigation API, as in the [Navigation API](#navigation-api) section below. The
sample app boots this way, in
[`router.config.ts`](https://github.com/simshanith/lit-ui-router/blob/main/apps/sample-app-shared/src/router.config.ts).
Both plugins need the host to serve `index.html` for deep links
(see [server rewrites](#html5-pushstate)). Hash URLs need no host
configuration, which is why the [tutorial](/tutorial/helloworld) and its
StackBlitz examples use them.

## Hash URLs

The fragment (`#`) portion of a URL never reaches the server, so hash routing
works on any static file host with zero configuration — the right default for
demos, StackBlitz examples, and file-based deployments:

```ts
import { hashLocationPlugin } from '@uirouter/core';

router.plugin(hashLocationPlugin);
// URLs look like https://example.com/#/people/3
```

The trade-offs: URLs are less clean, and the fragment is invisible to servers
and most crawlers, so hash URLs are a poor fit when SEO matters.

## HTML5 pushState

`pushStateLocationPlugin` uses the History API for real paths:

```ts
import { pushStateLocationPlugin } from '@uirouter/core';

router.plugin(pushStateLocationPlugin);
// URLs look like https://example.com/people/3
```

Two things to configure:

**Server rewrites.** A user can bookmark or refresh `/people/3`, and the
browser will request that path from your server. The server must respond with
your `index.html` for every application route (an "SPA fallback" — most
hosts have a one-line setting for this).

**Base tag.** When the app is served from a subdirectory rather than the
origin root, declare it with a `<base>` tag so the router resolves paths
correctly:

```html
<base href="/my-app/" />
```

## Navigation API

[`ui-router-navigation-location-plugin`](/packages/ui-router-navigation-location-plugin) is a
[companion package](/packages/) that produces the same clean URLs as
`pushState`, but drives them with the modern
[Navigation API](https://developer.mozilla.org/en-US/docs/Web/API/Navigation_API)
and exposes the router inside `navigate` events for interception — see the
[Navigation API Plugin package page](/packages/ui-router-navigation-location-plugin) for the full walkthrough.
Since the API is only recently cross-engine, pass it a `fallback`:

```ts
import { pushStateLocationPlugin } from '@uirouter/core';
import {
  navigationLocationPlugin,
  type NavigationLocationPluginOptions,
} from 'ui-router-navigation-location-plugin';

router.plugin(navigationLocationPlugin, {
  fallback: pushStateLocationPlugin,
} satisfies NavigationLocationPluginOptions);
```

`fallback` is the location plugin to install in its place where the API is
missing. It has none of the plugin's other options, so
[`precommit`](/packages/ui-router-navigation-location-plugin#cancelling-rejected-navigations-before-they-commit)
does nothing there: `uiSref` and `srefHref` links still navigate in place, but a
plain `<a href>` to a router URL, such as one in rendered Markdown, loads a new
document. `router.plugin()` returns the plugin it installed, so its `name` tells
which one you got. Versions before 1.6 ignore `fallback` and throw there.

The <a href="/app" target="_self">sample app</a> ships all three strategies —
its Preferences → Feature Flags panel switches between them and shows browser
compatibility for each. It defaults to the Navigation API, falling back to
pushState only where the browser lacks it.

## Hash URLs on the History and Navigation APIs

[`ui-router-runtime`](/packages/ui-router-runtime#browser-locations) has two
more hash locations, which core lacks. `hashHistoryLocationPlugin` keeps
`#/path` URLs but writes them with `pushState` and `replaceState`, so writes
carry history `state`, a `<base href>` can't turn a write into a page load,
and a Back a guard rejects keeps its history entry.
`hashNavigationLocationPlugin` writes them with the Navigation API and falls
back to the History form:

```ts
import { hashHistoryLocationPlugin } from 'ui-router-runtime/location/hash-history';
import {
  hashNavigationLocationPlugin,
  type HashNavigationLocationOptions,
} from 'ui-router-runtime/location/hash-navigation';

router.plugin(hashNavigationLocationPlugin, {
  fallback: hashHistoryLocationPlugin,
} satisfies HashNavigationLocationOptions);
```

## The initial rule

Whatever plugin you choose, tell the router where to go when the app loads at
its root URL (empty path) — otherwise nothing renders until the user clicks a
link:

```ts
router.urlService.rules.initial({ state: 'home' });
```

`initial` matches the empty path, and only before the first transition has run.
If you also register an `otherwise` rule for 404s, returning to the app root
later (for example via Back) falls through to `otherwise`; match the empty path
with `urlService.rules.when(/^\/?$/, ...)` and `location: 'replace'` instead —
see [Unmatched URLs (404)](./unmatched-urls#caveat-the-app-root). Under the hash
plugin `replace` is a no-op, so the root keeps its history entry — see
[`replace` under the hash plugin](./unmatched-urls#replace-under-the-hash-plugin).

The object form lands on the state with no params; a landing state that reads
the query needs the function form — see
[A landing state that reads the query](./unmatched-urls#a-landing-state-that-reads-the-query).
