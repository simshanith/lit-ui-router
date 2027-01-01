---
title: lit-ui-router-ssr
description: A ui-router-server mount table in, an emitted static site out, with lit-ui-router-ssr
type: package
---

# lit-ui-router-ssr

<p class="badges">
<a href="https://npmx.dev/package/lit-ui-router-ssr" target="_blank" class="badge"><img alt="NPM Version" src="https://img.shields.io/npm/v/lit-ui-router-ssr" /></a>
<a href="https://lit-ui-router.dev/gh/releases/lit-ui-router-ssr/latest" target="_blank" class="badge"><img alt="GitHub Release" src="https://img.shields.io/github/v/release/simshanith/lit-ui-router?filter=lit-ui-router-ssr@*&color=blue" /></a>
</p>

[`lit-ui-router-ssr`](https://npmx.dev/package/lit-ui-router-ssr) adds
server-side rendering (SSR) and static prerendering for `lit-ui-router`: it
renders a Lit template with a settled router per request, or turns a
[`ui-router-server`](/packages/ui-router-server) mount table into an emitted
static site. `prerender()` asks the table for a verdict per path and makes each
one an artefact: a shell verdict becomes `<subpath>/index.html`, a redirect
becomes a host rules line and no page, and the mount's `otherwise` projection
becomes the 404 document.

The render itself is why the package exists. It owns the `@lit-labs/ssr` call
and the router hand-off — `provideRouter` on the render root, `withRouterSync`
around the render — so a consumer never imports the pre-1.0 renderer or
re-derives the incantation, and a template's `<ui-router>` descendants and its
`srefHref` attribute directives both read the same router.

## Installation

```bash
npm install lit-ui-router-ssr
```

`lit-ui-router`, `ui-router-server`, `@lit-labs/ssr`, `@lit-labs/ssr-client`, `lit`,
and `@uirouter/core` are peer dependencies. `@lit-labs/ssr` is the server half
and `@lit-labs/ssr-client` the client half, so a bundle takes one or the other,
never both. `@lit-labs/ssr-client` is optional: install it when you import
`lit-ui-router-ssr/client`. `@uirouter/core` is
[optional too](#without-core). `lit-ui-router-ssr/vite` wraps
`ui-router-server/vite`, so it takes `vite` through that package's optional
peer.

The `lit-ui-router` peer is `^1.28.0`: the server and the client take the
elements and the view render from `lit-ui-router/view`, which core has from
1.28. From the same version `<ui-router>` holds a `subscribe: true` request made
before it has a router, and answers it once it does.

The `ui-router-server` peer is `^0.17.0`, the current server minor: while both
packages are 0.x, this peer tracks the server's latest minor alone. From 0.17
the server's `ssr` entries take a router of either kind and load neither.
`prerender` asks its `redirectedTo` whether a page's `redirectTo` fired, and
reads the status from the redirecting state's `redirectStatusCode`. This package
re-exports `isMalformedUrlError`, which the server has exported since 0.14.

### Without core

The `@uirouter/core` peer is optional. Nothing in this package imports core, in its JavaScript or
its types, and every entry loads with core missing. An app on a `@uirouter/core` router lists core
in its own dependencies. `ui-router-server`'s core peer is optional too: only its `/headless`,
`/location` and `/strategies/simulate` entries load core.

The `lit-ui-router` peer still requires core, so npm, pnpm and bun install it with this package.
Yarn installs no peers: it leaves core out and warns about the unmet peer. With pnpm, an app on
[`ui-router-runtime`](#on-ui-router-runtime) that needs core for nothing else can drop that peer in
`pnpm-workspace.yaml`:

```yaml
overrides:
  'lit-ui-router>@uirouter/core': '-'
```

A package that requires core itself, such as `@uirouter/sticky-states`, still brings it in.

npm has no clean way to keep core out while `lit-ui-router` requires it. Its `legacy-peer-deps`
setting does, but turns off peer checking for the whole install: npm then installs no peer for you
and reports no mismatch. A runtime app's bundle leaves core out either way.

With core out, `lit-ui-router` itself, `/pure`, `/register`, `/ui-router.register` and
`/ui-view.register` fail on import with a missing-module error. `/context`, `/view`, `/runtime`,
`/runtime/pure`, `/runtime/tag-map` and `/runtime/types` still load. Keep TypeScript's
`skipLibCheck` on, since declarations in `lit-ui-router` and `ui-router-server` still import core's
types.

## What this package owns

- **The render call.** `provideRouter(root, router)` once, then
  `withRouterSync(router, () => collectResultSync(render(template, { eventTargetStack: [root] })))`
  per page — the pairing the
  [Server-Side Routing guide](/guides/server-route-matching#the-router-on-the-server)
  derives by hand, applied for you.
- **The lit render inside the emit loop.** The loop itself — verdict to file
  name, redirect to rules line, the `_redirects` file, delegating states
  skipped, tally, and a warning for every path that matched nothing — is
  [`prerender`](/packages/ui-router-server#emitting-a-static-site) from
  `ui-router-server/prerender`, which takes any render. This package's `prerender`
  supplies the lit one and takes the same options, plus `router`,
  `template` or `renderShell`, `document`, `root`, `elementRenderers`, `dehydrate`,
  `payload` and `responses`. No SPA catch-all is ever written: one turns every 404 into a 200.
- **One page for a host that owns the request.**
  [`renderToString`](#rendering-one-page-per-request) is that render alone,
  for a framework route or a worker that settles the router itself.
- **Response states after settle.** [`responder`](#response-states) runs
  the handler bound to a response state's name with the resolves its
  transition landed with.

Path enumeration, the html document, and `<title>` stay with the caller —
`paths`, `document()` (or [`head`](#a-title-per-page) under `definePrerender`),
and `template` or `renderShell()` are the
seams for them. `template` takes the router and returns the page's template,
or [its body as a string](#a-page-from-a-string), or a promise of either;
`prerender` [settles](#settling-the-router-on-each-path) the router on each path
within its mount before calling it. That includes the 404 document's probe path, so a mount that
projects an `otherwise` needs the router to declare an `otherwise` rule of its
own. A `renderShell()` hook, for a page that needs the verdict or
more than a settle, calls `settle()` itself. Pass one or the other; passing
both throws.

## Quick start

```ts
import { prerender } from 'lit-ui-router-ssr';

const result = await prerender({
  mounts,
  router,
  outDir: 'dist',
  paths: ['/', '/sheet/7B', '/legacy'],
  extraRules: [{ from: '/megacanvas', to: '/megacanvas.html', status: 301 }],
  template: page,
  document: (body, { path }) => fillShell(titles.get(path), body),
});

console.log(result.tally); // { shell: 2, redirect: 1, notFound: 0, delegate: 0, response: 0, document: 1 }
```

`template` returns the page for the router `prerender` has settled; this
package renders it. A `renderShell` hook returns a template the same way, and
either may return [a string](#a-page-from-a-string) instead. `dryRun: true` plans
everything and writes nothing.

### A page from a string

A string from `template` or `renderShell()` is a page body, not a whole page.
`prerender` hands it to `document()` as it does a rendered template, but neither
renders nor escapes it, so escape any text you put in it. Under `definePrerender`'s
[default `document`](#a-prerendered-app) it lands in the built `index.html` at the
`<!--app-->` marker. `prerender` adds no
[hydration signature](#the-hydration-model) or resolve payload to it, so a
client that boots on the page empties the container and renders it cold. A
string that already holds a signature, such as the `html` from
[`renderToString`](#rendering-one-page-per-request), keeps it, and the client
adopts the page.

Either hook may also return a promise, and may return
[what hono makes](#what-a-hook-may-return). The `html` from `hono/html` escapes
the strings you put in it:

```ts check
import { html } from 'hono/html';
import { UIRouterLit } from 'lit-ui-router/pure';
import { definePrerender } from 'lit-ui-router-ssr/vite';
import { installServerLocation } from 'ui-router-server/location';

const routes = [{ name: 'home', url: '/' }];
const router = installServerLocation(new UIRouterLit());
for (const route of routes) router.stateRegistry.register(route);

export default definePrerender(() => ({
  mounts: { '/': { routes } },
  router,
  paths: ['/'],
  template: ({ globals }) => html`<h1>${globals.current.name}</h1>`,
}));
```

One `template` can return a string for some pages and a Lit template for the rest:

```ts
await prerender({
  mounts,
  router,
  outDir: 'dist',
  paths,
  template: (router) =>
    router.globals.current.name === 'plate' ? plateHtml(router) : page(router),
});
```

To write a string that is a whole page, pass a `document()` that returns its body
unchanged for that path. Under `definePrerender`, a `document()` replaces the
default one for every page, so it also has to put the other pages' bodies into
`site.shellHtml`.

### What a hook may return

Every hook that returns html takes the same values. Only the body hooks also take
a Lit template:

| You return or pass                                       | `template` or `renderShell()`        | `document()` or `head`              | `renderToString()`                   |
| -------------------------------------------------------- | ------------------------------------ | ----------------------------------- | ------------------------------------ |
| A Lit template                                           | rendered, with a hydration signature | fails, naming the hook and the page | rendered, with a hydration signature |
| A string                                                 | written as it is                     | written as it is                    | throws                               |
| An `html` or `raw(…)` result from `hono/html`            | its text is written                  | its text is written                 | throws                               |
| An element from `hono/jsx`                               | stringified and written              | stringified and written             | throws                               |
| An `html` result or an element with unresolved content   | fails, naming the hook and the page  | fails, naming the hook and the page | throws                               |
| An element from `hono/jsx/dom`                           | fails, naming the hook and the page  | fails, naming the hook and the page | throws                               |
| An array that holds elements, `html` results or promises | fails, naming the hook and the page  | fails, naming the hook and the page | written wrong, with no error         |
| A web `ReadableStream`                                   | fails, naming the hook and the page  | fails, naming the hook and the page | written wrong, with no error         |

A hook may promise any of them, and the 404 document follows the same rules.
`renderToString()` is not a hook: it takes a Lit template only, since html you
already have needs no render, and it throws for a promise, which you await first.
`head` is an option of `definePrerender` only. An error a component throws is the
hook's own.

An object with the fields of a `hono/jsx` element that hono did not make, such as a
spread copy of one, fails as a `hono/jsx/dom` element does.

Unresolved content is what hono fills in after the first render: a `Suspense`, a
`hono/css` style, or a `<title>`, `<meta>`, `<link>` or `<script async src>` element
in or beside an async component or a promise (a stylesheet `<link>` only with
`precedence`). Resolve the result, or from hono 4.6.0 the element, before you return
it, with
`String(await resolveCallback(result, HtmlEscapedCallbackPhase.Stringify, false, {}))`
from `hono/utils/html`, which is hono's API and may change with hono's major. The
`String(…)` is needed at run time although hono types the call as `Promise<string>`,
so a lint rule such as `no-unnecessary-type-conversion` may call it redundant: a
result with no `</head>` that holds one of those tags, or a `<Style />` with no
`hono/css` class, stays a `String` object with its callbacks.

Two values can hide unresolved content, so the page gets the fallback, or an empty
`<style>`, with no error: `raw(…)` around an unresolved result, and an element
around one you have already awaited, unless the element has an async child too. A
promised result needs an `await` before `raw(…)`, which would otherwise write the text
`[object Promise]`.

From 4.5.0, hono drops a repeated `<meta>` with a `name`, or a repeated
`<script async src>`, when it stringifies a fragment: of two metas with one `name`,
such as a light and a dark `theme-color`, only the first is written, and of two
identical tags neither. A plain string keeps both, and so does each element in its
own `${…}` of `html`.

Hono values go in a hook's return, not inside a Lit template. There, a `hono/jsx`
element or an `html` result is written as escaped text, a promised one as
`[object Promise]` and a `hono/jsx/dom` element as `[object Object]`, and an async
element fails. Compose the page in hono and return one hono value, or, where you need
the Lit template, turn the hono value into a string for `unsafeHTML`, which writes it
as it is:

```ts check
import { HtmlEscapedCallbackPhase, resolveCallback } from 'hono/utils/html';
import type { HtmlEscapedString } from 'hono/utils/html';

/** The html of a hono element or `html` result, with its unresolved content filled in. */
export const textOf = async (
  value: HtmlEscapedString | Promise<HtmlEscapedString>,
) =>
  String(
    await resolveCallback(
      await value,
      HtmlEscapedCallbackPhase.Stringify,
      false,
      {},
    ),
  );
```

An async hook writes it with `unsafeHTML(await textOf(value))` in the template. On a
page the client boots, make the same string there too: await `textOf` before
`bootstrap()` and give it to the page's template. If the client's string differs, or
is empty, the page boots cold and shows the client's version.

A routed view renders synchronously, so call `textOf` in the state's `resolve` and
pass the resolved string to `unsafeHTML`. The client needs nothing more: the
`resolve` runs there too, or the view takes the drawn value under `dehydrate`.

Nothing checks that string for unresolved content: without `resolveCallback`, a
`Suspense` writes its fallback and a `hono/css` style is empty, with no error. The
hook does check a hono value it returns.

Some values the types refuse are not checked. `document` and `head` fail on them, but
a body hook writes them wrong with no error: a `Set`, a generator, or a Lit `map()`
or `repeat()` of elements, a node `Readable`, a `Response`, a component you did not
call, and an element of another framework such as React.

The hooks check what you return, not what is inside a hono element or an `html`
result, which hono writes itself. An object in there that only looks like an element,
with `isEscaped: true` and a `toString` of its own, is written unescaped.

## Settling the router on each path

A server render reads the router only once its transition has landed,
resolves included.
[`settle(router, path)`](/reference/ui-router-server/ssr/functions/settle), the
[`ui-router-server/ssr`](/packages/ui-router-server#settling-a-server-router) step this
package re-exports, sets the url, syncs the router to it, and resolves with the
transition that landed, so the synchronous render after it reads every resolve.
A `redirectTo` chain settles on its final state, and a path the router already
stands on resolves at once. A path that changes only a `dynamic` param keeps
the earlier path's resolves, so `prerender` resets the router before each path.
Every page is then entered from the root, so ancestor resolves run once per page
rather than once per build, as on a client boot.
[`redirectedTo`](#page-response-state-or-redirect-which-decides-when) reports
where a redirected transition landed.

A page fails to land in four ways, and each rejects rather than hangs:

- **No rule matches.** A url no state claims, on a router with no `otherwise`
  rule, rejects with an `Error` naming it. An `otherwise` rule is itself a
  match and settles on its state.
- **A resolve fails.** The promise rejects with an `Error` whose `cause` is
  the transition's `Rejection`, the resolve's error in its `detail`. Core's
  `defaultErrorHandler` still logs it.
- **Nothing lands in time.**
  [`timeout`](/reference/ui-router-server/ssr/interfaces/SettleOptions) bounds the
  wait, `10_000` ms by default; `0` waits without a limit.
- **The url keeps rewriting.** `maxRewrites` bounds a chain of url rules that
  rewrite the url to another url, `10` by default.

`settle()` never calls `router.start()`, which runs once per router: it drives
`urlService` directly, so a page loop calls it once per path on the same
router, started or not.

## Page, response state or redirect: which decides when

A url's answer is decided at one of two points:

- **The verdict**, from the url alone, before any of the app's code runs.
  [`createServerRouter`](/packages/ui-router-server#the-verdict) matches the url
  against the mount's routes: a pattern rule or a data `redirectTo` answers a
  redirect, a state marked `response: true` a
  [response state](#response-states), a `delegate` a host handler, and any
  other state a page.
- **Settle**, once the page's transition runs its resolves, hooks and
  `redirectTo` functions. They can change only a page's answer, since the
  verdict already called the url a page: a `redirectTo` function can move
  the transition elsewhere, and a resolve that rejects fails `settle`, which
  the host maps to an error page.

| Answer                                            | Decided at                             | Declare it as                                         |
| ------------------------------------------------- | -------------------------------------- | ----------------------------------------------------- |
| a page                                            | the verdict                            | a state with a url                                    |
| a redirect the url alone decides                  | the verdict                            | a pattern rule in `redirects`, or a data `redirectTo` |
| a redirect that depends on the params or the data | settle                                 | a `redirectTo` function                               |
| a `Response` built from resolves, 3xx included    | the verdict picks it, settle builds it | `response: true` and a handler                        |
| a 404 for a value no resolve finds                | settle                                 | a resolve that rejects, mapped by the host            |

A response state suits a url whose pattern alone says it is not a page. When
urls of one pattern are sometimes a page and sometimes a redirect, such as a
compare page whose reversed pair redirects to the forward one, only a
`redirectTo` function tells them apart.

The state whose `redirectTo` fires, data or function, declares the status in
[`redirectStatusCode`](/reference/ui-router-server/redirects/interfaces/RouteDeclaration#redirectstatuscode):
`301`, `302`, `303`, `307` or `308`, `302` by default. A redirect function
often depends on data, and browsers cache a permanent redirect with no
expiry, so a redirect that never changes opts into `308`. A pattern rule's
redirect answers `302`.

After `settle`,
[`redirectedTo(router, transition)`](/reference/ui-router-server/ssr/functions/redirectedTo)
returns `{ url, status }` for a transition a redirect moved, a change of
params alone included: the url it landed on, relative to the mount, query
included, and the redirecting state's `redirectStatusCode`. It returns
`undefined` for any other transition. A live host answers with it:

```ts
import { redirectedTo, settle } from 'lit-ui-router-ssr';

const compare = {
  name: 'compare',
  url: '/diff/:from/:to',
  redirectStatusCode: 308,
  redirectTo: (trans) => {
    const { from, to } = trans.params();

    return Number(from) > Number(to)
      ? trans.targetState().withParams({ from: to, to: from })
      : undefined;
  },
};

// A shell verdict under /releases, on a router built for this request.
const redirect = redirectedTo(router, await settle(router, subpath));

if (redirect)
  return new Response(null, {
    status: redirect.status,
    headers: { Location: `/releases${redirect.url}` },
  });
```

`prerender` does the same after each render, through `template` or
`renderShell`: when the transition it landed was redirected, the path gets a rules line,
`/releases/diff/2/1 /releases/diff/1/2 308`, in place of a page, and counts in
`tally.redirect`.
[`redirect-after-settle.spec.ts`](https://github.com/simshanith/lit-ui-router/blob/main/packages/lit-ui-router-ssr/src/specs/redirect-after-settle.spec.ts)
runs this example both ways. The
[Hello Solar System SSR example](https://github.com/simshanith/lit-ui-router/blob/main/examples/hellosolarsystem-ssr/src/app.ts)
redirects its numbered URLs the same way.

- A url rule that rewrites the url, `when('/old', '/new')`, starts a new
  transition rather than redirecting one, so `redirectedTo` reports nothing
  for it. Declare it in the mount's `redirects` and the verdict answers it.
- `settle` on a path the router already stands on resolves with the
  transition that brought it there, which may be an earlier path's redirect,
  and a path that changes only a `dynamic` param keeps the earlier path's
  resolves. `prerender` resets the router before each path, so every page is
  drawn as a fresh load; a live host settles a router built for the request.

## Rendering one page per request

A host that owns the request, such as a framework route or a worker, renders
one page with
[`renderToString(template, { router })`](/reference/lit-ui-router-ssr/index/functions/renderToString).
It is the render `prerender()` runs for each page, hydration signature and
`deferHydration` included, so its markup is byte for byte what `prerender()`
hands `document` for the same template and router. The host settles the
router, decides the response and writes the document around the markup:

```ts
import { redirectedTo, renderToString, settle } from 'lit-ui-router-ssr';

// `router` serves the mount at /releases; `subpath` is the request's url within it, query included.
const redirect = redirectedTo(router, await settle(router, subpath));

if (redirect)
  return new Response(null, {
    status: redirect.status,
    headers: { Location: `/releases${redirect.url}` },
  });

const { html } = renderToString(page(router), { router, dehydrate: {} });

return new Response(shell(html), {
  status: router.globals.current.name === 'notFound' ? 404 : 200,
  headers: { 'Content-Type': 'text/html; charset=utf-8' },
});
```

The router must stand on the page before the call. It is provided on `root`, a
fresh `EventTarget` unless one is passed, for the render alone.
`elementRenderers` and `dehydrate` act as `prerender()`'s options of the same
name, and `payload` takes a payload drawn by hand rather than a hook. The
result's `payload` reports the bytes the resolve payload adds to the signature
and, under `dehydrate`, the resolves left to re-run on the client.

Ask for the verdict before the render, and catch `settle`'s rejection too. A
path its route cannot decode, such as `/contacts/100%`, verdicts as the shell
at 400. The verdict reads the pathname alone, so a malformed escape in a declared
search param, such as `/inbox?page=100%`, shows only when `settle` rejects, and
`isMalformedUrlError` tells that rejection apart. The host serves the unrendered
shell at 400 for either:

```ts
import { isMalformedUrlError, renderToString, settle } from 'lit-ui-router-ssr';

const badRequest = () =>
  new Response(shell(''), {
    status: 400,
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });

// `resolver` is the createServerRouter router the host answers verdicts with; `sitePath` is the
// request's path with the site base taken off, as resolve expects.
const verdict = await resolver.resolve(sitePath);

if (verdict.kind === 'shell' && verdict.status === 400) return badRequest();

try {
  await settle(router, subpath);
} catch (error) {
  if (isMalformedUrlError(error)) return badRequest();

  throw error;
}

const { html } = renderToString(page(router), { router });
```

See [malformed urls](/packages/ui-router-server#malformed-urls).

The markup is collected into one string, synchronously. A streamed render
would be a separate export.

## Adopting the resolves on boot

The [`dehydrate`](/reference/lit-ui-router-ssr/index/interfaces/PrerenderOptions#dehydrate)
option draws each rendered page's resolve payload: `prerender` calls
[`dehydrate`](/reference/ui-router-server/ssr/functions/dehydrate) from
`ui-router-server/ssr` on the page's landed transition with the options given,
so `shouldDehydrate` and `transport` act exactly as they do there. Pass `{}`
to draw every resolve:

```ts
import { prerender } from 'lit-ui-router-ssr';

await prerender({
  // mounts, router, paths, template, …
  dehydrate: {
    shouldDehydrate: ({ token }) => token !== 'manifest',
  },
});
```

The payload's `resolves` go into the page's
[hydration signature](#the-hydration-model), beside `version`, `state` and
`params`, so the one block is the payload. `bootstrap` seeds the boot
transition from it before the router starts: each resolve the page was drawn
with adopts its value in place of running its function. Every other resolve
runs as it would without one: a value `dehydrate` left out, a `NOWAIT`
resolve, every resolve of a boot that lands on another state or other
parameters, and every resolve of a page whose block carries no `resolves`.
Without `dehydrate` or a `payload` hook no page carries resolves. What
`dehydrate` draws, and which values it leaves out, is in
[Handing resolves to the client](/packages/ui-router-server#handing-resolves-to-the-client).

A value plain JSON can't carry, such as a `Date`, travels through a
transporter. Pass the same `transport` in `dehydrate` and to
[`bootstrap`](/reference/lit-ui-router-ssr/client/interfaces/BootstrapOptions#transport):
the signature keeps the payload's `transported` marks, and `bootstrap` hands
`transport` to `seed`. See
[Values beyond plain JSON](/packages/ui-router-server#values-beyond-plain-json).

The [`payload`](/reference/lit-ui-router-ssr/index/interfaces/PrerenderOptions#payload)
option takes the drawing over by hand: a hook handed each page's landed
transition returns the payload to write, or `undefined` to write none. Pass
one or the other; passing both throws.

```ts
import { dehydrate } from 'ui-router-server/ssr';

await prerender({
  // mounts, router, paths, template, …
  payload: (transition, { path }) =>
    path.startsWith('/drafts/')
      ? undefined
      : dehydrate(transition, { transport }).payload,
});
```

Each rendered page's entry in `result.pages` reports its payload as
[`payload`](/reference/lit-ui-router-ssr/index/interfaces/PagePayload): `bytes`,
what the payload adds to the page's signature as written, and, when
`dehydrate` drew it, `unserializable`, the resolves left out to re-run on the
client. A hook returns the payload alone, so behind one the report carries
`bytes` only. A page with no payload has no `payload` field.

```ts
const { pages } = await prerender({ /* … */ dehydrate: {} });

for (const { path, payload } of pages) {
  if (!payload) continue;
  console.log(`${path}: ${payload.bytes} bytes of resolves`);
  for (const { state, token } of payload.unserializable ?? [])
    console.warn(`${path}: ${state}.${token} re-runs on the client`);
}
```

## Verdict to artefact

| Verdict               | What is emitted                                                                                                                                                                                 |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `shell`               | `<subpath>/index.html`, rendered through `template` or `renderShell`, and `document`; a [redirect found at settle](#page-response-state-or-redirect-which-decides-when) is a rules line instead |
| `redirect`            | a rules line (`from to status`), no page                                                                                                                                                        |
| `notFound`            | nothing, and the path is listed in `result.warnings`                                                                                                                                            |
| `delegate`            | nothing: the path is listed in `result.delegated` for a host handler                                                                                                                            |
| `response`            | the handler's 2xx body at its url, or its 3xx as a rules line                                                                                                                                   |
| the `otherwise` probe | the 404 document, `404.html` by default, rendered like any shell                                                                                                                                |

[`PrerenderResult`](/reference/lit-ui-router-ssr/index/interfaces/PrerenderResult) carries
all of it: `pages` lists every artefact in enumeration order, `rules` every
line the host file carries, `tally` the counts by kind, `warnings` the paths
that matched no route and had no projection to fall back on, `delegated` the
paths a delegating state's host handler answers, and `root` the render's event
target.

`delegated` gets no page and no rules line, so the host must send those paths
to the server. On Cloudflare Workers, list them in
[`assets.run_worker_first`](/packages/ui-router-server#emitting-a-static-site) so the
Worker sees them before static assets do.

## Response states

A [response state](/packages/ui-router-server#response-states) answers with a `Response`
built from its resolves instead of a page. `responder(router, responses)`
serves one: it settles `router` on the verdict's subpath, the request's query
included, runs the handler bound to the landed state's name with that
transition's resolves (inherited ones included) and the request, and returns
the `Response` as the handler built it. A HEAD gets it without its body. A
resolve that throws rejects before any handler runs, as `settle` rejects for
a page.

```ts
import { responder, type ResponseHandlers } from 'lit-ui-router-ssr';

const responses = {
  badge: ({ resolves }) =>
    new Response(resolves.svg, {
      headers: { 'Content-Type': 'image/svg+xml' },
    }),
} satisfies ResponseHandlers<
  (typeof routes)[number],
  { badge: { svg: string } }
>;

const handler = createFetchHandler(router, {
  serveShell,
  serveResponse: (verdict, request) =>
    responder(pageRouter(), responses)(verdict, request),
});
```

`prerender` takes the same handlers as `responses`: a path that matches a
response state is written as its handler's 2xx body at the path its url
spells, or its 3xx as a rules line. The handler's request is a GET for the
path at `origin`. It defaults to `http://lit-ui-router-ssr`, a host that names
the package, so a url built from it stands out in the output. A handler that
answers with paths needs none; pass the site's own origin when a handler builds
absolute urls from `request.url`.

## Where files land

Files go through `node:fs`, imported lazily on first write, so the specifier
never enters the static module graph. Pass
[`write`](/reference/lit-ui-router-ssr/index/type-aliases/FileWriter) to emit into memory
or a virtual fs instead — it receives `outDir` already joined on.

The rules file follows the same seam: `rules: '_redirects'` (the default)
writes the Cloudflare Pages / Netlify file, `'none'` writes nothing and leaves
`result.rules` to you, and a function receives the lines and writes whatever
your host reads, such as
[`redirectPages()`](/packages/ui-router-server#hosts-without-redirect-rules) for a host
with no redirect rules.

## Under a base path

`base` is the url path the site is served at, `/` by default, as for
[`ui-router-server`'s prerender](/packages/ui-router-server#emitting-a-static-site).
The router builds its hrefs under its own `baseHref`, so build it with
`installServerLocation(router, { baseHref: site.base })`; `prerender()`
throws when a render settles the router where its links don't reach the page: `baseHref()` plus the router's url has to spell `base` plus the path. A response state's handler gets a request for
the path under the base, and a redirect the render lands on gets the base
once in its rules line. [Prerender with Vite](/guides/prerender-with-vite#serving-under-a-base-path)
shows the setup.

## After `vite build`

`lit-ui-router-ssr/vite` prerenders the built app after `vite build`. Its
[`serverRouterPlugin`](/reference/lit-ui-router-ssr/vite/functions/serverRouterPlugin)
is [`ui-router-server/vite`'s](/packages/ui-router-server#after-vite-build), with the
DOM shim and `lit-ui-router-ssr/register` loaded before the prerender script,
and its
[`definePrerender`](/reference/lit-ui-router-ssr/vite/functions/definePrerender)
calls this package's `prerender` with the options the script returns;
[Prerender with Vite](/guides/prerender-with-vite) shows both files in full.
[Prerender with Eleventy](/guides/prerender-with-eleventy) calls `prerender`
from an Eleventy data file instead, and lets Eleventy write the pages.

## Static hosts add a trailing slash

A shell page lands at `<subpath>/index.html`. Cloudflare Pages, Netlify, and
S3-style hosts serve that file for `/sheet/7B` by answering 308 onto
`/sheet/7B/`, so the client boots at the slashed url. `@uirouter/core`'s
default
[`strictMode`](https://ui-router.github.io/core/docs/latest/interfaces/_url_interface_.urlmatcherconfig.html)
refuses the trailing slash, and the app boots into its not-found state over
the correct prerendered page. A host with directory-index redirects makes the
pairing mandatory — relax both sides:

```ts
// the browser router
router.urlService.config.strictMode(false);

// the mount prerender() resolves against
const mounts = { '/': { routes, config: { strict: false } } };
```

The mount half holds at build time too: `prerender()` takes every verdict
from it, and the live server answers from the same table. A preview server
such as `vite preview` serves the file without the redirect, so only the
deployed site shows the failure. The development build warns once when the
first page's slashed spelling does not resolve to the same shell.

[The Altitude Atlas](https://atlas.lit-ui-router.dev), where `/sheet/7B` comes
from, runs both halves on Cloudflare Pages: its client sets `strictMode(false)`
and its mount compiles `strict: false`.

## One render at a time

`withRouterSync` is a module slot, so renders run sequentially — there is
nothing to parallelise. The uninstall from `provideRouter` runs in a `finally`,
so a throwing render leaves no listener behind.

The render root is yours if you want it: pass `root` and `prerender` provides
the router on that target, so you can attach context providers of your own
before the call. It comes back on the result either way.

## Property bindings on the server

Take a card that receives a post by property and draws it in its own
`render()`:

```ts check
import { html, LitElement } from 'lit';

type Post = { title: string; summary: string };

class XCard extends LitElement {
  static properties = { post: { attribute: false } };
  declare post: Post;
  render() {
    return html`<h2>${this.post.title}</h2>
      <p>${this.post.summary}</p>`;
  }
}
customElements.define('x-card', XCard);
```

A routed template that feeds it by property,
`` html`<x-card .post=${post}></x-card>` ``, serves the card empty:

```text
<!--lit-part vYJeArn6Pos=--><!--lit-node 0--><x-card  defer-hydration></x-card><!--/lit-part-->
```

`@lit-labs/ssr` writes a `.prop=${…}` binding as its part marker and nothing
else — no attribute, no child, no value. Setting the property is an element
renderer's job, and
[`elementRenderers`](/reference/lit-ui-router-ssr/index/interfaces/PrerenderOptions#elementrenderers)
defaults to `[UiViewRenderer, LightElementRenderer]`, which answer for
`ui-view` and for opted-in [light-DOM elements](#light-dom-elements) alone. The
card has no renderer, so nothing on the server sets `post` or runs its `render()`: the
card first draws on the client, once hydration sets the property, and the
served page shows an empty tag where it stands.

Anything the served page has to show arrives as an attribute, as children, or
through a renderer for the element. The shape that keeps one template on both
sides writes the content as the card's children, binds the property over it,
and lets the card project them through a `<slot>`:

```ts
class XCard extends LitElement {
  static properties = { post: { attribute: false } };
  declare post: Post;
  render() {
    return html`<slot></slot>`;
  }
}

const card = (post: Post) =>
  html`<x-card .post=${post}>
    <h2>${post.title}</h2>
    <p>${post.summary}</p>
  </x-card>`;
```

The server emits the children, the `hydrate()` walk described under
[The hydration model](#the-hydration-model) adopts them as the same child part
and sets `post`, and the card keeps the data for its behaviour while the
template owns what shows.

Write the children on both sides. A branch on `isServer` that writes them on
the server alone looks like a way to serve the content without drawing it
twice:

```ts
import { html, isServer } from 'lit';

// ❌ two templates: the client cannot adopt what the server drew
const card = (post: Post) =>
  isServer
    ? html`<x-card .post=${post}>
        <h2>${post.title}</h2>
        <p>${post.summary}</p>
      </x-card>`
    : html`<x-card .post=${post}></x-card>`;
```

The served page carries the children, under a part marker that names the
template that drew them:

```text
<!--lit-part EdxohtX2HMw=--><!--lit-node 0--><x-card  defer-hydration><h2><!--lit-part-->Hello<!--/lit-part--></h2><p><!--lit-part-->A first post.<!--/lit-part--></p></x-card><!--/lit-part-->
```

On the client `isServer` is false, so the enclosing `ui-view` hydrates the
second template, whose own marker would read `vYJeArn6Pos=`, against that one.
The digests differ, `hydrate()` throws on the mismatch, and the view drops
everything the server drew inside it and renders cold. The served card and its
children go, the client draws the empty card in their place, and in development
the console warns that the element could not adopt the server render.

The other answer is a renderer for the card.
[`shadowElementRenderers`](/reference/lit-ui-router-ssr/index/variables/shadowElementRenderers)
is the default list with `@lit-labs/ssr`'s `LitElementRenderer` after it,
which sets the property on the server and draws the card's `render()` into a
declarative shadow root:

```ts
import { prerender, shadowElementRenderers } from 'lit-ui-router-ssr';

await prerender({
  // …
  elementRenderers: shadowElementRenderers,
});
```

With the first card, the one that draws `post` in its own `render()`, the
same property binding now serves the card filled:

```text
<!--lit-part vYJeArn6Pos=--><!--lit-node 0--><x-card  defer-hydration><template shadowroot="open" shadowrootmode="open"><!--lit-part HdSxZ92CImA=--><h2><!--lit-part-->Hello<!--/lit-part--></h2><p><!--lit-part-->A first post.<!--/lit-part--></p><!--/lit-part--></template></x-card><!--/lit-part-->
```

The children stay where the card's `render()` put them, in a shadow root the
browser attaches as it parses, and hydration adopts them there.
`LitElementRenderer` does the same for every `LitElement` on the page,
whether or not it has anything to show on the server, which is the cost the
default avoids.

A shell element needs that list too: a shadow-DOM component that holds
`<ui-view>` in its own template, such as an `<app-root>`. Under the default it
renders as its bare tag, empty, and the views inside it are missing with it.
Under `shadowElementRenderers`, the `<ui-view>` in its shadow root renders,
hydrates and adopts. A list of your own keeps `LitElementRenderer` after
the package's own renderers, `UiViewRenderer` and `LightElementRenderer`: the first renderer that matches a class wins. In development, `prerender()` and
`renderToString()` warn once per tag when a shadow-DOM `LitElement`, or an
unbranded one that overrides `createRenderRoot()`, reaches no renderer that draws it;
`<ui-router>`, whose shadow root is a bare slot, is left out.

## Development and production builds

Like `lit-ui-router`, this package ships two builds and bundlers pick between
them through the `development` export condition — see
[Development and Production Builds](/guides/development-builds) for the
mechanism.

Five warnings can fire during `prerender()`. Two come from the
`ui-router-server/prerender` loop, prefixed `ui-router-server: prerender:`, and
follow that package's build: a path that verdicts `notFound` with no
`otherwise` projection logs a console warning naming that path (`result.warnings`
carries the same list in both builds), and a mount that refuses the first page's
trailing-slash spelling logs one warning naming that page — see
[Static hosts add a trailing slash](#static-hosts-add-a-trailing-slash). Three
more come from `lit-ui-router-ssr`: a registry that holds no `<ui-view>` when
the call starts logs one warning (every view on those pages would render empty),
a shadow-DOM `LitElement` that reaches no renderer logs once per tag, and an
unbranded `LitElement` that overrides `createRenderRoot()` and reaches
no renderer logs once per tag. This package's other ten fire in the browser,
during hydration and adoption (thirteen `lit-ui-router-ssr` development warnings
in total). Plain `node` resolves the development build through the `node` export condition and
warns unless `NODE_ENV=production`; pass `node -C production` or set
`NODE_ENV=production` to silence them.

## Registering the elements

A prerendered page needs the served `<ui-view>`, and `lit-ui-router-ssr/register`
is the one import that defines it. Three shapes cover every app.

### A cold app

It imports `lit-ui-router` and changes nothing. It never draws a document on the
server, so it never needs this package on the client.

### A prerendered app

It imports `lit-ui-router-ssr/register` in place of `lit-ui-router`, ahead of
anything else that registers `<ui-view>`. That entry defines `<ui-router>` and
`<ui-view>` (as
[`withServedRender(UiView)`](/reference/lit-ui-router-ssr/client/functions/withServedRender))
from `lit-ui-router/view`, which loads neither router. A `<ui-router>` that is
already in the document when this import runs therefore has no router yet: its
`uiRouter` is `undefined` until your app assigns one or `bootstrap()` does. If
an entry that brings a router, such as `lit-ui-router/pure`, ran first, it holds
a placeholder that is never started instead. The served views stay asleep and
keep the served markup in the meantime. An element that asks for the router
early with `subscribe: true`, as `TransitionController`, `SrefStatusController`
and `srefHref` do, gets it once it is assigned. A request without `subscribe` is
answered only when it is made: before then it finds no router, or that
placeholder.

Every value the app takes from the router — `UIRouterLit`, `srefHref`,
`srefActiveClass`, `srefAriaCurrent` — comes from `lit-ui-router/pure`, which
registers nothing; the root entry registers the plain `<ui-view>` as a side
effect, which makes this entry throw if it runs first and changes nothing if it
runs after. For the types of the two tags, see [Tag types](#tag-types). Then one
call boots the router and adopts the page:

```ts
import 'lit-ui-router-ssr/register';
import { UIRouterLit, srefHref } from 'lit-ui-router/pure';
import { bootstrap } from 'lit-ui-router-ssr/client';

await bootstrap(router, root, page(router));
```

A `<ui-view>` another class already defined throws, naming both ways out.

The build-time entry that calls `prerender()` needs the DOM shim installed
before anything defines an element. The shim module awaits at its top level, so
a static import beside it evaluates first: lit's Node build installs a registry
of its own, the elements are defined there, and the shim then replaces
`globalThis.customElements` with an empty one. Load the shim and
`lit-ui-router-ssr/register` before the entry starts.
[`serverRouterPlugin`](/reference/lit-ui-router-ssr/vite/functions/serverRouterPlugin)
from `lit-ui-router-ssr/vite` names both as preloads of its prerender worker,
and its
[`definePrerender`](/reference/lit-ui-router-ssr/vite/functions/definePrerender)
calls `prerender()` with the options the entry returns:

```ts
// vite.config.ts
import { createServerRouter } from 'ui-router-server';
import { serverRouterPlugin } from 'lit-ui-router-ssr/vite';

plugins: [
  serverRouterPlugin(createServerRouter({ mounts }), {
    prerender: './src/prerender.ts',
  }),
];

// src/prerender.ts
import { definePrerender } from 'lit-ui-router-ssr/vite';

export default definePrerender(() => ({
  mounts,
  router,
  paths,
  template: page,
}));
```

With no `document` in the options, `definePrerender` puts each page's body
into the built `index.html` in place of its `<!--app-->` marker, and a shell
without one fails the build. A `document` the entry returns wins.

The entry then uses plain static imports; see
[Prerender with Vite](/guides/prerender-with-vite). An entry node runs directly
gets the same order from
`node --import @lit-labs/ssr/lib/install-global-dom-shim.js`.
[`UiViewRenderer`](/reference/lit-ui-router-ssr/index/classes/UiViewRenderer) draws the
served class, and a `<ui-view>` nothing defined on the server renders as an
inert element with an empty part pair — no error, and every page's body
missing. In development `prerender()` warns when the registry holds no
`<ui-view>`.

#### A title per page

Put a `<!--head-->` marker in the `<head>` of `index.html` and return a `head`
hook, whose html takes the marker's place on each page:

```ts
const titles: Record<string, string> = {
  home: 'Home',
  about: 'About & credits',
};

const escapeHtml = (text: string): string =>
  text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

export default definePrerender(() => ({
  mounts,
  router,
  paths,
  template: page,
  head: (_context, router) => {
    const title = titles[router.globals.current.name ?? ''] ?? 'My site';

    return `<title>${escapeHtml(title)}</title>`;
  },
}));
```

The hook gets the page's `context` and the router, still settled on the page. Its
html is written as returned, so escape every title, and return `''` for a page
that needs none; anything but
[html](#what-a-hook-may-return) fails the build. Leave out of the shell any tag the hook returns,
or the page carries both. A shell with no `<!--head-->` marker fails the build
when `head` is given.

`context.path` has no `base`, so a canonical link needs the build's `base` in
front of it. The 404 document runs the hook too, with a probe path in
`context.path`, so read the title from the router and leave the canonical link
out when `context.file` is `404.html`.

A `document` hook builds the whole page, its head included, so passing both
throws. A script that passes a `document` to write
[a whole page from a string](#a-page-from-a-string) therefore can't use `head`
for its other pages.

[Prerender with Vite](/guides/prerender-with-vite#give-each-page-its-own-title)
works through a whole site: the output, the title on later navigations, and a
head written with Lit.

### An app with its own registry

It imports `lit-ui-router/pure`, which registers nothing, and defines the served
class under a tag of its own:

```ts check
import { UiView } from 'lit-ui-router/pure';
import { withServedRender } from 'lit-ui-router-ssr/client';

customElements.define('app-view', withServedRender(UiView));
```

The result extends core's `UiView`, so an enclosing view adopts it as a parent.
`UiViewRenderer` answers for the `ui-view` tag, so a tag of your own needs a
renderer of your own.

[`lit-ui-router-effect`](/packages/lit-ui-router-effect) from 0.1.1 and
[`lit-ui-router-mobx`](/packages/lit-ui-router-mobx) from 1.0.2 import `lit-ui-router/pure`,
so they register nothing and compose with any of the three.

### Tag types

No `lit-ui-router-ssr` entry declares types for `<ui-router>` and `<ui-view>`,
because those depend on your router. A core app that takes its names from
`lit-ui-router/pure` alone adds them with one type-only line, whether it loads
`lit-ui-router-ssr/register` or the server entry:

```ts
import type {} from 'lit-ui-router/register';
```

It adds no code and registers nothing. What each way of adding the types gives
you:

| What the app adds                              | `tsc`                                                      | lit-analyzer 2.0.3 `--strict`                                    | this repo's template lint                   |
| ---------------------------------------------- | ---------------------------------------------------------- | ---------------------------------------------------------------- | ------------------------------------------- |
| nothing                                        | `TS2339: Property 'fqn' does not exist on type 'Element'.` | `Unknown tag <ui-router>.`, `Unknown tag <ui-view>.`             | unknown tag, binding and attribute problems |
| `import type {} from 'lit-ui-router/register'` | 0 errors                                                   | `Missing import for <ui-router>`, `Missing import for <ui-view>` | 2 × `missing-import`                        |
| `import 'lit-ui-router/register'`              | 0 errors                                                   | 0                                                                | 0                                           |
| the app's own tags file, imported at run time  | 0 errors                                                   | 0                                                                | 0                                           |

The type-only line is enough for `tsc`. A linter that wants a run-time import
for each tag needs one of the last two rows. In a prerendered app, use the tags
file below: it registers nothing, so its import order doesn't matter.

`import 'lit-ui-router/register'` must come after `lit-ui-router-ssr/register`,
where it leaves both tags as they are. Before it, the served register throws
"`<ui-view>` is already defined by another class".

In a multi-page Vite build, that source order is not enough. If another page
imports `lit-ui-router/register` without `lit-ui-router-ssr/register`, the
bundler can run core's registration first on the served page too. The build
passes, and the served page throws the same error in the browser. On Vite 8,
`build.rolldownOptions.output.strictExecutionOrder: true` keeps the source
order.

The first row's `tsc` error is for `document.querySelector('ui-view')?.fqn`. The
same gap also shows as
`Property 'uiRouter' does not exist on type 'HTMLElement'.` on a created
`<ui-router>`, and
`Property 'ui-view' does not exist on type 'HTMLElementTagNameMap'.`

Without `--strict`, lit-analyzer reports 0 problems in every row. With it, 0.16
already reports `Missing import for <ui-router>`.

In a core app, a tags file of your own declares both tags:

```ts
// tags.ts
import type { UIRouterLitElement, UiView } from 'lit-ui-router/pure';

/** @attr name */
export interface UiViewTag extends UiView {
  name: string;
}

declare global {
  interface HTMLElementTagNameMap {
    'ui-router': UIRouterLitElement;
    'ui-view': UiViewTag;
  }
}
```

Import it with `import './tags.js'` in each file whose templates use the tags,
or in a module that file imports. The linters follow imports from the template's
own file, so an import in the app's entry alone still reports `Missing import`;
the same goes for `import 'lit-ui-router/register'`. The tags file can come
before or after `lit-ui-router-ssr/register`.

The `@attr` tag tells lit-analyzer about the `name` attribute. With plain
`UiView` there, `--strict` reports `Unknown attribute 'name'` on
`<ui-view name="main">`.

A core app that imports the root `lit-ui-router` anywhere needs nothing: the
root entry brings the types.

A runtime app imports `lit-ui-router/runtime/tag-map`; without it, the tags have
no types. That import and every `lit-ui-router-ssr` entry type-check in either
order, with and without `skipLibCheck`, as long as the program does not also
load the root `lit-ui-router`.

## On ui-router-runtime

Every entry takes a [`ui-router-runtime`](/packages/ui-router-runtime) router as
well as a `@uirouter/core` one, and imports neither. Build the router from
`lit-ui-router/runtime/pure`, which registers nothing, and import the tag map
once:

```ts
import 'lit-ui-router-ssr/register';
import 'lit-ui-router/runtime/tag-map';
import { bootstrap } from 'lit-ui-router-ssr/client';
import { UIRouterLit } from 'lit-ui-router/runtime/pure';
import { pushStateLocationPlugin } from 'ui-router-runtime/location/push-state';
import { resolvesPlugin } from 'ui-router-runtime/resolves';
import { urlRulesPlugin } from 'ui-router-runtime/url-rules';

const router = new UIRouterLit();
router.plugin(urlRulesPlugin);
router.plugin(pushStateLocationPlugin);
router.plugin(resolvesPlugin);

await bootstrap(router, root, page(router));
```

- **The tag map types the router.** With it, `bootstrap`, `prerender` and
  `renderToString` take the runtime's `UIRouterLit`, and `template` and `payload`
  are handed the runtime's router and transition. Without it they are typed for
  core, and a runtime router does not type-check. It applies to the whole
  program, so a core router does not type-check beside it.
  [`responder`](#response-states) and
  [`settle`](#settling-the-router-on-each-path) take either router in any
  program.
- **`urlRulesPlugin` and a location are required** wherever a url picks the
  state: `settle()`, `prerender()` and `bootstrap()`. On the server,
  [`installServerLocation()`](/packages/ui-router-server#a-server-location-on-ui-router-runtime)
  from `ui-router-server/location/runtime`, which `ui-router-server` exports
  from 0.18, installs both; the one from `ui-router-server/location` loads
  core. With an older `ui-router-server`, install `urlRulesPlugin` and
  `memoryLocationPlugin` from `ui-router-runtime/location/memory` yourself.
- **`resolvesPlugin` supplies resolves.** Without it, a state that declares
  `resolve` throws when it registers, a view's `resolves` holds only
  `$transition$`, and a response handler's `resolves` is empty.
- **`tracePlugin` supplies `router.trace`.** Without it, `registerTraceCategory`
  does nothing and [the hydration trace](#tracing-hydration) stays silent.

A runtime app's bundle leaves `@uirouter/core` out. Most package managers still install it, for
`lit-ui-router`: see [Without core](#without-core).

## The hydration model

A served `<ui-view>` — the class `lit-ui-router-ssr/register` defines the tag
with — arrives asleep. The render passes `deferHydration`, so
every custom element on the page carries Lit's `defer-hydration` attribute,
and while it is there the view renders nothing and holds the nodes the server
drew. One call boots the client:
[`bootstrap`](/reference/lit-ui-router-ssr/client/functions/bootstrap) starts the
router, waits for the boot transition to land, then calls
[`hydrateRoot`](/reference/lit-ui-router-ssr/client/functions/hydrateRoot), which provides
an adopter under the container with core's
[`provideContext`](/reference/lit-ui-router/core/provideContext) and runs one
`hydrate()` walk over it. It resolves once the views that woke have updated:

```ts
import { bootstrap } from 'lit-ui-router-ssr/client';

const { outcome, signature, views } = await bootstrap(
  router,
  root,
  page(router),
);
```

`outcome` is what the root hydrate came to, `adopted` or `cold`. `signature` is a
[`BootstrapSignature`](/reference/lit-ui-router-ssr/client/type-aliases/BootstrapSignature):
`matched`, `elsewhere` or `absent`, comparing the state the boot landed on with
the one the document was drawn for. `views` is a read-only map from each view's
fully qualified name, such as `$default.$default`, to a
[`BootstrapViewReport`](/reference/lit-ui-router-ssr/client/interfaces/BootstrapViewReport):
the view's `AdoptOutcome`, or `pending` for a view the document was drawn with
that had not woken yet. Views are tracked by what they report to the adopter,
so a view in a shadow root counts like any other, and the adopter stays
installed until every drawn view has reported. A document that booted where it
was drawn and adopted none of its drawn views warns once in development.

The cold path is the same call: a container with nothing to adopt, a boot
transition that fails, and a walk that throws all end in a cold render. The
boot also decides mismatches once, against the state it landed on, rather than
once per view. A boot that lands elsewhere adopts the views that match; a view
whose state or url parameters differ from the drawn ones renders cold.

`prerender()` opens every page it renders from a template on a hydration
signature: a JSON data block ahead of the render, carrying this package's
version, the name of the state the router stood on, that state's url
parameter values, the fully qualified name of each `<ui-view>` it drew, and the
resolved values
[`dehydrate` or the `payload` hook](#adopting-the-resolves-on-boot) draws.
It never executes, `hydrate()` walks comments only and reads past it, and every
`<` and `>` in it is written `\u003c` and `\u003e`, so no value can close it.

```text
<script type="application/json" data-lit-ui-router-ssr>{"version":"0.11.0","state":"sheet","params":{"num":"7B"},"views":["$default"]}</script>
```

`hydrateRoot` reads it before it touches the document, and returns `false`
over an emptied container when it finds nothing to adopt, so `bootstrap`, or the
caller's own `render()`, draws the page once:

- **No signature.** A cold client render, a dev server, a page from an earlier
  `prerender()`, or a [page from a string](#a-page-from-a-string) with none of its own.
- **A signature from another release line.** Below 1.0 a minor breaks, so a
  document adopts only on the client's own minor; from 1.0, its own major.
  The development build warns, naming both versions.
- **A signature with no render marker after it.** A minifier that strips html
  comments keeps the block and drops the markers `hydrate()` reads. The
  development build warns.

A container `hydrateRoot` adopts keeps its block.

[`readHydrationSignature`](/reference/lit-ui-router-ssr/client/functions/readHydrationSignature)
returns the parsed
[`HydrationSignature`](/reference/lit-ui-router-ssr/client/interfaces/HydrationSignature),
or `null` when the container holds none or one that does not parse to an
object with a string `version`. Only `version` is typed, so a boot that compares
the state the document was drawn for with the one it booted into narrows
`state` and `params` first.

[`readResolvePayload`](/reference/lit-ui-router-ssr/client/functions/readResolvePayload)
returns the block as a resolve payload, or `undefined` when it carries no
`resolves` or comes from another release line. A boot that calls `hydrateRoot`
itself hands it to `seed` before the router starts.

Every [`uiViewSlot`](/reference/lit-ui-router-ssr/client/variables/uiViewSlot) that walk
reaches wakes the `<ui-view>` it sits in, and the waking view requests
[`adoptUiViewContext`](/reference/lit-ui-router-ssr/client/variables/adoptUiViewContext)
over the standard `context-request` event and hands itself to whichever provider
answers. The mechanics — the boot sequence, the marker protocol, and what a
view with no provider above it does — are in the
[API reference](/reference/lit-ui-router-ssr/) and in
[the package README](https://github.com/simshanith/lit-ui-router/blob/main/packages/lit-ui-router-ssr/README.md#the-client-half).

Each served view reports what its wake came to, once, parent first, in
production as in development. The view dispatches a bubbling, composed
[`ui-view:adopt`](/reference/lit-ui-router-ssr/client/variables/uiViewAdoptEventName) event
whose [`detail`](/reference/lit-ui-router-ssr/client/interfaces/UiViewAdoptDetail) carries
an [`AdoptOutcome`](/reference/lit-ui-router-ssr/client/type-aliases/AdoptOutcome):
`adopted` when its served nodes are the live ones, `fell-back` when a mismatch
or a lost pair dropped them for a cold render, with the cause in `error`, and
`none` when there was nothing to adopt. The
[`onAdopt`](/reference/lit-ui-router-ssr/client/interfaces/HydrateRootOptions) option of
`bootstrap` and `hydrateRoot` receives the same reports for every view the walk
reaches, and for a view in a shadow root its host hydrates after the walk, so a
consumer needs no listener:

```ts
await bootstrap(router, root, page(router), {
  onAdopt: (view, outcome, error) => {
    if (outcome === 'fell-back') report(view, error);
  },
});
```

### Tracing hydration

`@uirouter/core`'s trace logs hydration too, so `router.trace.enable(...)` is the one switch for watching a page wake:

- **`UIVIEW`:** each served view logs its outcome once, through core's `traceUIViewEvent`: `Adopted`, `Fell back` with the cause, or `Rendered cold` for a view with nothing to adopt.
- **`TRANSITION`:** `bootstrap` logs how the boot compared with the document's hydration signature, the state it was drawn for and the state it booted into, and each view's outcome.
- **`RESOLVE`:** `bootstrap` logs which resolves the boot transition adopted from the payload and which re-run on the client.

```ts
router.trace.enable('UIVIEW', 'TRANSITION', 'RESOLVE');
await bootstrap(router, root, page(router));
```

```text
Transition #0-0:         Seeded from payload: adopted [app.contacts.contacts], re-runs []
ui-view: Adopted                        [ui-view#0 lit:$default ($default@(root))] for state='app'
ui-view: Adopted                        [ui-view#1 lit:$default.$default ($default@app)] for state='app.contacts'
bootstrap: adopted, signature matched (drawn for 'app.contacts', booted into 'app.contacts'), views: $default=adopted $default.$default=adopted
```

Core's own lines for those categories interleave with these. Like them, these lines are gated at runtime rather than folded out of the production build, so a deployed page can turn them on.

The trace is a module singleton, so it reaches the prerender script's router too. With `TRANSITION` on there, `prerender` logs one line per listed path: its verdict kind, the state its render landed on, any redirect, and the resolves it dehydrated:

```ts
router.trace.enable('TRANSITION');
await prerender({ router, mounts, paths, outDir, renderShell, dehydrate: {} });
```

```text
prerender: '/contacts' shell, landed 'app.contacts', dehydrated [app.contacts.contacts]
prerender: '/old' redirect, redirect 302 '/contacts'
prerender: '/api/health' delegate
```

The path is as it was listed. A redirect's target is as the host serves it, so under a `base` other than `/` it carries the base and the line says so: `prerender: '/old' redirect, redirect 302 '/solar/contacts' (with base '/solar/')`. The report the caller's own `onPath` receives stays base-free.

#### A dedicated switch

Core's categories also turn on core's own lines. To watch hydration alone, register the `HYDRATION` category with `registerTraceCategory` and enable it by name. It turns on every line above except core's own, and leaves core's categories as they are. Register it right after creating the router, before anything enables it and before `bootstrap`:

```ts
import { bootstrap, registerTraceCategory } from 'lit-ui-router-ssr/client';

registerTraceCategory(router, 'HYDRATION');
router.trace.enable('HYDRATION');
await bootstrap(router, root, page(router));
```

The prerender script does the same with `PRERENDER`, imported from `lit-ui-router-ssr`, for the per-path lines alone.

Core reads every category name through a fixed enum, so on its own an unregistered name such as `'HYDRATION'` shares one key with every other unknown name. `registerTraceCategory` keeps registered names apart by wrapping `router.trace`: the wrapper answers `enable`, `disable` and `enabled` for registered names, including a no-argument `enable()` or `disable()`, and hands everything else to core's trace. Every router registered over the same trace sees the same switches for registered names. A router that never called `registerTraceCategory` reads core's trace unwrapped, and core's imported `trace.disable()` leaves registered names on. Registering one of core's own names, such as `'TRANSITION'`, throws.

### Routed class views

[`UiViewRenderer`](/reference/lit-ui-router-ssr/index/classes/UiViewRenderer) draws a
view through `lit-ui-router`'s own render helper, the one `<ui-view>`'s
`render()` calls, so the served markup and the client's first render share one
source. A routed `LitElement` class, plain or `sticky`, prerenders too:
`lit-ui-router` builds the element and assigns its props, and
`LitElementRenderer` writes it, shadow root included, into the slot `<ui-view>`
places a class in. At the wake the served view hands that element to
`lit-ui-router`, which adopts it instead of building its own, so the element
the server wrote is the element the client keeps. A class that renders into its
own light DOM prerenders into it when it uses
[`LightDomHydrating`](#light-dom-elements), and hydrates those nodes in place.
Without it, the class is written as its bare element, with no shadow root to
hide its render, and renders on the client. A class must be on the
`customElements` registry to prerender.

The served `<ui-view>` markup is internal to this package and `lit-ui-router`
and changes with them. Post-processing of prerendered HTML keys on the
hydration signature block.

### Light-DOM elements

A consumer's own `LitElement` that renders into its light DOM opts in to the
same sleep-then-adopt cycle with
[`LightDomHydrating`](/reference/lit-ui-router-ssr/client/functions/LightDomHydrating).
[`LightElementRenderer`](/reference/lit-ui-router-ssr/index/classes/LightElementRenderer)
draws it on the server as one of `prerender()`'s default renderers, and
[`lightSlot`](/reference/lit-ui-router-ssr/client/variables/lightSlot) marks the hole
at the use site:

```ts check
import { html, LitElement } from 'lit';
import { property } from 'lit/decorators.js';
import { LightDomHydrating, lightSlot } from 'lit-ui-router-ssr/client';

export class AppCard extends LightDomHydrating(LitElement) {
  @property() label = '';

  render() {
    return html`<p>${this.label}</p>`;
  }
}

export const card = (label: string) =>
  html`<app-card .label=${label}>${lightSlot()}</app-card>`;
```

The mixin brands the class it returns, so a subclass stays opted in and the
base class does not; an element that did not opt in is served empty, warns once
per tag in development, and renders cold. The renderer builds the element as `LitElementRenderer` does, then writes
its `render()` where a shadow root would go, with custom elements inside it,
`<ui-view>` included, drawn too. An explicit `elementRenderers` replaces the
default, so keep it in that list, ahead of any `LitElementRenderer`.

`lightSlot` is `uiViewSlot` under a name that does not read as a view. On the
client it wakes the element, parent first, and the element hands itself to the
same adopter a view does, which hydrates its `render()` in place. Each opted-in
element reports a bubbling, composed
[`light-dom:adopt`](/reference/lit-ui-router-ssr/client/variables/lightDomAdoptEventName)
event with the same detail as `ui-view:adopt`; `onAdopt` reports views only.

A hydrate that throws drops that element's served nodes for a cold render,
warning in development. A child the use site writes beside `lightSlot` with
bindings of its own does that every time, because its markers come ahead of
the element's own; static author children are kept. `static styles` do not
apply: a light-DOM element has no shadow root to adopt them into, so it takes
the document's styles.

## How this compares

Two axes separate the hydration models in circulation: where the code that
wakes the markup comes from — imported from the renderer, or provided from
outside it — and how much it wakes at once, the whole tree or one boundary on
demand.

| Model                     | Where the wake code comes from                                                                         | Scope        | Shipped by the framework |
| ------------------------- | ------------------------------------------------------------------------------------------------------ | ------------ | ------------------------ |
| Whole tree, in-renderer   | imported from the renderer — React `hydrateRoot()`, Vue `createSSRApp().mount()`, Solid `hydrate()`    | the page     | yes                      |
| Whole tree, provided      | a provider or a global patch — Angular `provideClientHydration()`, Lit's `lit-element-hydrate-support` | the page     | opt-in                   |
| Per boundary, in-renderer | the renderer schedules it — React Suspense selective hydration, Nuxt `<NuxtIsland>`                    | one boundary | yes                      |
| Per boundary, provided    | a directive or a context provider — Astro `client:*`, Angular `@defer (hydrate on …)`, this package    | one boundary | opt-in                   |

Solid pairs its walk with `data-hk` hydration keys in the markup; Angular's
provider arrives through DI, while Lit's own `@lit-labs/ssr-client` support is
a patch of `LitElement`'s prototype — opt-in, but global once imported. Astro
sits at the far end of the provided column: the island's `client:*` directive
is the whole contract, and the framework inside the island never sees it.

Qwik is the outlier on both axes. It resumes rather than hydrates, so there is
no wake pass at all: the served markup and the serialized state both survive
into the client, and a handler is fetched when its event fires. This package
keeps only the markup; the router rebuilds its state on the first transition,
which is what `bootstrap()` waits for before it hydrates.

In that grid `lit-ui-router-ssr` sits in the per-boundary, provided cell. Each
`<ui-view>` is an island whose trigger is a route match rather than viewport
or idle. The code that wakes it is provided, not imported, so any
`context-request` provider — an `@lit/context` provider, a test harness, a
nested app — can scope or replace the adopter, and the element side reuses
Lit's `defer-hydration` contract unchanged. All of it is in this package:
`lit-ui-router-ssr/register` defines `<ui-view>` with the served class, so an
app that never prerenders carries none of it.

## Measuring the round trip

`lit-ui-router-ssr/testing` counts how many of the server's elements survive
the boot. It imports nothing — no lit, no router — and runs anywhere there is
a DOM. `stampServed(root)` takes every element under `root`, open shadow roots
included, before the client boots; `countRetained(stamp)` returns
`{ served, retained, removed, added }` after it. A hydrated page keeps
`removed` at 0. A view the client rendered over counts its served elements as
removed and its new ones as added; an element a component draws in
`firstUpdated`, or the shadow `<slot>` each `<ui-router>` renders, counts only
as added.

```ts
import { countRetained, stampServed } from 'lit-ui-router-ssr/testing';

const stamp = stampServed(container); // after the prerender is parsed in, before bootstrap()
await bootstrap(router, container, page(router));
expect(countRetained(stamp)).toMatchObject({ removed: 0 });
```

In a browser the stamp and the count must run in the page. Each helper is
self-contained, so its source text is valid page script. In Playwright, an
init script stamps the body when parsing ends, before module scripts run:

```ts
import { countRetained, stampServed } from 'lit-ui-router-ssr/testing';

await page.addInitScript(`
  const stampServed = ${stampServed};
  window.countRetained = ${countRetained};
  document.addEventListener('readystatechange', () => {
    if (document.readyState === 'interactive') window.servedStamp = stampServed(document.body);
  });
`);
await page.goto('/sheet/7B/');
await page.waitForFunction(() => !document.querySelector('[defer-hydration]'));

expect(await page.evaluate('countRetained(servedStamp)')).toMatchObject({
  removed: 0,
});
```

## Releases

<ReleaseDiffPicker name="lit-ui-router-ssr" />

## Further reading

- [API reference](/reference/lit-ui-router-ssr/)
- [Releases](/releases/lit-ui-router-ssr/){target="_self"} — every version, newest first, with its release notes
- [Server-Side Routing guide](/guides/server-route-matching) — the verdicts
  this consumes, and the router hand-off it performs
- [`ui-router-server`](/packages/ui-router-server) — the mount table and its verdicts
- [View fallback content](/guides/view-fallback-content#prerendered-shells-and-server-rendering) —
  what a `<ui-view>` renders in a prerendered shell
- [The Altitude Atlas](https://atlas.lit-ui-router.dev) and
  [its source](https://github.com/simshanith/lit-ui-router/tree/www/atlas/www/atlas.lit-ui-router.dev)
  on `www/atlas` — the dogfood consumer whose prerender build shaped this package
- [Altitude Atlas](https://atlas.lit-ui-router.dev/bricks/?focus=lit-ui-router-ssr) — package size and dependency map
