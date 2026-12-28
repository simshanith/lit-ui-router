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
404 page, and redirects come from `vite build`, and the client adopts the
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

The hook may return an `html` result from
[`hono/html`](https://hono.dev/docs/helpers/html) as it is. This one also fills a
`<!--footer-->` marker placed after the app's container:

```ts check
import { html, raw } from 'hono/html';
import type { PrerenderScriptOptions } from 'lit-ui-router-ssr/vite';

/** A `document` hook that fills both markers in `shellHtml`. */
export const documentWith =
  (shellHtml: string, footer: string): PrerenderScriptOptions['document'] =>
  (body) => {
    const [start, middle, end] = shellHtml.split(/<!--(?:app|footer)-->/);

    if (end === undefined) throw new Error('index.html lacks a marker');

    return html`${raw(start)}${raw(body)}${raw(middle)}
      <footer>${footer}</footer>
      ${raw(end)}`;
  };
```

In a script that calls `definePrerender((site) => …)`, the option is
`document: documentWith(site.shellHtml, 'Moons & more')`.
`html` escapes the footer; `raw` keeps the shell and the body, which are HTML
already, as they are.

Every hook that returns HTML takes the same values. Only the body hooks also take
a Lit template:

| You return                                                     | `template` or `renderShell()`        | `document()` or `head`              |
| -------------------------------------------------------------- | ------------------------------------ | ----------------------------------- |
| A Lit template                                                 | rendered, with a hydration signature | fails, naming the hook and the page |
| A string                                                       | written as it is                     | written as it is                    |
| An `html` or `raw(…)` result from `hono/html`                  | its text is written                  | its text is written                 |
| An element from `hono/jsx`                                     | stringified and written              | stringified and written             |
| An `html` result or an element with unresolved content         | fails, naming the hook and the page  | fails, naming the hook and the page |
| An element from `hono/jsx/dom`                                 | fails, naming the hook and the page  | fails, naming the hook and the page |
| An array that holds Hono elements, `html` results, or promises | fails, naming the hook and the page  | fails, naming the hook and the page |
| A web `ReadableStream`                                         | fails, naming the hook and the page  | fails, naming the hook and the page |

Any of them may be promised. Unresolved content is a `Suspense`, a `hono/css` style,
or a `<title>`, `<meta>`, `<link>`, or `<script async src>` element in or beside an
async component.
[What a hook may return](/packages/lit-ui-router-ssr#what-a-hook-may-return) shows
how to resolve it first. It names the two values that can hide it from the check, and
the values that a body hook writes wrong with no error. Keep the `String(…)` in
the call shown there: it is needed at run time although hono types the call as
`Promise<string>`, so a lint rule such as `no-unnecessary-type-conversion` may call
it redundant.

Hono values go in a hook's return, not inside a Lit template, where they are written
as escaped text. The
[same section](/packages/lit-ui-router-ssr#what-a-hook-may-return) shows how to put
one there.

The shim must finish installing before anything defines an element, which
is why the plugin preloads it rather than the script importing it:
[`lit-ui-router-ssr`](/packages/lit-ui-router-ssr#a-prerendered-app) explains the order a
script that imports the shim itself has to follow. A page whose `<ui-view>`
leaves out `uiViewSlot()` renders that view empty, with no error.

### Give each page its own title

Every page carries the shell's `<head>`. For tags that differ per page, such as
the `<title>`, the description, or a canonical link, put a `<!--head-->` marker
in `index.html`, in place of the shell's own copies:

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <!--head-->
  </head>
  <body>
    <div id="app"><!--app--></div>
    <script type="module" src="/src/main.ts"></script>
  </body>
</html>
```

Keep the titles in a module of their own, `src/titles.ts`, since the build and the
browser both read them:

```ts check
import type { UIRouterLit } from 'lit-ui-router/pure';

const titles: Record<string, string> = {
  home: 'Hello Solar System',
  about: 'About <planets> & moons',
};

/** The title of the page the router stands on. */
export const titleOf = ({ globals }: UIRouterLit): string =>
  titles[globals.current.name ?? ''] ?? 'Page not found';
```

Then return a `head` hook from `src/prerender.ts`. Its HTML goes in place of the
marker:

```ts
import { UIRouterLit } from 'lit-ui-router/pure';
import { definePrerender } from 'lit-ui-router-ssr/vite';
import { installServerLocation } from 'ui-router-server/location';

import { page, states } from './app.ts';
import { mounts } from './routes.ts';
import { titleOf } from './titles.ts';

const router = installServerLocation(new UIRouterLit());
for (const state of states) router.stateRegistry.register(state);
router.urlService.rules.otherwise({ state: 'notFound' });

const escapeHtml = (text: string): string =>
  text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

export default definePrerender((site) => ({
  mounts,
  router,
  paths: ['/', '/about', '/legacy'],
  template: page,
  head: ({ path, file }, router) => {
    const title = `<title>${escapeHtml(titleOf(router))}</title>`;

    if (file === '404.html') return title;

    const canonical = `https://example.com${site.base}${path.slice(1)}`;

    return `${title}<link rel="canonical" href="${escapeHtml(canonical)}">`;
  },
}));
```

`vite build` fills the marker on each page and leaves the rest of the shell alone.
The head of `dist/about/index.html`, reformatted here, with the script tag Vite adds:

```html
<head>
  <meta charset="utf-8" />
  <title>About &#60;planets&#62; &#38; moons</title>
  <link rel="canonical" href="https://example.com/about" />
  <script type="module" crossorigin src="/assets/index-Cy0f6GYD.js"></script>
</head>
```

The head of `dist/404.html` has a title and no canonical link:

```html
<head>
  <meta charset="utf-8" />
  <title>Page not found</title>
  <script type="module" crossorigin src="/assets/index-Cy0f6GYD.js"></script>
</head>
```

- **Escape what you put in it.** The HTML is written as returned, so a `<` or a
  quote in a title or description would otherwise become markup.
- **Read the page from the router.** It still stands on the page when the hook
  runs. The first argument holds the page's `path`, `subpath`, and `file`.
- **Put `site.base` in front of `path`.** `path` never carries the base: under
  `--base=/solar/`, `/about` is served at `/solar/about`. It keeps the
  trailing slash `paths` lists it with, so list `/about/` if your host serves the
  page there.
- **Pass `baseHref` too if you build under a base.** The script above builds at
  `/` only; see [Serving under a base path](#serving-under-a-base-path).
- **Leave the canonical link out of `404.html`.** The hook runs for that page too,
  and its `path` is a probe path no route claims. `404.html` is the default file
  name; a script that sets `notFound.file` compares against its own.
- **Return a string or resolved Hono HTML.** `head` accepts a string, an `html`
  or `raw(…)` result from `hono/html`, or an element from `hono/jsx`, with no
  unresolved content. Any of them may be promised. Vite doesn't type-check the
  script, so any other value fails the build with an error that names the page.
  A `hono/jsx/dom` element, an array, and a web `ReadableStream` all fail the
  same way. Return `''` for a page that needs no tags. An error the hook throws
  fails the build with its own message, which doesn't name the page, and the
  pages already written stay in `dist/`.
- **The shell needs the marker.** With `head` and no `<!--head-->`, the build
  fails at the first page. Without `head`, the marker stays as a comment.
- **Use `head` or `document`, not both.** A `document` hook builds the whole page,
  its head included, so passing both throws. That goes for a script that needs
  `document` for one page only.

Only the first `<!--app-->` and `<!--head-->` in the shell are filled. The same
text in a page's own HTML is left alone.

#### Update the title in the browser

`head` runs at build time only. When the visitor follows a link, the router changes
the page without loading a document, and the title stays the first page's unless
the app sets it. Set it in `src/main.ts` after each transition, before the app
starts the router:

```ts
import { titleOf } from './titles.ts';

router.transitionService.onSuccess({}, () => {
  document.title = titleOf(router);
});
```

The same hook gives the pages under `vite dev` their titles, since the dev server
serves the shell unfilled.

#### Write the head as a Lit template

As an alternative to `escapeHtml`, Lit can escape the values. Write the head with
the `html` that
[`@lit-labs/ssr`](https://www.npmjs.com/package/@lit-labs/ssr) exports. It makes a
server-only template, which renders with no hydration comments:

```ts check
import { html, render } from '@lit-labs/ssr';
import { collectResultSync } from '@lit-labs/ssr/lib/render-result.js';

/** A page's head tags, with no canonical link when `canonical` is left out. */
export const headHtml = (title: string, canonical?: string): string =>
  collectResultSync(
    render(
      html`${canonical ? html`<link rel="canonical" href=${canonical} />` : ''}
        <title>${title}</title>`,
    ),
  );
```

End the template on an element, as the `<title>` does here: when its last part is a
`${…}` between tags, `@lit-labs/ssr` 4.1 writes a stray `<?>` after it.

`@lit-labs/ssr/lib/render-result.js` is a deep path in a labs package, so a later
release may move it.

The hook then needs no `escapeHtml`:

```ts
head: ({ path, file }, router) =>
  headHtml(
    titleOf(router),
    file === '404.html'
      ? undefined
      : `https://example.com${site.base}${path.slice(1)}`,
  ),
```

The `html` from `lit` doesn't work here. It throws on a binding inside `<title>`,
and around other tags it leaves the comments hydration reads. `renderToString`
from `lit-ui-router-ssr` is for a page's body: it puts the page's hydration
signature in front.

#### Write the head with Hono

If your site already uses [Hono](https://hono.dev/docs/helpers/html), its `html`
fits too. It escapes the strings you put in and adds no comments. This `headHtml`
replaces the one above, and the hook stays the same:

```ts check
import { html } from 'hono/html';

/** A page's head tags, with no canonical link when `canonical` is left out. */
export const headHtml = (title: string, canonical?: string) => {
  const link = canonical && html`<link rel="canonical" href="${canonical}" />`;

  return html`<title>${title}</title>${link}`;
};
```

Keep the quotes around a value in an attribute.

An element from `hono/jsx` works as well, from a `.tsx` file:

```tsx
/** @jsxImportSource hono/jsx */

/** A page's head tags, with no canonical link when `canonical` is left out. */
export const headHtml = (title: string, canonical?: string) => (
  <>
    <title>{title}</title>
    {canonical && <link rel="canonical" href={canonical} />}
  </>
);
```

From 4.5.0, hono drops a repeated `<meta>` with a `name`, or a repeated
`<script async src>`, when it stringifies a fragment: of a light and a dark
`theme-color`, only the first is written, and of two identical tags neither. To keep
both, write a plain string, or put each element in its own `${…}` of `html`.

An element from `hono/jsx/dom` is for the browser and fails the build. A result with
unresolved content fails it too, so
[resolve it first](/packages/lit-ui-router-ssr#what-a-hook-may-return). A resolved
result needs `raw(…)` inside another `html`, which would escape it again.

#### Render the whole document with Lit

A site can render its document with Lit instead of filling `index.html`. That is a
`document` hook, so it writes the head itself:

| Approach             | `index.html` and `head`  | A Lit document and `document`                  |
| -------------------- | ------------------------ | ---------------------------------------------- |
| The title comes from | the `head` hook          | the document's template                        |
| You write            | two markers and one hook | the whole document, Vite's asset tags included |
| You can't            | pass a `document` hook   | pass a `head` hook                             |

```ts check
import { html, render } from '@lit-labs/ssr';
import { collectResultSync } from '@lit-labs/ssr/lib/render-result.js';
import { unsafeHTML } from 'lit/directives/unsafe-html.js';

/** The page document around `body`; `assets` is the script and link tags Vite built. */
export const documentHtml = (
  title: string,
  assets: string,
  body: string,
): string => {
  const shell = collectResultSync(
    render(
      html`<!doctype html>
        <html lang="en">
          <head>
            <meta charset="utf-8" />
            <title>${title}</title>
            ${unsafeHTML(assets)}
          </head>
          <body>
            <div id="app"><!--app--></div>
          </body>
        </html>`,
    ),
  );

  return shell.replace('<!--app-->', () => body);
};
```

The prerender script passes it as `document`, with Vite's tags taken from the built
`index.html`, the only place their hashed names appear. The pattern fits Vite's
default `assets/` directory. If you change `build.assetsDir`, change it too; the
error stops a build whose pages would have no client script:

```ts
document: (body) => {
  const assets = site.shellHtml.match(
    /<(?:script|link)\b[^>]*\/assets\/[^>]*>(?:<\/script>)?/g,
  );

  if (!assets) throw new Error('No tag in index.html loads from /assets/');

  return documentHtml(titleOf(router), assets.join(''), body);
},
```

Put the body in after Lit has rendered, as `documentHtml` does. Passed through
`unsafeHTML`, its elements are rendered a second time, and `<ui-view>` gains a
shadow root. Don't return a whole Lit document from `template` or `renderShell`
either: the hydration signature lands ahead of its `<!doctype html>`. `prerender`
adds none to [a string](/packages/lit-ui-router-ssr#a-page-from-a-string), so a whole
page can be one, with a `document` that returns it unchanged.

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

## Upgrading from 0.15

The prerender script loads through the app's Vite plugins, `resolve.alias`,
`define`, and `base`. In `ui-router-server` 0.15 it loaded without them. To
upgrade first and adapt the build later, set `loader: 'isolated'`, which loads
the script as 0.15 did. Upgrade `ui-router-server` and `lit-ui-router-ssr`
together: `lit-ui-router-ssr` 0.15 doesn't pass `loader` on, so with a newer
`ui-router-server` it drops the setting without an error.

```ts
serverRouterPlugin(createServerRouter({ mounts }), {
  prerender: { entry: './src/prerender.ts', loader: 'isolated' },
});
```

Under `'isolated'`, a script can't import a `virtual:*` module or an aliased
path, a `define` constant isn't replaced, and `import.meta.env.BASE_URL` is `/`
whatever the build's `base`; `site.base` still carries it. No plugin is asked
about the script's environment, so `applyToEnvironment` has no effect there.
Two things differ from 0.15 under either loader: `import.meta.hot` is
`undefined`, where it was an object, and Node's source map support is off in the
worker.

`'isolated'` is deprecated, and the build logs a warning when it is set. Leave
`loader` unset unless you need `'isolated'`. The default, `'runner'`, is
temporary too: `'isolated'` runs on the same module runner, so a later minor
release removes both, and `loader` then selects between the loaders that remain.
An unknown value throws when Vite loads the config.

Moving to the default takes these checks:

- A plugin that throws when `options.ssr` is `true` fails the build. Leave the
  script out with
  `applyToEnvironment: (environment) => environment.config.consumer === 'client'`.
- Every `define` value and alias has to make sense in a server environment:
  `define: { global: 'window' }` reaches the script too.
- `import.meta.env.BASE_URL` is the build's `base`, where it was always `/`. A
  script that puts the base in front of it adds the base twice.
- A plugin for server environments that sets its state in `buildStart` has none
  when the script loads. Set it up on first use.
- An image imported through `vite-imagetools` needs its `inline` directive.

## Details

**Loading the script.** The plugin runs after every other plugin has finished
the client build. It starts one
[`worker_thread`](https://nodejs.org/api/worker_threads.html) per build,
which loads the preloads and then the prerender script through Vite's
`ModuleRunner`. The app's own modules and virtual modules go through Vite, in
Vite's own process: in this release the runner fetches them over a
`MessagePort` from a server `DevEnvironment` there. Every dependency loads from
`node_modules` as it would under `node src/prerender.ts`, with the same
`--conditions`. The result comes back to the plugin, and the thread ends with
whatever the script and its preloads installed: the DOM shim's globals, the
elements they defined, any loader hooks. Vite's own process never evaluates app code or sees those
globals, so a second build in the same process, as under `vite build --watch`
or a test runner, loads the app fresh. An error the script, a preload, or a
plugin throws fails the build with its own message.

**What the prerender script sees.** This describes the default loader,
`'runner'`. The script has a Vite environment of its own, separate from the
client build's.

_What you can rely on._ The script loads in a server environment of its own,
which a plugin matches with `environment.config.consumer === 'server'` and never
by name. Your plugins apply to it by default; only the deprecated
`loader: 'isolated'` leaves them out. The rest of this section describes how
this release does that, and a minor release can change it: the environment's name and
settings, which lifecycle hooks run for it and on which copy of a plugin, and
what `command`, `mode`, and `emitFile` look like from inside a hook.

The script and everything it imports load with these parts of the build's
config:

- your plugins' `resolveId`, `load`, and `transform` hooks, so `virtual:*`
  modules work. `transform` hooks also run on the script itself;
- `resolve.alias`, `define`, `base`, the root, and the mode.

The build's other options don't carry over in this release, such as
`resolve.dedupe`, `resolve.conditions`, `resolve.extensions`, `css`, `esbuild`
or `oxc`, `envDir`, `envPrefix`, `ssr.noExternal`, and the plugins in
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

  Match on `consumer` alone. A plugin that also checks the environment's `mode`
  or its config's `command` can stop matching, or start to, in a later release.

In this release, a plugin that another one adds to the resolved config, in
`configResolved`, doesn't run for the script either.

_Plugin state._ In this release the script loads after the client build has
closed, on the client build's copies of the plugins in `plugins`, with no
lifecycle hook run for it. A plugin that applies to server environments only, or
one that `applyToEnvironment` returns, as with `perEnvironmentPlugin`, has had no
`buildStart`. None of that is settled: a minor release can run `buildStart` and
the other build hooks for the script's environment, and can give it its own copy
of a plugin. A plugin that works either way sets up its state on first use, in
`resolveId`, `load`, or `transform`, keys it by `this.environment`, and doesn't
expect the client build's state.

_Values that change on each call._ A plugin's `load` and `transform` run once for
the script and once for the client bundle, since each has its own environment. If
a hook returns a timestamp, a random id, or a counter, the prerendered HTML and
the client get different text, which is a hydration mismatch. Make the plugin
deterministic, or compute the value once in `vite.config.ts` and share it, for
example through `define`.

_What hooks see._ In this release the environment is a dev environment inside a
build: `this.environment.mode` is `'dev'`, `this.environment.config.command` is
`'serve'`, `this.meta.watchMode` is `true`, and `options.ssr` is `true`. A config
a plugin kept from `configResolved` still says `command: 'build'`.
`this.emitFile` and `this.getFileName` log a warning, a file emitted for the
script isn't written to the site, and another plugin can't read a plugin's
`api`. Of these, rely only on `options.ssr`, and on the environment's `consumer`.

_Assets._ An imported image or other static asset evaluates to its dev URL, with
or without `?url`. Under the base `/solar/`, `import logo from './logo.svg'` in
`src/` gives `/solar/src/logo.svg`, a file that isn't in `dist/`: the client build
writes the logo under `assets/` with a hash in its name. A page that renders
`logo` therefore points at a missing file. These give the same value in the
script as in the client build: a file in `public/`, an image imported with
`?inline`, a file imported with `?raw`, and an SVG small enough for Vite to
inline.

A plugin that emits its own files, such as `vite-imagetools`, can't do that for
the script. `import logo from './logo.png?w=100'` puts a literal
`__VITE_ASSET__…` placeholder in the prerendered page, and the build still passes,
with one `emitFile()` warning. Add the plugin's `inline` directive
(`./logo.png?w=100&inline`) to get the same data URL in the page and the client,
or put an already resized image in `public/`.

_CSS._ Importing a stylesheet, with or without `?inline`, fails the build with
`Cannot read properties of undefined (reading 'get')`. So does a Vue component
with a `<style>` block; one without styles loads. A `?url` import loads, with the
dev URL any asset gets. A Lit element whose styles are in a `css` template works.

_CommonJS._ A CommonJS module of your own doesn't load in the script, with or
without `@rollup/plugin-commonjs`. One in `node_modules` does, since it loads
from node.

_With `builder` or `vite build --app`._ The script runs once, after the client
build.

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
