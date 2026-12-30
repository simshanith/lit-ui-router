---
title: Packages
description: Every package in the lit-ui-router family, grouped by role — a dependency-free UI-Router runtime, the renderer, Effect, MobX and Signals bindings, the Navigation API location plugin, server-side routing verdicts and static prerendering, typed state names and params, development tooling with a transition recorder and panel, directive-aware ESLint rules, and OpenTelemetry spans for transitions — with each package's facets, entry points, API reference and releases
type: index
aside: false
---

# Packages

[`lit-ui-router`](/packages/lit-ui-router) renders the router's views as Lit
components, and [`ui-router-runtime`](/packages/ui-router-runtime) is a headless
router with no dependencies. The other packages layer optional integrations on
`lit-ui-router` or on `@uirouter/core`; each is published and versioned
independently, so you add only the ones you need. The integrations take the
router as a peer; the ESLint plugin peers on `eslint` alone. Each entry lists
its entry points — the import specifiers its `package.json` `exports` map
offers — alongside its facets.

The Effect, MobX and Signals bindings each come as two packages: a
framework-agnostic one for a `@uirouter/core` or `ui-router-runtime` router, and
a Lit one for `lit-ui-router`.
The [Effect](/packages/effect), [MobX](/packages/mobx) and
[Signals](/packages/signals) overviews say which to install.

Apps that stay on another `@uirouter/core` adapter can adopt the `agnostic`
packages without Lit; see [Staying on UI-Router](/guides/staying-on-ui-router).

<!-- package-index -->

<figure class="atlas-thumb">
  <a href="https://atlas.lit-ui-router.dev/bricks/" target="_blank" rel="noopener">
    <img class="light-only" src="https://atlas.lit-ui-router.dev/thumbs/bricks.webp" width="600" height="800" loading="lazy" alt="The companion packages as LEGO bricks, drawn in the round, each seated on the core's baseplate or on the brick it peers, the server on a plate of its own" />
    <img class="dark-only" src="https://atlas.lit-ui-router.dev/thumbs/bricks-dark.webp" width="600" height="800" loading="lazy" alt="The companion packages as LEGO bricks, drawn in the round, each seated on the core's baseplate or on the brick it peers, the server on a plate of its own" />
  </a>
  <figcaption>
    <a href="https://atlas.lit-ui-router.dev" target="_blank" rel="noopener">The Altitude Atlas</a>
    draws each runtime companion as a brick sized by its authored files and
    seated on what it peers, in a model you can turn and explode.
  </figcaption>
</figure>
