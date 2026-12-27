---
title: lit-ui-router
description: The Lit renderer for UI-Router — the router class, the <ui-router> and <ui-view> elements, link directives and controllers, and their entry points
type: package
---

# lit-ui-router

<p class="badges">
<a href="https://npmx.dev/package/lit-ui-router" target="_blank" class="badge"><img alt="NPM Version" src="https://img.shields.io/npm/v/lit-ui-router" /></a>
<a href="https://lit-ui-router.dev/gh/releases/lit-ui-router/latest" target="_blank" class="badge"><img alt="GitHub Release" src="https://img.shields.io/github/v/release/simshanith/lit-ui-router?filter=lit-ui-router@*&color=blue" /></a>
</p>

[`lit-ui-router`](https://npmx.dev/package/lit-ui-router) is a
[UI-Router](https://ui-router.github.io/) implementation for
[Lit](https://lit.dev/): `@uirouter/core` with Lit view handling, the
`<ui-router>` and `<ui-view>` elements, and directives and controllers for
links and router state. The [companion packages](/packages/) build on it.

## Installation

```bash
npm install lit-ui-router lit @uirouter/core
```

Or, if you want tree-shaking with a modern bundler, add
[`ui-router-runtime`](/packages/ui-router-runtime) and build
the router from the [runtime entry](#quick-start-on-the-runtime-entry):

```bash
npm install lit-ui-router lit @uirouter/core ui-router-runtime
```

`@uirouter/core` is in that line because `lit-ui-router` declares it as a
required peer, for the root entry, and `ui-router-runtime` as an optional one;
an app on the runtime entry imports no `@uirouter/core` and bundles none of it.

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
      <nav>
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

`rules.initial({ state: 'home' })` lands on the state with no params; a landing
state that reads the query needs the function form — see
[Unmatched URLs](/guides/unmatched-urls#a-landing-state-that-reads-the-query).

### Quick start on the runtime entry

`lit-ui-router/runtime` is the entry to pick if you want tree-shaking with a
modern bundler. It has the same elements, directives, and controllers, on
[`ui-router-runtime`](/packages/ui-router-runtime): a modern,
modular re-imagining of `@uirouter/core` with a core-compatible API. The runtime
is directly inspired by core and differential-tested against it: the
`*.differential.test.ts` files in [its test suite](https://github.com/simshanith/lit-ui-router/tree/main/packages/ui-router-runtime/test)
run the same scenarios on `@uirouter/core` and on the runtime and compare the
results: scenarios ported from core's own specs, which run on the runtime's
compat entry, and seeded fuzzing of transitions and URLs. Where it differs from
core, `ui-router-runtime`'s page says so, section by section, and lists what it
doesn't support yet; [Entry Points](#entry-points) links the lists.

Extracted from the server-side route matcher `ui-router-server` for apps that do not use every subsystem, `ui-router-runtime` proved out on this project's own apps first, as the repo's runtime integrations do. Recent releases have narrowed what it does not support yet; the remaining gaps are tracked, and [`ui-router-runtime`'s page](/packages/ui-router-runtime) lists them.

`UIRouterLit` from this entry installs only the views plugin. The app adds a
location plugin and `urlRulesPlugin`, plus `resolvesPlugin` and `lazyLoadPlugin`
when its states use them, so the bundle holds only the machinery the app
installs:

```ts check
import { html, render } from 'lit';
import { hashHistoryLocationPlugin } from 'ui-router-runtime/location/hash-history';
import {
  hashNavigationLocationPlugin,
  type HashNavigationLocationOptions,
} from 'ui-router-runtime/location/hash-navigation';
import { urlRulesPlugin } from 'ui-router-runtime/url-rules';
import {
  UIRouterLit,
  uiSref,
  uiSrefActive,
  type LitStateDeclaration,
} from 'lit-ui-router/runtime';

// 1. Define states
const helloState: LitStateDeclaration = {
  name: 'hello',
  url: '/hello',
  component: () => html`<h3>Hello World!</h3>`,
};

const aboutState: LitStateDeclaration = {
  name: 'about',
  url: '/about',
  component: () => html`<h3>About</h3>`,
};

// 2. Create router and add a location plugin:
// hash urls on the Navigation API, or on the History API where it is missing
const router = new UIRouterLit();
router.plugin(hashNavigationLocationPlugin, {
  fallback: hashHistoryLocationPlugin,
} satisfies HashNavigationLocationOptions);

// 3. Add url rules: they compile state urls and sync them with the location
router.plugin(urlRulesPlugin);

// 4. Register states and start
router.stateRegistry.register(helloState);
router.stateRegistry.register(aboutState);
router.urlService?.rules?.initial({ state: 'hello' });
router.start();

// 5. Render your app
render(
  html`
    <ui-router .uiRouter=${router}>
      <nav aria-label="Hello World">
        <a ${uiSrefActive({})} ${uiSref('hello')}>Hello</a>
        <a ${uiSrefActive({})} ${uiSref('about')}>About</a>
      </nav>
      <ui-view></ui-view>
    </ui-router>
  `,
  document.getElementById('root')!,
);
```

That is the router setup of the
[`helloworld-runtime`](https://github.com/simshanith/lit-ui-router/tree/main/examples/helloworld-runtime)
example. Its production JavaScript is 104,746 bytes, 35,046 gzipped, against
143,134 bytes, 42,668 gzipped, for
[`helloworld`](https://github.com/simshanith/lit-ui-router/tree/main/examples/helloworld)
on the root entry: 26.8% less raw and 17.9% less gzipped. Both bundles include
`lit` and each app's own code. They were measured with `lit-ui-router` 1.29.0 and
`ui-router-runtime` 0.8.0, and the example's README has the
[measurement](https://github.com/simshanith/lit-ui-router/blob/main/examples/helloworld-runtime/README.md#bundle-size).

The entry is experimental: a minor release can break it, and the release note
names the entry.

The concepts carry over one to one. What you learn from the
[tutorial](/tutorial/helloworld), the
[guides](/guides/), and
[`@uirouter/core`'s own docs](https://ui-router.github.io/core/docs/latest/)
applies on either entry; the runtime is finer grained, because the app installs
the plugins it uses.

[The experimental runtime entry](#the-experimental-runtime-entry) is the full
reference: typing the router by its plugins, so `urlService` needs no `?.`, the
tag map for typed elements, and resolves and lazy loading.

## Entry Points

The root entry runs on `@uirouter/core`, and the runtime entry on
`ui-router-runtime`. Core is the default and the primary reference; pick the
runtime entry if you want tree-shaking with a modern bundler.

| Entry                 | Core: `lit-ui-router`                                                                                                                                                                         | Runtime: `lit-ui-router/runtime`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Installed by default  | `@uirouter/core`'s whole router: URL rules, resolves, lazy loading, views, and trace are built in.                                                                                            | The views plugin only, on `ui-router-runtime`'s headless router, which holds the state tree, the transition pipeline, and `StateService`.                                                                                                                                                                                                                                                                                                                                                                                                   |
| The app adds          | A location plugin.                                                                                                                                                                            | A location plugin and `urlRulesPlugin`, plus `resolvesPlugin` and `lazyLoadPlugin` when states use them. A state that declares `resolve` without `resolvesPlugin` throws when it registers, as does a future state (`name.**`) or one that declares `lazyLoad` without `lazyLoadPlugin`.                                                                                                                                                                                                                                                    |
| Bundle size           | 143,134 bytes, 42,668 gzipped, for the `helloworld` example's production JavaScript, `lit` included.                                                                                          | 104,746 bytes, 35,046 gzipped, for `helloworld-runtime`: 26.8% less raw and 17.9% less gzipped. See the [measurement](https://github.com/simshanith/lit-ui-router/blob/main/examples/helloworld-runtime/README.md#bundle-size).                                                                                                                                                                                                                                                                                                             |
| Stability             | A break bumps the major, and a narrowed peer range ships in a minor, under the [release rules](https://github.com/simshanith/lit-ui-router/blob/main/docs/RELEASE.md#choosing-the-increment). | Experimental: under the same rules, a minor release can break it, and the release note names the entry. `ui-router-runtime` is a 0.x package, where a minor release can break too.                                                                                                                                                                                                                                                                                                                                                          |
| Divergences from core | None: the router is `@uirouter/core`'s.                                                                                                                                                       | Listed on [`ui-router-runtime`'s page](/packages/ui-router-runtime): what throws today, in its opening, then each section's list of where it differs from core, such as [Location services and core](/packages/ui-router-runtime#location-services-and-core), [Views](/packages/ui-router-runtime#views), [Resolves](/packages/ui-router-runtime#resolves), and [Trace](/packages/ui-router-runtime#trace), and the core members its classes leave out, under [Core members on compat](/packages/ui-router-runtime#core-members-on-compat). |
| Runs in production    | The docs site's release pages, server-rendered on `lit-ui-router/pure`, and its [sample apps](/sample-app).                                                                                   | [The Altitude Atlas](https://atlas.lit-ui-router.dev), built on `lit-ui-router/runtime/pure`.                                                                                                                                                                                                                                                                                                                                                                                                                                               |

The full list of entries:

| Import                                             | Effect                                                                                                                                                                                                             |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `import { ... } from 'lit-ui-router'`              | The router, the elements, the directives and the controllers. Any value import registers the `<ui-router>`/`<ui-view>` custom elements as a side effect.                                                           |
| `import { ... } from 'lit-ui-router/pure'`         | The same API — element classes included — with no registration and no `HTMLElementTagNameMap` globals.                                                                                                             |
| `import { ... } from 'lit-ui-router/runtime'`      | Experimental entry backed by `ui-router-runtime` instead of `@uirouter/core`, registering `<ui-router>`/`<ui-view>`. See [below](#the-experimental-runtime-entry).                                                 |
| `import { ... } from 'lit-ui-router/runtime/pure'` | The `lit-ui-router/runtime` API with no registration.                                                                                                                                                              |
| `import 'lit-ui-router/runtime/tag-map'`           | An empty module carrying `HTMLElementTagNameMap` entries for `<ui-router>`/`<ui-view>` typed for `lit-ui-router/runtime`. See [below](#the-experimental-runtime-entry).                                            |
| `import 'lit-ui-router/register'`                  | Registration only: defines `<ui-router>`/`<ui-view>` and carries their `HTMLElementTagNameMap` entries.                                                                                                            |
| `import 'lit-ui-router/ui-view.register'`          | Single-element registration: defines just that element with its tag-map entry (`ui-router.register` ditto).                                                                                                        |
| `import { ... } from 'lit-ui-router/context'`      | The only home of the `context-request` key, event and request helper, and of the tree-less router hand-off — nothing from `lit` — see [Reactive Components](/guides/reactive-components#router-discovery).         |
| `import { ... } from 'lit-ui-router/view'`         | `<ui-view>`, `<ui-router>` and what renders a routed view, with no router and no registration, for `lit-ui-router-ssr` and other renderers. See [below](#the-view-entry).                                          |
| `lit-ui-router/custom-elements.json`               | The [Custom Elements Manifest](https://custom-elements-manifest.open-wc.org/) for `<ui-router>` and `<ui-view>`, also named by the `customElements` field. Bundlers load it as a URL or JSON, e.g. `?url` in Vite. |
| `import type { ... } from 'lit-ui-router'`         | Types are erased at compile time — always free, from any entry.                                                                                                                                                    |

These entries are the supported import paths. Deep `lit-ui-router/dist/...` paths still resolve, but they are unsupported and 2.0 removes them.

The root entry is exactly `pure` + `register`: reach for `lit-ui-router/pure`
when you need the APIs (or the element classes themselves, e.g. for scoped
registries or custom tag names) without touching the global registry, and pair
it with `lit-ui-router/register` — or a single `*.register` entry — to opt
into registration explicitly. An app using
[`UiViewController`](/guides/ui-view-controller#elements-free-setup-with-lit-ui-router-pure)
with an explicit `router` option can import from `lit-ui-router/pure` alone and
omit both custom elements.

### The experimental runtime entry

`lit-ui-router/runtime` runs the same elements, directives, and controllers on
[`ui-router-runtime`](/packages/ui-router-runtime) instead of `@uirouter/core`.
Its JS and `.d.ts` import no `@uirouter/core`.
[Installation](#installation) has the install line, and
[Quick start on the runtime entry](#quick-start-on-the-runtime-entry) a browser
app. A router can also run on a memory location:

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
- `UIRouterLitWith<typeof urlRulesPlugin>` types a `UIRouterLit` with those
  plugins' services present, so `router.urlService.rules` needs no `!` or `?.`.
  Build one with `withPlugins` from `ui-router-runtime/installed`.
- A state declares `resolve` once the router installs `resolvesPlugin` from
  `ui-router-runtime/resolves`, and a view's `resolves` then holds its
  resolved values, as on core. Without the plugin, a state that declares
  `resolve` throws when it registers, and a view's `resolves` holds only
  `$transition$`. Future states (`name.**`) and `lazyLoad` need
  `lazyLoadPlugin` from `ui-router-runtime/lazy-load` in the same way.
- The entry declares no `HTMLElementTagNameMap` entries: they would clash with
  the root entry's in a program that loads both. Opt in with
  `lit-ui-router/runtime/tag-map`, below.
- Its surface may change in a minor release while it is experimental.

Import `lit-ui-router/runtime/tag-map` once for typed `<ui-router>` and
`<ui-view>` elements: it adds both tags to `HTMLElementTagNameMap` with this
entry's element classes, so templates and DOM queries see the runtime
`uiRouter`. Its module is empty at runtime.

```ts
import 'lit-ui-router/runtime/tag-map';
import { UIRouterLit } from 'lit-ui-router/runtime';

const view = document.createElement('ui-view');
view.uiRouter = new UIRouterLit();
```

The tag map also fills in `RouterContextTypes` from `lit-ui-router/context`, an empty
interface that decides which router the context entry's types carry. Empty, they
carry the root entry's `UIRouterLit`; filled in, `routerContext`,
`requestRouter`, and `provideRouter` carry the runtime's, and `withRouterSync`
takes the router a view is handed. The key is the same one at runtime either
way. Importing `lit-ui-router/runtime` alone doesn't change these types; the tag
map does. Only this tag map fills the interface in, so the runtime's router wins
in a program that loads both entries, whichever comes first, even when a
dependency is what loads the tag map.

To have those types carry your own plugins' services, narrow `router` to your
router's type:

```ts
import { requestRouter } from 'lit-ui-router/context';
import type { UIRouterLitWith } from 'lit-ui-router/runtime';
import type {} from 'lit-ui-router/runtime/tag-map';
import type { urlRulesPlugin } from 'ui-router-runtime/url-rules';

declare module 'lit-ui-router/context' {
  interface RouterContextTypes {
    router: UIRouterLitWith<typeof urlRulesPlugin>;
  }
}

requestRouter(document.body)?.urlService.rules.otherwise('/home');
```

If your `router` isn't assignable to the runtime's `UIRouterLit`, TypeScript
reports TS2430 inside `context.d.ts`, where `skipLibCheck: true` hides it. Check
it once in your app, so the mistake fails in your own file, with TS1360:

```ts
import type { ContextRouter } from 'lit-ui-router/context';
import type { UIRouterLit } from 'lit-ui-router/runtime';

true satisfies ContextRouter extends UIRouterLit ? true : false;
```

That line also fails when nothing loads the tag map.

Set `router` in an app only, never in a library you publish. When two libraries
set different types, the first one TypeScript reads wins, and `skipLibCheck: true`
hides the TS2717. An app read after such a library gets TS2717 on its own
`router`, and can't override the library's.

#### One router per TypeScript program

The tag map types the router for the whole program, not only for the file that
imports it. So pick one router per program, which means per tsconfig: core's or
the runtime's. Nothing we publish loads the tag map for you; your own import
does, or a third-party dependency's. Only the types are at stake: what runs is
the same either way.

In a program that loads the tag map, a `@uirouter/core` router no longer fits
`<ui-view>` or `<ui-router>`, whichever entry their classes come from:

```text
error TS2739: Type 'import("lit-ui-router/dist/core").UIRouterLit' is missing the following properties from type 'import("lit-ui-router/dist/runtime-core").UIRouterLit': ...
```

A subclass that redeclares `uiRouter` as core's `UIRouterLit` gets TS2416 for
the same reason. Fix it on the side the program belongs to:

- In a core program, stop loading the tag map.
- In a runtime program, build the router from `lit-ui-router/runtime`, and type
  a `uiRouter` you declare as `ContextRouter` from `lit-ui-router/context`.

Two setups tend to mix the two:

- You're moving an app from core to the runtime piece by piece. Switch a whole
  program at a time: its router, its imports, and the tag map together.
- Tests in a runtime app build a core router from `lit-ui-router/pure`. Build
  the runtime's router there instead, or give those tests a tsconfig of their
  own that loads no tag map.

Don't load the tag map in a program that also loads the root entry's tag map, from
`lit-ui-router`, `lit-ui-router/register` or a `*.register` entry. Both declare
the same tags with different types: with `skipLibCheck: false`, TypeScript
reports TS2717; with `skipLibCheck: true`, it reports nothing and the first
declaration it reads wins.

No `lit-ui-router-ssr` entry loads either tag map, `lit-ui-router-ssr/vite`
included, so the tag types come from your app's own imports. A runtime app
imports `lit-ui-router/runtime/tag-map`. A core app that imports
`lit-ui-router` has them already, and one that imports only
`lit-ui-router/pure` adds `import type {} from 'lit-ui-router/register'`. See
[Tag types](/packages/lit-ui-router-ssr#tag-types) in `lit-ui-router-ssr`.

To check that you're not loading both, assert `RuntimeTagMapCheck` once in
your app:

```ts
import type { RuntimeTagMapCheck } from 'lit-ui-router/runtime/tag-map';

true satisfies RuntimeTagMapCheck;
```

When the root entry's tag map is read first, from your code or a dependency's,
that line fails with TS1360, even under `skipLibCheck: true`. When the runtime
tag map is read first, the check passes: only code typed against the root
entry, such as a dependency, sees the wrong types there, and only
`skipLibCheck: false` reports it, as TS2717.

To keep your own imports off the root entry, ban it with
`no-restricted-imports`. The rule catches direct imports only;
`RuntimeTagMapCheck` also catches one a dependency brings in. In ESLint's
`eslint.config.js`:

```ts check
const message = 'Runtime apps use lit-ui-router/runtime and its tag map.';

export default [
  {
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            { name: 'lit-ui-router', message },
            { name: 'lit-ui-router/pure', message },
            { name: 'lit-ui-router/register', message },
          ],
          patterns: [
            {
              group: ['lit-ui-router/*.register'],
              message,
            },
          ],
        },
      ],
    },
  },
];
```

`lit-ui-router/pure` is on the list though it loads no tag map: its
`UIRouterLit` is the core router, which the elements no longer take. Import
from `lit-ui-router/runtime/pure` instead, which has the same elements,
directives, and controllers typed for the runtime. Where a folder really is a
core program, with a tsconfig of its own, turn the rule off for it in a later
config object with `files`.

oxlint takes the same `no-restricted-imports` options under `rules` in
`.oxlintrc.json`.

### The view entry

`lit-ui-router/view` holds `<ui-view>`, `<ui-router>`, and what renders a routed
view, without a router. Importing it defines no element and creates no router,
and its JS imports neither `@uirouter/core` nor `ui-router-runtime`, so one
renderer serves apps on either. It is meant for `lit-ui-router-ssr` and other
renderers; an app takes the elements from the entry its router comes from.

```ts check
import { UiView } from 'lit-ui-router/view';

// A <ui-view> under a tag of your own.
class AppView extends UiView {}

customElements.define('app-view', AppView);
```

- `UiView`, `UIRouterLitElement`, `LitViewConfig` and `isRoutedLitElement` are
  the same objects `lit-ui-router/pure` and `lit-ui-router/runtime/pure` export,
  so `instanceof` holds across the entries. `UIRouterLitElement` creates a
  placeholder router only once an entry that has a router is loaded.
  Until it has a router, a connected `<ui-router>` holds each `subscribe` request
  for one, and answers when the app assigns it. A request that does not subscribe
  passes on to a provider further out.
- `routedViewTemplateFor` and the types `ViewRouter`, `ViewComponent`,
  `ViewClass` and `ViewTemplate` are experimental, for `lit-ui-router-ssr` and
  other renderers. The signature is stable. The rendered output is internal: it
  follows the markup `<ui-view>` and `lit-ui-router-ssr` share, and can change in
  any release.
- Reach the `LitViewConfig` type through `instanceof`, and hold on to what that
  narrows to. Neither router's plain `ViewConfig` nor the `LitViewConfig` type of
  `lit-ui-router/pure` or `lit-ui-router/runtime/pure` is assignable to it, though
  the class is the same object. See the example below.
- `ViewClass` and `ViewTemplate` are opaque handles to pass on: the types don't
  let you construct the one or call the other.
- `adoptServedElement`, `routedElementOf` and `isRoutedClassRenderer` are
  plumbing shared with `lit-ui-router-ssr`, not a supported import.
- `uiRouter` on both elements has `lit-ui-router/context`'s `ContextRouter` type,
  from every entry: see
  [One router per TypeScript program](#one-router-per-typescript-program).
- Its declarations name `@uirouter/core` types. In a program without
  `@uirouter/core` installed, they check only with `skipLibCheck: true`.

The narrowed config has the router's own `path` and the view's `component`:

```ts check
import type { ViewConfig } from '@uirouter/core';
import { LitViewConfig } from 'lit-ui-router/view';

class DrawnView {
  config?: ViewConfig & LitViewConfig;

  take(config: ViewConfig): void {
    if (config instanceof LitViewConfig) this.config = config;
  }
}
```

## Development and Production Builds

Every entry point above publishes twice: `dist/development/*.js` alongside
`dist/*.js`, picked by the `development` export condition, which bundlers
resolve automatically. Nothing to configure.

The development build carries seven console warnings — `uiSref` writing an
inert `href`, `uiSrefActive` taking over an `aria-current` it did not set,
any binding finding no `<ui-router>` ancestor, swapping `uiRouter` on a
`<ui-router>` after its first update, a view component class extending a
different copy of `LitElement`, a `uiSref` whose module graph holds no router
entry, and a router whose views get no resolves, because it is hand-wired with
no builder or lost its `resolvesPlugin`. Each but the last two is gated on lit's
own development build as well, and none of them, message text included, is
present in a production bundle. See
[Development and Production Builds](/guides/development-builds) for what each
warning means and how the split is verified.

## Component Styles

lit-ui-router supports multiple ways to define route components:

**Inline Template Function** (simplest)

```ts
{ name: 'home', url: '/', component: () => html`<h1>Home</h1>` }
```

**Template with Route Parameters**

```ts
{
  name: 'user',
  url: '/user/:id',
  component: (props) => html`<h1>User ${props?.transition?.params().id}</h1>`
}
```

**Template with Resolved Data**

```ts
{
  name: 'users',
  url: '/users',
  component: (props) => html`
    <ul>${props?.resolves?.users?.map(u => html`<li>${u.name}</li>`)}</ul>
  `,
  resolve: [{ token: 'users', resolveFn: () => fetchUsers() }]
}
```

**LitElement Class** (for complex components with lifecycle/state)

```ts
{ name: 'dashboard', url: '/dashboard', component: DashboardElement }
```

| Style                      | Best For                                       |
| -------------------------- | ---------------------------------------------- |
| `` () => html`...` ``      | Simple static views                            |
| `` (props) => html`...` `` | Views needing params or resolves               |
| `MyElement`                | Complex views with lifecycle, state, or styles |

[Routed Components](/guides/routed-components) covers reading params and
typing a state's resolves.

## Controller-Style Outlet

`<ui-view>` is the recommended way to render routed views. For an app moving
to or from `@lit-labs/router`, whose `Routes.outlet()` idiom it mirrors, or for
an elements-free bundle via `lit-ui-router/pure`,
[`UiViewController`](/reference/lit-ui-router/controllers/UiViewController)
renders a single routed view directly in a `LitElement` host's template:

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
[UiViewController Outlet guide](/guides/ui-view-controller) for constraints,
elements-free bundling, and differences from `<ui-view>`.

## Reacting to Transitions

Any element (routed or not) can stay synchronized with the router using the
[`TransitionController`](/reference/lit-ui-router/controllers/TransitionController)
reactive controller. It registers transition hooks when the host connects,
calls `host.requestUpdate()` on matching transitions, and deregisters
everything when the host disconnects — no manual `requestUpdate()` plumbing or
leaked hooks.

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

See [Reactive Components](/guides/reactive-components).

## Navigation Links

`uiSref` and `uiSrefActive` bind a link from the element; `srefHref`,
`srefActiveClass` and `srefAriaCurrent` bind the same link from inside the
attribute it writes.

- **[`uiSref`](/reference/lit-ui-router/directives/uiSref)** - Creates navigation links to states
- **[`uiSrefActive`](/reference/lit-ui-router/directives/uiSrefActive)** - Adds CSS classes when linked state is active, and sets `aria-current` on active links
- **[`srefHref`](/reference/lit-ui-router/directives/srefHref)** - `uiSref` bound in the `href` attribute
- **[`srefActiveClass`](/reference/lit-ui-router/directives/srefActiveClass)** - `uiSrefActive`'s classes, bound in the `class` attribute
- **[`srefAriaCurrent`](/reference/lit-ui-router/directives/srefAriaCurrent)** - `uiSrefActive`'s `aria-current`, bound in the attribute

### Attribute-part forms

`uiSref` and `uiSrefActive` are element parts: they sit on the element and
write to it from the outside, so a reader that is not a live browser — a
server renderer, an accessibility linter — sees an `<a>` with no `href`.
The `sref*` directives do the same jobs from inside the attribute they
affect, so the template says what the browser will show. A linter reads that,
and so does a server render given a router — see
[Server-Side Routing](/guides/server-route-matching#the-router-on-the-server):

```html
<a href=${srefHref('users')}
   class="nav-link ${srefActiveClass({ state: 'users', activeClasses: ['active'] })}"
   aria-current=${srefAriaCurrent({ state: 'users' })}>Users</a>
<!-- while at `users`:        <a href="/users" class="nav-link active" aria-current="page"> -->
<!-- while at `users.detail`: <a href="/users" class="nav-link active"> -->
```

- `srefHref` takes `uiSref`'s arguments and does everything `uiSref` does —
  the click navigates, and an enclosing `uiSrefActive` still tracks it. There
  is no `assignHref`: the attribute is the binding. Use one form or the other
  on an element, not both.
- `srefActiveClass` follows lit's
  [`classMap`](https://lit.dev/docs/templates/directives/#classmap): bind it in
  `class`, alone or beside static classes, and it toggles only the classes it
  names. It cannot share the attribute with `classMap` itself, so pass those
  classes as `classes: { 'nav-link': true, disabled: locked }`. Leave
  `state` out on a wrapper to watch the `srefHref` links inside it, as
  `uiSrefActive` does.
- `srefAriaCurrent` is the one piece a `class` binding cannot reach, so it is
  its own directive. Binding the attribute is the opt-in: it writes `'page'`
  while the exact state is active and removes the attribute otherwise, on any
  element, with none of `uiSrefActive`'s link detection or takeover rules.
  `value` picks another token or `{ exact, active }` for ancestors.

### Composing with `classMap`

A `class` attribute holds one toggling directive, so `srefActiveClass` and
`classMap` cannot share it. When a component wants both — the active flag
next to its own bindings —
[`SrefStatusController`](/reference/lit-ui-router/controllers/SrefStatusController) hands
the status to the host instead of writing an attribute, and the template
composes it freely:

```ts
@property({ type: Boolean }) locked = false;
private users = new SrefStatusController(this, { state: 'users' });
// class=${classMap({ 'nav-link': true, active: this.users.active, disabled: this.locked })}
// aria-current=${this.users.ariaCurrent()}
```

See [Reactive Components](/guides/reactive-components#active-link-status).

### Accessible active links

`uiSrefActive` conveys active state to assistive technology as well as to CSS. On a
link element (`<a>`, `<area>`, or anything with `role="link"`) it sets
`aria-current="page"` while the **exact** linked state is active, and removes the
attribute when it is not — so the nav above needs no extra markup:

```html
<a ${uiSref('users')} ${uiSrefActive({ activeClasses: ['active'] })}>Users</a>
<!-- while at `users`:            <a href="/users" class="active" aria-current="page"> -->
<!-- while at `users.detail`:     <a href="/users" class="active"> -->
```

`aria-current="page"` is applied on exact match only, deliberately: an ancestor
state being active means the link points at a section containing the current page,
not at the current page itself, and a nav in which several ancestor links all claim
`aria-current="page"` is worse for a screen reader user than one with none.

Three knobs, via `ariaCurrentValue`:

- **Another token** — `'page'` (default), `'step'`, `'location'`, `'date'`,
  `'time'`, or `'true'`. Passing a value explicitly also opts **non-link** elements
  in, which is otherwise off; `aria-current` on a wrapping `<li>` or `<tr>` is valid
  ARIA but rarely what an author means, so wrappers stay silent unless asked.

  ```html
  <li ${uiSrefActive({ activeClasses: ['active'] })}>
    <!-- classes on the wrapper, aria-current on the link -->
    <a ${uiSref('users')} ${uiSrefActive({})}>Users</a>
  </li>

  <!-- an explicit value opts a non-link element in; 'auto' keeps href off it -->
  <tr ${uiSref('.message', { messageId }, { assignHref: 'auto' })}
      ${uiSrefActive({ activeClasses: ['active'], ariaCurrentValue: 'true' })}></tr>
  ```

- **`false`** — leave `aria-current` alone entirely; the directive will neither set
  nor remove it. This is the opt-out to reach for when the application manages
  `aria-current` itself: a value written in the template survives untouched, in
  every routing state.

  ```html
  <a ${uiSref('home')} ${uiSrefActive({ activeClasses: ['active'], ariaCurrentValue: false })}>Home</a>
  ```

- **`{ exact, active }`** — mark ancestors too, which is otherwise off. `active`
  applies while a child state is active and this one is not the exact match;
  `'location'` is the ARIA token meant for exactly that.

  ```html
  <a ${uiSref('users')}
     ${uiSrefActive({
       activeClasses: ['active'],
       ariaCurrentValue: { exact: 'page', active: 'location' },
     })}>Users</a>
  <!-- while at `users`:        aria-current="page"     -->
  <!-- while at `users.detail`: aria-current="location" -->
  ```

  Note this pair does **not** combine the way `activeClasses` and `exactClasses`
  do. Both class sets land in `class` on an exactly-active link, because an exact
  match is also an active one. `aria-current` is a single attribute with a single
  value, so the two are branches of one decision: an exactly-active element takes
  `exact` and never falls through to `active`. Each key keeps its own default when
  omitted, so `{ active: 'location' }` alone still defaults `exact` to `'page'` on
  links — write `{ exact: false, active: 'location' }` to mark only ancestors.

The directive only removes an `aria-current` it wrote itself. A value authored in the
template is therefore left alone — but only until the directive first writes one of its
own, after which it owns the attribute and will clear it on the next inactive render.
`ariaCurrentValue: false` is the way to keep a template-authored value for good, since
the directive then never writes and never takes ownership.

## Router and Views

### Router

[`UIRouterLit`](/reference/lit-ui-router/core/UIRouterLit) is the main router class. It extends `@uirouter/core`'s UIRouter with Lit-specific view handling.

[`viewRendered(router, transition?)`](/reference/lit-ui-router/core/viewRendered) resolves once every `<ui-view>` and `UiViewController` registered with the router, and the element each one rendered, has completed its update for the transition. It waits on `updateComplete`, never on a frame — see [Component Lifecycle](/guides/component-lifecycle#after-the-transition-waiting-for-the-view-to-render).

### Elements

- [**`<ui-router>`**](/reference/lit-ui-router/components/UIRouterLitElement) - Root component that provides router context to descendants
- [**`<ui-view>`**](/reference/lit-ui-router/components/UiView) - Viewport that renders the component for the current state

### Lifecycle Hooks

Routed components can implement these interfaces to respond to routing events;
[Component Lifecycle Hooks](/guides/component-lifecycle) covers both:

- **[`UiOnExit`](/reference/lit-ui-router/hooks/UiOnExit)** - Called before navigating away (can cancel navigation)
- **[`UiOnParamsChanged`](/reference/lit-ui-router/hooks/UiOnParamsChanged)** - Called when route parameters change

### Injected Props

Routed components receive [`UIViewInjectedProps`](/reference/lit-ui-router/types/UIViewInjectedProps) with:

- `router` - The UIRouter instance
- `transition` - The current transition
- `resolves` - Resolved data from state declarations

[Routed Components](/guides/routed-components) covers what a routed component
reads from them.

## Releases

<ReleaseDiffPicker name="lit-ui-router" />

## Further reading

- [API reference](/reference/lit-ui-router/)
- [Custom elements](/reference/lit-ui-router/elements) — `<ui-router>` and `<ui-view>` as `lit-ui-router/custom-elements.json` records them
- [Releases](/releases/lit-ui-router/){target="_self"} — every version, newest first, with its release notes
- [Tutorial](/tutorial/helloworld)
- [Location Plugins](/guides/location-plugins) — hash, pushState and Navigation API URLs
- [Server-Side Routing](/guides/server-route-matching#the-router-on-the-server) — the router hand-off in `lit-ui-router/context`
- [Companion packages](/packages/)
- [@uirouter/core docs](https://ui-router.github.io/core/docs/latest/)
