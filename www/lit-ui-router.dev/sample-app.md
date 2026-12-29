---
title: Sample App
description: Overview and live mounts of the lit-ui-router sample app — a webmail and contacts client built in Vanilla, MobX, Effect, and Signals variants
type: index
---

# Sample App

The sample app is a **webmail + contacts client** that puts lit-ui-router's
guides together in one running application: nested and named views, protected
routes with a login flow, lazy-loaded feature modules, sticky states, unsaved-changes
guards, 404 handling, and a live feature-flags panel for switching location
plugins.

Authentication is mocked locally — pick any user and enter `password` to sign
in.

<llm-exclude>

<SampleAppMap />

</llm-exclude>

<llm-only>

A figure here draws the app's main states over a simulated router, in the style
of the [`ui-router-devtools`](/packages/ui-router-devtools) Map. Its states,
each with its URL and the `<ui-view>` it fills:

- `home` (`/home`), in the app's unnamed view
- `login` (`/login`), in the app's unnamed view
- States marked `data.requiresAuth`:
  - `mymessages` (`/mymessages`), in the app's `mymessages` view
    - `mymessages.messagelist` (`/:folderId`), in `messagelist`
      - `mymessages.messagelist.message` (`/:messageId`), in `messagecontent`,
        beside `messagelist`
    - `mymessages.compose` (`/compose`), in place of `mymessages`
  - `contacts` (`/contacts`), in the app's `contacts` view
    - `contacts.contact` (`/:contactId`), in the unnamed view inside `contacts`
      - `contacts.contact.edit` (`/edit`), in place of `contacts.contact`
  - `prefs` (`/prefs`), in the app's unnamed view

</llm-only>

The Map draws three rows of the table below:

- **Route guards & login redirect.** The dashed `data.requiresAuth` frame holds
  `mymessages`, `contacts`, and `prefs`. Enter one while signed out and the
  `onBefore` hook redirects to `login` along a dashed edge, with the URL kept.
  Signing in carries on to the state you asked for.
- **Named views.** The panel under the Map nests what each active state renders
  inside the `<ui-view>` it targets. `message` fills `messagecontent` beside
  `messagelist`, `compose` takes over `mymessages`, and `edit` replaces
  `contact`.
- **Unsaved-changes guard (`uiCanExit`).** Leaving `compose` or `edit` is
  refused once, as when you decline the app's confirmation, and its frame turns
  red.

The Map leaves out `welcome`, `contacts.new`, the message permalink, and the 404
state, and it doesn't model lazy loading, sticky states, or deep state redirect.

## What it demonstrates

| Feature                                                                 | Source file                                                                                                                                                                                                                                                                                                                                                                              | Guide                                                                                                                        |
| ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Route guards & login redirect                                           | [`requiresAuth.hook.ts`](https://github.com/simshanith/lit-ui-router/blob/main/apps/sample-app-shared/src/app/global/requiresAuth.hook.ts), [`Login.ts`](https://github.com/simshanith/lit-ui-router/blob/main/apps/sample-app-shared/src/app/main/Login.ts)                                                                                                                             | [Route Guards](./guides/route-guards)                                                                                        |
| Lazy-loaded `.**` future states                                         | [`main/states.ts`](https://github.com/simshanith/lit-ui-router/blob/main/apps/sample-app-shared/src/app/main/states.ts)                                                                                                                                                                                                                                                                  | [Routed Components](./guides/routed-components#lazy-load-a-whole-feature-with-a-future-state)                                |
| Named views (`mymessages`, `contacts`, `messagelist`, `messagecontent`) | [`App.ts`](https://github.com/simshanith/lit-ui-router/blob/main/apps/sample-app-lit-vanilla/src/app/main/App.ts), [`MyMessages.ts`](https://github.com/simshanith/lit-ui-router/blob/main/apps/sample-app-shared/src/app/mymessages/MyMessages.ts), [`mymessages/states.ts`](https://github.com/simshanith/lit-ui-router/blob/main/apps/sample-app-shared/src/app/mymessages/states.ts) | [Named Views](./guides/named-views)                                                                                          |
| Unsaved-changes guard (`uiCanExit`)                                     | [`contacts/EditContact.ts`](https://github.com/simshanith/lit-ui-router/blob/main/apps/sample-app-shared/src/app/contacts/EditContact.ts)                                                                                                                                                                                                                                                | [Component Lifecycle Hooks](./guides/component-lifecycle#uicanexit-confirm-or-block-navigation)                              |
| Sticky states & deep state redirect                                     | [`contacts/states.ts`](https://github.com/simshanith/lit-ui-router/blob/main/apps/sample-app-shared/src/app/contacts/states.ts), [`mymessages/states.ts`](https://github.com/simshanith/lit-ui-router/blob/main/apps/sample-app-shared/src/app/mymessages/states.ts)                                                                                                                     | [`@uirouter/sticky-states`](https://github.com/ui-router/sticky-states), [`@uirouter/dsr`](https://github.com/ui-router/dsr) |
| Location plugins & runtime switching                                    | [`prefs/FeatureFlagsPanel.ts`](https://github.com/simshanith/lit-ui-router/blob/main/apps/sample-app-shared/src/app/prefs/FeatureFlagsPanel.ts)                                                                                                                                                                                                                                          | [Location Plugins](./guides/location-plugins)                                                                                |
| Unmatched URLs & server verdicts                                        | [`main/NotFound.ts`](https://github.com/simshanith/lit-ui-router/blob/main/apps/sample-app-shared/src/app/main/NotFound.ts), [`routes.ts`](https://github.com/simshanith/lit-ui-router/blob/main/apps/sample-app-routes/src/routes.ts)                                                                                                                                                   | [Unmatched URLs (404)](./guides/unmatched-urls), [Server-Side Routing](./guides/server-route-matching)                       |
| Typed state names                                                       | [`registry/states.ts`](https://github.com/simshanith/lit-ui-router/blob/main/apps/sample-app-shared/src/registry/states.ts), [`contacts/states.ts`](https://github.com/simshanith/lit-ui-router/blob/main/apps/sample-app-shared/src/app/contacts/states.ts)                                                                                                                             | [`ui-router-registry`](/packages/ui-router-registry)                                                                         |

### Devtools and visualizer

The sample app loads the `ui-router-devtools` panel, showing the state tree and
each transition. Append `?feature-enable-visualizer=true` to any mount's URL to
also load [`@uirouter/visualizer`](https://github.com/ui-router/visualizer) (add
`&feature-enable-devtools=false` to run the visualizer on its own).

### API viewer

Append `?feature-enable-api-docs=true` to show an API viewer below the app. It
reads `lit-ui-router/custom-elements.json` and lists the properties,
attributes, and events of the elements `lit-ui-router` defines. It is off by
default.

## Live mounts

The same routing table is deployed in four client-state variants (all behind the
same route-aware edge worker) plus a hash-location build; the spectrum levels
refer to the server-support spectrum in the exhibits below:

| Mount                                                    | Spectrum level | Client state & routing                                                                                                                                                                 |
| -------------------------------------------------------- | -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| <a href="/app" target="_self">`/app`</a>                 | 3+4            | **Vanilla** (`TransitionController`) — flagship route-aware server (shell for real routes, computed 302s, real 404s).                                                                  |
| <a href="/app-mobx" target="_self">`/app-mobx`</a>       | 3+4            | **[MobX](./packages/lit-ui-router-mobx)** — identical routes and server verdicts, with client state in MobX stores.                                                                    |
| <a href="/app-effect" target="_self">`/app-effect`</a>   | 3+4            | **[Effect](./packages/lit-ui-router-effect)** — identical routes and server verdicts, with client state in `SubscriptionRef`s.                                                         |
| <a href="/app-signals" target="_self">`/app-signals`</a> | 3+4            | **[Signals](./packages/signals)** — identical routes and server verdicts, with client state in TC39 Signals via `@lit-labs/signals`.                                                   |
| <a href="/app-hash" target="_self">`/app-hash`</a>       | 1              | **[Hash location](./guides/location-plugins#hash-urls)** — the route lives in the fragment, so the server serves the shell at **200** at the mount root and needs no routing verdicts. |

### Server-semantics exhibits

Four additional `noindex` mounts deploy the same app behind different server
configurations so you can compare each point on the
[server-support spectrum](./guides/server-route-matching#the-server-support-spectrum)
side by side:

| Mount                                                                | Spectrum level | What it shows                                                                                                                                                                                                |
| -------------------------------------------------------------------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| <a href="/not-found-naive" target="_self">`/not-found-naive`</a>     | 2              | The **anti-pattern baseline**: every path answers **200** with the shell, no matching at all — the soft-404 fallback most SPAs ship. `noindex`.                                                              |
| <a href="/not-found-spa" target="_self">`/not-found-spa`</a>         | 4              | **Shell-at-404**: real routes serve the shell at **200**; only a genuine miss serves the app shell at an honest **404**, where the client renders its in-app 404 view. `noindex`.                            |
| <a href="/simulated-routing" target="_self">`/simulated-routing`</a> | 5              | Every verdict computed by a **real headless `@uirouter/core` router** replaying the URL per request — redirects and `otherwise()` run as real rules. `noindex`.                                              |
| <a href="/full-stack-app" target="_self">`/full-stack-app`</a>       | 5              | The same replay running the client's **`requiresAuth` hook**: a protected url answers the shell at **403** signed out and **200** signed in, read from a cookie the app mirrors its sign-in into. `noindex`. |

## Two axes, one app

Across the routing axis — `/app`, `/app-hash`, and the four exhibits above —
the mounts differ only in the HTTP **verdict** a URL earns (`/app`, `/app-mobx`,
`/app-effect`, and `/app-signals` share the same route table and verdicts,
varying only client-state bindings). The [Server-Side Routing guide](./guides/server-route-matching) is
the deep dive on that routing axis.

How the page body is rendered is a separate choice: it does not change which
status or redirect a URL gets. The sample app mounts are
**client-rendered** throughout; build-time prerendering
([Prerender with Vite](./guides/prerender-with-vite),
[Prerender with Eleventy](./guides/prerender-with-eleventy)) and request-time
server rendering
([Rendering one page per request](/packages/lit-ui-router-ssr#rendering-one-page-per-request))
live in [`lit-ui-router-ssr`](/packages/lit-ui-router-ssr).

## Source

The repository's lint runs the
[`eslint-plugin-lit-ui-router`](/packages/eslint-plugin-lit-ui-router) rules
over every app. Compare the four client-state entry points side by side against
the shared routing and UI layers:

- **Vanilla app** —
  [`apps/sample-app-lit-vanilla`](https://github.com/simshanith/lit-ui-router/tree/main/apps/sample-app-lit-vanilla)
- **MobX app** —
  [`apps/sample-app-lit-mobx`](https://github.com/simshanith/lit-ui-router/tree/main/apps/sample-app-lit-mobx)
- **Effect app** —
  [`apps/sample-app-lit-effect`](https://github.com/simshanith/lit-ui-router/tree/main/apps/sample-app-lit-effect)
- **Signals app** —
  [`apps/sample-app-lit-signals`](https://github.com/simshanith/lit-ui-router/tree/main/apps/sample-app-lit-signals)
- **Shared app implementation** —
  [`apps/sample-app-shared`](https://github.com/simshanith/lit-ui-router/tree/main/apps/sample-app-shared)
- **Shared routing projection** — the route, redirect, and mount tables the edge
  worker imports:
  [`apps/sample-app-routes`](https://github.com/simshanith/lit-ui-router/blob/main/apps/sample-app-routes/src/routes.ts)
- **Edge worker** — turns each verdict into HTTP:
  [`www/lit-ui-router.dev/worker/index.ts`](https://github.com/simshanith/lit-ui-router/blob/main/www/lit-ui-router.dev/worker/index.ts)
