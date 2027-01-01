---
title: URLPattern URLs
description: Declare state URLs with URLPattern and share one route table and matching engine between the browser and the server
type: guide
topic: urls
---

# URLPattern URLs

States can declare their `url` in [URLPattern](https://developer.mozilla.org/en-US/docs/Web/API/URL_Pattern_API) pathname syntax through `urlPattern()`, so the client router and both server strategies match with the platform's `URLPattern` engine from one shared route table.
UI-Router's own string `url` syntax remains fully supported; `urlPattern()` is an alternative beside it, not a replacement, and a single route table can hold both kinds side by side.
**Experimental:** the three `ui-router-server/url-pattern*` entries can change in a minor release.

The feature splits across three entry points so each bundle carries only what it runs: `ui-router-server/url-pattern` for data-only route tables, `ui-router-server/url-pattern/client` for a `@uirouter/core` router, and `ui-router-server/url-pattern/server` for server mounts and compilers.
The [package reference](/packages/ui-router-server#urlpattern-urls) documents the full option surface and API signatures; this guide covers how to declare, wire, and verify them end to end.

## Declaring URLPattern states

Call [`urlPattern()`](/reference/ui-router-server/url-pattern/functions/urlPattern) with a pathname string or a `UrlPatternComponents` object (including a `URLPattern` instance) whose non-`pathname` components are absent or `'*'`, and pass query parameter names in `{ query }`.
The sample apps declare a folder-independent message permalink in their shared, framework-free state table ([`apps/sample-app-routes/src/stateTable/app.ts`](https://github.com/simshanith/lit-ui-router/blob/main/apps/sample-app-routes/src/stateTable/app.ts)):

```ts check
import { urlPattern } from 'ui-router-server/url-pattern';

export const messagePermalink = {
  name: 'messagePermalink',
  parent: 'app',
  url: urlPattern('/messages/:messageId'),
} as const;
```

This site's docs worker uses the same entry for its `/gh` release redirects ([`www/lit-ui-router.dev/worker/releases/routes.ts`](https://github.com/simshanith/lit-ui-router/blob/main/www/lit-ui-router.dev/worker/releases/routes.ts)):

```ts check
import type { RouteDeclaration } from 'ui-router-server';
import { urlPattern } from 'ui-router-server/url-pattern';

export const ghRoutes = [
  {
    name: 'githubRelease',
    url: urlPattern('/releases/:pkg/latest'),
    response: true,
  },
  { name: 'notFound' },
] as const satisfies readonly RouteDeclaration[];
```

The components form and query option work the same way:

```ts check
import { urlPattern } from 'ui-router-server/url-pattern';

const search = {
  name: 'search',
  url: urlPattern({ pathname: '/search/:scope' }, { query: ['q', 'page'] }),
  params: { page: { type: 'int', value: 1, squash: true } },
};
```

Because `URLPattern` only matches and cannot build a URL back, `urlPattern()` restricts declarations to the formattable subset: literal text, `:name` groups, and `:name(regexp)` groups, in `pathname` only.
`urlPattern()` throws at declaration time for:

- **Unsupported syntax:** a pathname not starting with `/`, wildcards (`*`), unnamed or `{}` groups, modifiers (`?`, `*`, `+`), or any component other than `pathname` set to something other than `undefined` or `'*'`.
- **Repeated parameter names:** duplicate names across pathname groups and `query`, or invalid query names.
- **Dot segments and literal backslashes:** literal `.` or `..` segments (including `%2e`) and literal `\` characters, which `URLPattern` or the polyfill would rewrite.

A group takes a regexp or a declared param `type` in `params`, never both, and no default or array mode; query params keep `@uirouter/core`'s types, defaults, and `squash`.
A child `urlPattern()` joins its parent's pathname (abstract parents included), but a parent-child chain cannot mix `urlPattern()` with string URLs in either direction.
A future state (`name.**`) keeps a string `url`, which core widens with a wildcard; the lazy-loaded states it replaces can use `urlPattern()`.

At runtime, `urlPattern()` returns a frozen `{ pathname, query }` object branded as `string` so it fits `StateDeclaration.url` without a cast.
Coerced to a string (for example in an error message), it formats as `urlPattern(/messages/:messageId)` — text that is deliberately not a URL, so a string URL built from it never matches the paths it describes.
Declare child states with their own `urlPattern()` rather than concatenating strings.

## In the browser

Apply [`urlPatternPlugin`](/reference/ui-router-server/url-pattern/client/functions/urlPatternPlugin) to the router before any `urlPattern()` state registers, or `@uirouter/core` rejects the object URL.
The sample apps apply it in [`apps/sample-app-shared/src/router.config.ts`](https://github.com/simshanith/lit-ui-router/blob/main/apps/sample-app-shared/src/router.config.ts) ahead of `stateRegistry.register`:

```ts check
import { UIRouterLit } from 'lit-ui-router';
import { urlPattern } from 'ui-router-server/url-pattern';
import { urlPatternPlugin } from 'ui-router-server/url-pattern/client';

const router = new UIRouterLit();
// Apply before registering any urlPattern() state, and before applyUrlConfig.
router.plugin(urlPatternPlugin);
router.stateRegistry.register({
  name: 'messagePermalink',
  url: urlPattern('/messages/:messageId'),
});
```

`urlPatternPlugin` imports neither router, so it works on any router built on `@uirouter/core`, and on the experimental `ui-router-runtime` router once `viewsPlugin` and `customUrlMatchersPlugin` from `ui-router-runtime/custom-url-matchers` are installed (a `lit-ui-router/runtime` router has the first; each of `ui-router-runtime/compat`'s location plugins installs the second). `customUrlMatchersPlugin` first ships in `ui-router-runtime` 0.7.0.
The runtime sample app installs `customUrlMatchersPlugin` and `urlPatternPlugin` in [`apps/sample-app-shared/src/router.config.runtime.ts`](https://github.com/simshanith/lit-ui-router/blob/main/apps/sample-app-shared/src/router.config.runtime.ts).
Applying it more than once to the same router returns the existing plugin instance, so lazy modules that register `urlPattern()` states can safely call `router.plugin(urlPatternPlugin)`.
When using `applyUrlConfig` for a trailing-slash policy, apply `urlPatternPlugin` first so the policy formats `urlPattern()` URLs too.

## On the server

Pass [`urlPatternCompiler`](/reference/ui-router-server/url-pattern/server/variables/urlPatternCompiler) from `ui-router-server/url-pattern/server` as the `urlPattern` option wherever the server compiles routes or configures a server-side router.
A mount that contains a `urlPattern()` route without `urlPattern: urlPatternCompiler` throws at construction, and a route table with only string URLs loads no URLPattern code.

In [`apps/sample-app-routes/src/routes.ts`](https://github.com/simshanith/lit-ui-router/blob/main/apps/sample-app-routes/src/routes.ts), both `'matcher'` and `'simulate'` mounts pass the compiler:

```ts check
import { createServerRouter, type MountConfig } from 'ui-router-server';
import { urlPattern } from 'ui-router-server/url-pattern';
import { urlPatternCompiler } from 'ui-router-server/url-pattern/server';

const app: MountConfig = {
  routes: [
    { name: 'messagePermalink', url: urlPattern('/messages/:messageId') },
  ],
  strategy: 'matcher',
  urlPattern: urlPatternCompiler,
};

const server = createServerRouter({ mounts: { '/app': app } });
```

The same `urlPattern: urlPatternCompiler` option is accepted by every server entry point that compiles or registers routes:

- **Mounts:** `MountConfig.urlPattern` in `createServerRouter` (both `'matcher'` and `'simulate'` strategies).
- **Route and redirect tables:** `compileRoutes(routes, config, { urlPattern: urlPatternCompiler })` and `compileRedirects({ routes, rules, config, urlPattern: urlPatternCompiler })`.
- **Headless routers:** `createHeadlessRouter(states, config, { urlPattern: urlPatternCompiler })` in `ui-router-server/headless`, or in `ui-router-server/headless/runtime` for a `ui-router-runtime` router.
- **Server-render page routers:** `installServerLocation(router, { url, urlConfig, urlPattern: urlPatternCompiler })` in `ui-router-server/location`, which applies the plugin before `urlConfig` automatically.

A server with only `'matcher'` mounts and route tables can pass [`urlPatternMatcherCompiler`](/reference/ui-router-server/url-pattern/server/variables/urlPatternMatcherCompiler) instead.
It compiles the same routes without the client plugin, so a bundle that imports only it leaves `ui-router-server/url-pattern/client` out.
A `'simulate'` mount, `createHeadlessRouter`, or `installServerLocation` given it throws, naming `urlPatternCompiler`.

When a `'matcher'` mount opts into `routeIndex: routeTrie`, the trie indexes `urlPattern()` routes unless a regexp group may match a `/` or literal text contains a character `URLPattern` percent-encodes.

## Typed params with ui-router-registry

`urlPattern()` returns `UrlPatternUrl<Pathname, Query>`, preserving the literal pathname and query names in its type.
[`ui-router-registry`](/packages/ui-router-registry) reads that brand and infers a `urlPattern()` state's params from the pattern literal, producing the same types the equivalent string URL gets.

If the pathname is widened to `string` or the query list is widened to `string[]`, `ui-router-registry` types nothing for that part.
Keep declarations inline or `as const` so the literals survive, and declare `params` explicitly when you need to override an inferred type.

## Differences from string URLs

Most behavior matches string URLs, including parameter encoding: with `@uirouter/core`'s default path type, `/` writes as `%2F`, `~` as `~`, space as `%20`, and `é` as `%C3%A9` in both syntaxes (see the [encoding table](/packages/ui-router-server#differences-from-string-urls)).
The differences to account for when choosing or migrating to `urlPattern()` are:

- **Typed groups:** a declared `type` applies its whole pattern in both syntaxes, so an `int` group matches `/planets/3` and not `/planets/3.5`. A `bool` group also accepts `true` and `false`, unlike a string URL. A bare `:v` still captures within one segment, so `type: 'string'` does not match across `/` as it does in a string URL. To match across `/`, write `:v(.*)` with no declared type. The pattern is tested on the percent-encoded text, so a custom type's pattern has to describe `%20` and not a space. See [Typed groups](/packages/ui-router-server#typed-groups) for engine details and `@uirouter/angularjs` decoding differences.
- **Empty segments:** a string URL's `{pkg}` matches an empty segment and `href()` builds `/releases//latest`; `:pkg` in a `urlPattern()` URL does not match an empty segment, and `href()` with an empty value returns `null`.
- **Canonical paths and dot segments:** `URLPattern` normalizes paths before matching, so `urlPattern()` rejects non-canonical paths (dot segments, unencoded characters) at match time, and formatting a param value of `.` or `..` returns `null`.
- **Backslashes:** `urlPattern()` throws for a literal `\` in a pattern and never matches a path containing a raw `\`. A param value containing `\` formats as `%5C`, which matches on both native engines and the polyfill.
- **Plugin order:** in the browser (or on a hand-wired server router), apply `urlPatternPlugin` before registering any `urlPattern()` state; server helpers apply it automatically when given `urlPattern: urlPatternCompiler`.
- **`@uirouter/angularjs` path encoding:** `@uirouter/angularjs` replaces the path type so `/` writes as `~2F` and `~` as `~~` on the client, while the server's `formatRoute()` writes `%2F` and `~` until its url config's `types` takes the same `path` type (see [differences from string URLs](/packages/ui-router-server#differences-from-string-urls)).

## Runtime floor and polyfill

Node 24, Deno, workerd, and current browsers ship `URLPattern` natively.
Node 22 and older browsers need [`urlpattern-polyfill`](https://www.npmjs.com/package/urlpattern-polyfill) loaded before any `urlPattern()` state registers or compiles; without a global `URLPattern`, registration and compilation throw an error naming the polyfill.

Load the polyfill conditionally so modern browsers pay zero bytes for it, as the sample apps do in [`apps/sample-app-shared/src/boot.ts`](https://github.com/simshanith/lit-ui-router/blob/main/apps/sample-app-shared/src/boot.ts):

```ts
if (!('URLPattern' in globalThis)) await import('urlpattern-polyfill');

configureRouter(router);
```

`urlpattern-polyfill` differs from native engines on group regexps (the `u` flag vs `v`, where `/` inside a character class must be escaped as `\/` to work on both) and on paths starting with `//`; see [Polyfill limits](/packages/ui-router-server#polyfill-limits) for the exact cases.

## Further reading

- [Shared URLPattern Routes](/examples/#shared-urlpattern-routes) — a runnable example: one `urlPattern()` table answered by a server (200, 302, 404) and rendered by the client router
- [`ui-router-server` — URLPattern URLs](/packages/ui-router-server#urlpattern-urls) — entry points, subset rules, encoding table, and polyfill limits
- [State Parameters](./state-parameters) — `@uirouter/core` parameter types, defaults, `squash`, and dynamic params
- [Server-Side Routing](./server-route-matching) — sharing a route table between client and server mounts
