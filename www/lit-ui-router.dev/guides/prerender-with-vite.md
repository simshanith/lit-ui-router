---
title: Prerender with Vite
description: Emit one HTML page per route, a 404.html, and a _redirects file from vite build, decided by the route table the app runs
type: guide
topic: server
---

# Prerender with Vite

One plugin option and one script turn `vite build` into a static site
generator (SSG) that writes one HTML page per route, a `404.html`, and a
`_redirects` file for the host. The
same route table the app runs decides which path gets which, so a static host
answers a deep link, a redirect, and a typo the way the
[server](/guides/server-route-matching) would.

The example below is the Hello Solar System rung built this way: its pages,
404 page, and redirect come from `vite build`, and the client adopts the
served page on boot.

<LiveExample name="hellosolarsystem-ssr" />

Three terms carry the rest of this page:

- The **route table** is the `mounts` object
  [`ui-router-server`](/packages/ui-router-server#quick-start) compiles. Each key is a
  mount, the URL prefix an app is served under (`/` here), and holds that
  app's route names and URLs as plain data, with no components, so
  `vite.config.ts` and a server can import it.
- A **verdict** is the route table's answer for one path: a page, a redirect,
  or no route at all.
- The **prerender script** is the module the plugin runs after the client
  build. It returns the options for the render, and the plugin's side calls
  `prerender()` with them.

## The two files

The app below keeps its route table in `src/routes.ts`: a `home` state at
`/`, `about` at `/about`, `legacy` at `/legacy` redirecting to `about`, and a
URL-less `notFound` state that the mount's `otherwise` rule sends every
unmatched path to. Its `src/app.ts` holds the Lit side: `states`, the same
names and URLs with their components, and `page(router)`, the template
`src/main.ts` renders in the browser. That template's `<ui-view>` holds
[`uiViewSlot()`](/packages/lit-ui-router-ssr#the-hydration-model) from
`lit-ui-router-ssr/client`, the hole the server render fills with the routed
view.

`vite.config.ts` adds one option to
[`serverRouterPlugin`](/reference/lit-ui-router-ssr/vite/functions/serverRouterPlugin)
from `lit-ui-router-ssr/vite`:

```ts
import { serverRouterPlugin } from 'lit-ui-router-ssr/vite';
import { createServerRouter } from 'ui-router-server';
import { defineConfig } from 'vite';

import { mounts } from './src/routes.ts';

export default defineConfig({
  plugins: [
    serverRouterPlugin(createServerRouter({ mounts }), {
      prerender: './src/prerender.ts',
    }),
  ],
});
```

`prerender` names the prerender script, resolved against Vite's root. The
plugin is `ui-router-server/vite`'s, set up for Lit: before the script it
loads `@lit-labs/ssr`'s DOM shim, then
[`lit-ui-router-ssr/register`](/packages/lit-ui-router-ssr#a-prerendered-app), which
defines the elements in the registry the shim installed. Modules of your own
to load before the script go in `prerender: { entry, preload: [...] }`, and
load after those two; a module listed twice loads once. To use another DOM,
list its setup modules in the plugin's `shim` option, which replaces
`@lit-labs/ssr`'s shim; `shim: []` installs none.

`src/prerender.ts` is the prerender script, and it imports everything
statically. Its default export comes from
[`definePrerender`](/reference/lit-ui-router-ssr/vite/functions/definePrerender),
whose callback receives `site` and returns the options for
[`lit-ui-router-ssr`'s `prerender()`](/reference/lit-ui-router-ssr/index/functions/prerender):

- `site.outDir`: Vite's output directory, absolute.
- `site.base`: Vite's resolved `base`, the URL path `outDir` is served at.
- `site.shellHtml`: the built `index.html`, as a string.
- `site.write`: writes a file, creating its directory.

```ts
import { UIRouterLit } from 'lit-ui-router/pure';
import { definePrerender } from 'lit-ui-router-ssr/vite';
import { installServerLocation } from 'ui-router-server/location';

import { page, states } from './app.ts';
import { mounts } from './routes.ts';

const router = installServerLocation(new UIRouterLit());
for (const state of states) router.stateRegistry.register(state);
router.urlService.rules.otherwise({ state: 'notFound' });

export default definePrerender(() => ({
  mounts,
  router,
  paths: ['/', '/about', '/legacy'],
  template: page,
}));
```

`definePrerender` spreads `site` under the options and calls `prerender()`,
so an option the script returns, such as `outDir` or `base`, wins over the
build's.

`paths` lists every path to visit. `prerender()` moves the router to each path,
`template` returns the page's template for it, and `definePrerender` puts the rendered body
into the built `index.html` in place of the `<!--app-->` marker in the app's container:

```html
<div id="app"><!--app--></div>
```

A shell without the marker fails the build with an error that names it. To
fill another marker, or to build the page some other way, return a `document`
hook built from `site.shellHtml`; it wins over the default.

The shim must finish installing before anything defines an element, which
is why the plugin preloads it rather than the script importing it:
[`lit-ui-router-ssr`](/packages/lit-ui-router-ssr#a-prerendered-app) explains the order a
script that imports the shim itself has to follow. A page whose `<ui-view>`
leaves out `uiViewSlot()` renders that view empty, with no error.

## What `vite build` writes as an SSG

Next to Vite's own `assets/`, `dist/` gains:

- `index.html`: the `home` page, in place of the built shell.
- `about/index.html`: the `about` page.
- `404.html`: the `notFound` page, which a static host serves for any path
  with no file.
- `_redirects`: `/legacy /about 302`, plus the same line for `/legacy/`.

`/legacy` gets no page: its verdict is a redirect, so it becomes a line in
`_redirects`, the file Cloudflare Pages and Netlify read. Those hosts serve
`about/index.html` at `/about/`, so both the route table and the browser
router need to
[accept the trailing slash](/packages/lit-ui-router-ssr#static-hosts-add-a-trailing-slash).

## Serving under a base path

A site built with `vite build --base=/solar/` keeps its route table at `/`.
Vite's `base` is a prefix the host adds in front of the site, and
`ui-router-server` takes it off on the way in and puts it back on the way
out ([adapter options](/packages/ui-router-server#serving-under-a-base-path)). Three
places name it:

- `index.html` declares `<base href="%BASE_URL%">` in its `<head>`, which
  Vite fills in, so the browser router builds its hrefs under the base.
- The prerender script builds its router with the base, so the server render
  does too. `prerender()` throws when a page's router settles where its links
  don't reach the page: `baseHref()` plus the router's URL has to spell
  `site.base` plus the path.
- Nothing else: the plugin reads `base` from Vite's config.

A route table keyed by the base, such as `{ '/solar/': ... }`, declares it
instead: `createServerRouter({ base: '/solar/', mounts })`. The plugin then
sets Vite's `base` from the router, and the prerender script passes the same
keyed `mounts`, and its `paths` spell the base, as `/solar/about`. A table
at `/` lists them base-free, so its script builds the same at any base;
`pathsIncludeBase` overrides either default. Keying the table by the base
without declaring it fails the build and `vite preview` with a message naming
`createServerRouter({ base, mounts })`
([both forms](/packages/ui-router-server#serving-under-a-base-path)).

```ts
export default definePrerender((site) => {
  const router = installServerLocation(new UIRouterLit(), {
    baseHref: site.base,
  });
  for (const state of states) router.stateRegistry.register(state);
  router.urlService.rules.otherwise({ state: 'notFound' });

  return { mounts, router, paths, template: page };
});
```

The pages land in `dist/` as they do without a base, since `dist/` is what
the host serves at `/solar/`. `_redirects` carries the base:
`/solar/legacy /solar/about 302`. Lines in `extraRules` get no base.
A relative base (`./`) or a full-URL base fails the build.

`vite preview --base=/solar/` serves the build as the host would: `/solar/`
and `/solar/about` answer their pages, `/solar/legacy` answers 302 to
`/solar/about`, and a path outside `/solar/` gets Vite's own 404. `vite dev`
with the same `base` answers the same redirects and 404s.

## How it runs

Four parties share one `vite build`. Vite runs the client build and owns
`dist/`. `ui-router-server` owns the plugin and the verdicts, and never
imports Lit. `lit-ui-router-ssr` wraps that plugin with the Lit preloads and
owns the Lit render. Your app owns the route table, the paths, the router,
and the page. Everything after the plugin runs in a worker thread, the solid
outline, which ends once the result is back. The <span style="color: var(--vp-c-brand-1)">tinted</span> boxes are
lit-ui-router's part; the tinted files are the ones it adds to `dist/`.

<DiagramEmbed src="/diagrams/prerender-with-vite-build-flow.svg">

<!--@include: ../public/diagrams/prerender-with-vite-build-flow.svg-->

</DiagramEmbed>

`lit-ui-router-ssr`'s `prerender()` supplies the Lit render and hands the
rest to `ui-router-server`'s, which visits the paths, asks the route table
for each verdict, and writes the files. The diagrams below follow each step.

### What the plugin hands the script

The plugin runs once the client build has written `dist/`. It reads the
built `index.html` as `shellHtml` and starts a worker thread, which loads the
preloads, then the prerender script, and calls its default export with
`site`. That export, from `definePrerender`, hands `site` to your callback,
spreads it under the options the callback returns, and calls
`lit-ui-router-ssr`'s `prerender()`. The worker posts the result back to the
plugin: the pages, the `_redirects` lines, the warnings, and the delegated
paths. A non-empty `warnings` fails the build; otherwise the plugin logs a
summary line.

<DiagramEmbed src="/diagrams/prerender-with-vite-seq-1-site.svg">

<!--@include: ../public/diagrams/prerender-with-vite-seq-1-site.svg-->

</DiagramEmbed>

### A page

`/about` is the whole render path. The route table's verdict is a page, so
`ui-router-server` asks `lit-ui-router-ssr` to render it. It settles the router
on the path, your `template` returns the page's template, Lit renders
it to html, and `definePrerender`'s default `document` puts that body into
`shellHtml` in place of the marker. The finished document is written as `about/index.html`.

<DiagramEmbed src="/diagrams/prerender-with-vite-seq-2-page.svg">

<!--@include: ../public/diagrams/prerender-with-vite-seq-2-page.svg-->

</DiagramEmbed>

### A redirect

`/legacy` never reaches Lit. Its verdict is a redirect, so it becomes a line
in `_redirects`, plus the same line for `/legacy/`, and no page is written.

<DiagramEmbed src="/diagrams/prerender-with-vite-seq-3-redirect.svg">

<!--@include: ../public/diagrams/prerender-with-vite-seq-3-redirect.svg-->

</DiagramEmbed>

### The 404 page

After the listed paths, `ui-router-server` asks the route table about a path
no route claims under the mount. The `otherwise` rule answers with the
`notFound` page carrying status 404, which renders like any other page and
is written once, as `404.html`.

<DiagramEmbed src="/diagrams/prerender-with-vite-seq-4-not-found.svg">

<!--@include: ../public/diagrams/prerender-with-vite-seq-4-not-found.svg-->

</DiagramEmbed>

### A path with no route

A path in `paths` that matches no route, with no `otherwise` rule to fall
back on, gets no file and lands in `warnings`. The plugin turns that into an
error naming the path, and `vite build` fails.

<DiagramEmbed src="/diagrams/prerender-with-vite-seq-5-no-route.svg">

<!--@include: ../public/diagrams/prerender-with-vite-seq-5-no-route.svg-->

</DiagramEmbed>

## Details

**Loading the script.** The plugin runs after every other plugin has finished
the client build. It starts one
[`worker_thread`](https://nodejs.org/api/worker_threads.html) per build,
which loads the preloads and then the prerender script through Vite's
`ModuleRunner`. The app's own modules and virtual modules go through Vite, in
Vite's own process; every dependency loads from `node_modules` as it would
under `node src/prerender.ts`, with the same `--conditions`. The result comes
back to the plugin, and the thread ends with whatever the script and its
preloads installed: the DOM shim's globals, the elements they defined, any
loader hooks. Vite's own process never evaluates app code or sees those
globals, so a second build in the same process, as under `vite build --watch`
or a test runner, loads the app fresh. An error the script, a preload, or a
plugin throws fails the build with its own message.

**What the prerender script sees.** The script has a Vite environment of its
own, separate from the client build's. It is a server environment, and the
script and everything it imports load with these parts of the build's config:

- your plugins' `resolveId`, `load`, and `transform` hooks, so `virtual:*`
  modules work. `transform` hooks also run on the script itself;
- `resolve.alias`, `define`, `base`, the root, and the mode.

The build's other options don't carry over, such as `resolve.dedupe`,
`resolve.conditions`, `resolve.extensions`, `css`, `esbuild` or `oxc`,
`envDir`, `envPrefix`, `ssr.noExternal`, and the plugins in
`build.rollupOptions` or `build.rolldownOptions`. `logLevel` is always `warn`.

_Which plugins run._ Every plugin in `plugins` does, except:

- one with `apply: 'serve'`;
- one whose
  [`applyToEnvironment`](https://vite.dev/guide/api-environment-plugins#per-environment-plugins)
  leaves the script out. A plugin that applies to the client only never reaches
  the script, so a module only that plugin provides can't be imported there. A
  plugin for server code should match the environment's kind rather than the
  name `ssr`, which the script's environment doesn't have:

  ```ts
  applyToEnvironment: (environment) => environment.config.consumer === 'server';
  ```

- one with the same name as a plugin of Vite's own. That leaves out
  `@rollup/plugin-alias`, named `alias`, for which `resolve.alias` is the
  replacement, and on Vite 7 `@rollup/plugin-commonjs`, named `commonjs`. Names
  that only start with `vite:`, such as `vite:vue`, are fine.

_Plugin state._ The script loads after the client build has closed, and no
lifecycle hook runs for it. State a plugin sets in `configResolved` or
`buildStart` is there if the plugin ran in the client build and didn't clear it
in `buildEnd` or `closeBundle`. A plugin that applies to server environments
only has had `configResolved` but not `buildStart`, and one that
`applyToEnvironment` returns, as with `perEnvironmentPlugin`, has had neither.
Such a plugin should set up its state in `resolveId` or `load`, on first use.

_What hooks see._ The environment is a dev environment inside a build:
`this.environment.mode` is `'dev'`, `this.environment.config.command` is
`'serve'`, `this.meta.watchMode` is `true`, and `options.ssr` is `true`. A config
a plugin kept from `configResolved` still says `command: 'build'`.
`this.emitFile` and `this.getFileName` log a warning and emit nothing, and
another plugin can't read a plugin's `api`.

_CSS._ Importing a stylesheet, with or without `?inline`, fails the build with
`Cannot read properties of undefined (reading 'get')`. So does a Vue component
with a `<style>` block; one without styles loads. A `?url` import works, and so
does a Lit element whose styles are in a `css` template.

_With `builder` or `vite build --app`._ The script runs once, after the client
environment's build and before the `ssr` environment's. It uses the client
build's copies of your plugins, which can be separate instances from the ones
that build `ssr`.

**`vite preview`.** The plugin's middleware still answers redirects and paths
with no route, so `/legacy` answers 302. Every other path gets the file the
build wrote for it, `404.html` for a path the `otherwise` rule catches, and
`index.html` for a path the build wrote no page for. Preview also serves
`index.html` for a page whose file name holds a `#` or `?` from an encoded
param, which a static host serves but preview can't address. A `serveShell` passed
to the plugin replaces this.

<DiagramEmbed src="/diagrams/prerender-with-vite-seq-6-preview.svg">

<!--@include: ../public/diagrams/prerender-with-vite-seq-6-preview.svg-->

</DiagramEmbed>

**Other renderers.** `serverRouterPlugin` and `definePrerender` from
[`ui-router-server/vite`](/reference/ui-router-server/vite/functions/serverRouterPlugin)
are the same pair without Lit: the plugin preloads only what
`prerender: { entry, preload }` lists, and the script's default export calls
a `prerender()` itself and returns its result. For an app that does not
render with Lit, call `prerender` from
[`ui-router-server/prerender`](/packages/ui-router-server#emitting-a-static-site) with a
`render` of your own, which receives each page verdict and returns the file's
text:

```ts
// vite.config.ts
import { serverRouterPlugin } from 'ui-router-server/vite';

serverRouterPlugin(createServerRouter({ mounts }), {
  prerender: { entry: './src/prerender.ts', preload: ['./src/setup.ts'] },
});

// src/prerender.ts
import { prerender } from 'ui-router-server/prerender';
import { definePrerender } from 'ui-router-server/vite';

export default definePrerender((site) =>
  prerender({ ...site, mounts, paths, render }),
);
```

**Delegating states on Workers.** A path that matches a
[delegating state](/packages/ui-router-server#delegating-states) gets no file, and the
result lists it in `delegated`. On Cloudflare Workers, list those paths in
[`assets.run_worker_first`](https://developers.cloudflare.com/workers/static-assets/routing/worker-script/#run-worker-first-for-selective-paths)
so the Worker answers them before the asset layer does.
