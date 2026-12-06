# www

The sites this repo publishes, one directory per domain. Each directory is
normally a workspace package that owns its own content, its own Cloudflare Worker, and its
own worker config; the pipeline that ships them is shared.

| Directory                                                                 | Site                                                                                                                                                                                             |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [`lit-ui-router.dev/`](./lit-ui-router.dev)                               | [lit-ui-router.dev](https://lit-ui-router.dev) — the VitePress docs site and the Cloudflare Worker that serves it                                                                                |
| [`atlas.lit-ui-router.dev/`](./atlas.lit-ui-router.dev)                   | [atlas.lit-ui-router.dev](https://atlas.lit-ui-router.dev) — the Altitude Atlas, the drawing set that surveys this repo; an example promoted to a site                                           |
| [`release-ledger.lit-ui-router.dev/`](./release-ledger.lit-ui-router.dev) | [release-ledger.lit-ui-router.dev](https://release-ledger.lit-ui-router.dev) — the release-ledger worker: `POST /claims` takes OIDC claims from GitHub Actions, and its queue folds them into D1 |
| [`release-diffs.lit-ui-router.dev/`](./release-diffs.lit-ui-router.dev)   | No hostname — the release-diffs worker: each version pair's `npm diff`, built once by a `ReleaseDiff` Durable Object into R2, for the docs worker's service binding                              |

## Adding a site

A new site is a package under `www/<domain>/`, named for the domain it serves:

- **Package name.** Site packages take the `@www/` scope — `@www/<domain>` — the
  way `@tools/*` mirrors `tools/`. The root [`.npmrc`](../.npmrc) points that
  scope at an RFC 6761 `.invalid` host, so a forgotten `workspace:*` fails loudly
  instead of resolving to a public-npm squatter.
- **Worker config.** Its own `wrangler.jsonc`, beside the package's `worker/`
  entry point and its static assets. The deploy runs from the repo root, so the
  path is named explicitly rather than found by walking up. A `cloudflare.config.ts`
  in its place makes the package a `cf` project, deployed from the package
  instead (see [`DEPLOY.md`](./DEPLOY.md#cf-setup)).
- **Trigger config.** An entry in
  [`workers-builds-triggers.config.jsonc`](../tools/workers-builds/workers-builds-triggers.config.jsonc)
  whose `build_command` and `deploy_command` name the shared
  [`cloudflare-build.ts`](../tools/workers-builds/cloudflare-build.ts) and
  [`cloudflare-deploy.ts`](../tools/workers-builds/cloudflare-deploy.ts), plus the
  build environment variables that script expects.

## Shared conventions

Every site deploys through Cloudflare Workers Builds, and every trigger points at
the two scripts in [`tools/workers-builds`](../tools/workers-builds) rather than
holding the build and deploy steps inline. A trigger holds one command for every
branch it matches, so inlined steps mean a branch cannot change them — and a
package-manager change or a moved worker config is exactly a branch that needs
to change them. Pinning the script path instead lets the steps differ per branch
while the declared value stays constant, so divergence never reads as drift and
never needs an `--apply` to test. The same package diffs the config against the
live triggers
(`pnpm check:workers-builds`) and reports it as the non-gating `workers-builds
(triggers)` check run.

`atlas.lit-ui-router.dev/` deviates from all of that, and the deviation is the
point: the atlas began as an example and grew into a site, so it is not an
`@www/` workspace package at all. Like the tutorials under `examples/`, it
installs its app with its own npm lockfile against the published
`lit-ui-router` at a version floor, which is what keeps it honest about the
package a reader would actually install. It is deployed today by direct upload
to Cloudflare Pages rather than through the shared trigger config, and moving it
onto a Worker under Workers Builds is planned.

The current deployment guide for the shared pipeline and
[`lit-ui-router.dev`](./lit-ui-router.dev) is [`DEPLOY.md`](./DEPLOY.md). Future
sites can add their own guide when their deployment details differ.

What the Workers report about each request, and where it goes, is
[`OBSERVABILITY.md`](./OBSERVABILITY.md).
