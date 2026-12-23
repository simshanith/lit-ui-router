# Prerender as a Vite build environment

A design sketch for `ui-router-server/vite`. Nothing here is scheduled. It
answers one question: if the build-time prerender script later moves from the
dev-style environment of PR #2822 to a real Vite build environment, what does
that look like, and what must 0.16 avoid promising so the move stays open?

The sketch reads PR #2822 at `0fc5fda05`, and Vite 7.3.7 and 8.4.1, the two
versions the catalog in `pnpm-workspace.yaml` installs. The published peer
range is `^7.0.0 || ^8.0.0`.

Each claim carries one of three labels:

- **Measured**: run in a scratch prototype outside the repo, on Vite 7.0.0,
  7.3.7, and 8.4.1 unless a version is named. [Appendix A](#appendix-a-the-prototype)
  describes the prototype and what it leaves out.
- **Read**: taken from Vite's source or docs, or another project's source,
  at the path cited.
- **Inferred**: a conclusion drawn from the other two.

## Summary

- The target is a build environment that Vite bundles and a worker thread then
  imports. It removes the workarounds in #2822 and every limit the PR lists,
  and it brings problems of its own that come with bundling.
- Two of the three items 0.16 promises survive the move. The third does
  not: a build environment runs lifecycle hooks for user plugins, and so does
  the fix issue #3013 already tracks. That promise needs new wording before
  #2822 merges, and [section 3](#3-compatibility-with-the-016-contract) has
  it.
- Vite's docs say app builds become the default in a future major and name
  no version. Nothing on Vite's 9.0 milestone makes that change. The target
  shape does not wait for it: it runs today on Vite 7.0 and later, in a plain
  `vite build`, a `vite build --app`, and the JavaScript `build()` API.

## Where #2822 stands

The plugin's `closeBundle` hook, in the client build, resolves a second Vite
config with `command: 'serve'`, constructs a server `DevEnvironment` from it,
and answers a worker thread's `ModuleRunner` requests over a `MessagePort`.
The environment gets the user's plugins reduced to `name`, `enforce`,
`resolveId`, `load`, and `transform`. App code evaluates only in the worker
(`packages/ui-router-server/src/vite.ts` and `prerender-thread.ts` at
`0fc5fda05`).

## 1. Target shape

### Config the plugin injects

The plugin's `config` hook registers one environment when the command is
`build` and `prerender` is set. Vite's defaults for a server consumer already
set `build.ssr: true`, `build.minify: false`, and `build.emitAssets: false`
(**Read**: `resolveBuildEnvironmentOptions`, `dist/node/chunks/node.js:35019`
in 8.4.1, `config.js:33637` in 7.3.7), so the plugin states only what differs:

```ts
config(_user, { command }) {
  if (command !== 'build' || job === undefined) return;

  return {
    environments: {
      [environmentName]: {
        consumer: 'server',
        // Every bare import loads from node at run time, as in #2822.
        resolve: { external: true },
        build: {
          outDir: bundleDir,
          emptyOutDir: true,
          copyPublicDir: false,
          rollupOptions: {
            // One entry per preload, then the script: the worker imports them in order.
            input: { 'preload-0': preloadEntry, entry: job.entry },
            output: { format: 'es', entryFileNames: '[name].mjs' },
          },
        },
      },
    },
  };
}
```

`rollupOptions` is the spelling both majors accept; Vite 8 aliases it to
`rolldownOptions` (**Measured**). The prototype also sets `build.ssr` and
`build.minify` explicitly, and turns `resolve.external` on in one variant
only; its other runs leave externals to Vite's default for a server build,
which externalises an installed package and bundles a linked one.

### Where the bundle goes

Into a private directory inside the project, removed once the script has run.
The prototype uses `node_modules/.proto-prerender`; Vite's `cacheDir` is the
natural home. The directory has to sit inside the project tree, because the
bundle keeps its bare imports and node resolves them from the chunk's own
location (**Measured** for a directory under the root's `node_modules`).
Astro does the same with a `.prerender/` directory it deletes after generating
pages (**Read**: `packages/astro/src/core/build/static-build.ts`).

### What triggers the build

Vite has two build modes, and the plugin needs a trigger in each.

- **App build** (`builder` set, or `vite build --app`). Vite sets up every
  configured environment. The plugin's `buildApp` hook, with `order: 'post'`,
  builds the client and the prerender environment if nothing has yet
  (`environment.isBuilt`), then runs the script.
- **Legacy build** (plain `vite build`, and the `build()` API). Vite sets up
  the client environment only, so the registered environment is never built.
  The plugin keeps today's trigger, the client build's `closeBundle`, and
  there creates a builder of its own from the build's inline config with
  `builder: {}`, builds the one environment, and runs the script.

`closeBundle` tells the two apart by `getTopLevelConfig().builder`, which is
`undefined` in a legacy build (**Measured**).

The second trigger exists because the first cannot cover every entry point.
`vite build` calls `createBuilder(config, null)` and then `buildApp()`, so
plugin `buildApp` hooks run even in a legacy build, but with only `client` in
`builder.environments`. The `build()` API calls `createBuilder(config, true)`
and `builder.build()`, and never runs a `buildApp` hook (**Read**:
`dist/node/cli.js:1016` and `dist/node/chunks/node.js:35091,35650` in 8.4.1;
`cli.js:624` and `config.js:34121` in 7.3.7. **Measured**).

### How the script runs

Unchanged in outline. One worker thread per build receives the output
directory, the base, the built `index.html`, and the list of entry chunks. It
imports each chunk in order with `import()`, takes the last one's default
export, calls it with `{ outDir, base, shellHtml, write }`, and posts the
`PrerenderResult` back. The `MessagePort` bridge and the `ModuleRunner` are
gone: the worker no longer needs `vite/module-runner`, and Vite's process
serves no module requests while the script runs.

Each preload is its own entry so that the worker, not the bundler, decides
their order. A single entry that imports a preload and then the script does
not work: the bundler hoists the script's external imports above the
preload's code ([section 2](#new-problems)).

### Route discovery and output writing

Neither changes. The script still lists its `paths`, `prerender()` still asks
the route table for each verdict, and `write` still puts pages into the client
build's output directory. The plugin still fails the build on a non-empty
`warnings`. The bundle directory holds JavaScript only and is not part of the
site.

### What the user configures through `environments`

Once the environment's name is public ([question 5](#7-open-questions)),
everything Vite lets an environment override: `define`, `resolve.conditions`,
`resolve.noExternal`, `build.sourcemap`, `build.rollupOptions.plugins`, and
`build.rollupOptions.external`. Top-level options reach the environment
through Vite's own inheritance, so `oxc` or `esbuild`, `css`, `envPrefix`,
`resolve.dedupe`, and `resolve.extensions` apply without the plugin copying
them. The plugin keeps `input`, `outDir`, and `output.format` for itself.

### What the prototype shows

One fixture, one prerender script that imports a virtual module from a
stateful plugin, a virtual module from a server-only plugin, a `.cjs` module,
two stylesheets, two images, and an external package. All **Measured**, with
the same result on Vite 7.0.0, 7.3.7, and 8.4.1:

| Check                                                                       | Result                                                               |
| --------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `vite build`, `build()`, and `createBuilder().buildApp()` without `builder` | script runs, through the nested builder                              |
| `vite build --app`                                                          | script runs, through the `buildApp` hook                             |
| hooks in the environment                                                    | `mode: 'build'`, `command: 'build'`, `watchMode: false`, `ssr: true` |
| `buildStart`, `buildEnd`, `generateBundle`, `closeBundle` of a user plugin  | run for the environment                                              |
| plugin with `applyToEnvironment: (e) => e.config.consumer === 'server'`     | applies, and its `buildStart` state is set                           |
| `import './a.css'` and `import css from './a.css?inline'`                   | build and run                                                        |
| a `.cjs` module of the app that calls `require('node:path')`                | loads                                                                |
| a plugin in top-level `build.rollupOptions.plugins`                         | runs for the script                                                  |
| a plugin pushed onto `config.plugins` in `configResolved`                   | runs for the script                                                  |
| `define`, `base`, `import.meta.env.MODE`                                    | the build's values                                                   |
| an image the client also imports                                            | same hashed URL as the client build                                  |
| an external package under `node --conditions=custom`                        | resolves with `custom`, one copy                                     |
| a preload that sets a global an external package reads at import            | the package sees it                                                  |
| a plugin error thrown in `load` with a `cause` and an own property          | both reach the caller                                                |
| nested builder, wall time on the fixture                                    | 18 to 19 ms on 8.4.1, 26 to 27 ms on 7.3.7                           |

The timing says only that the nested builder has no large fixed cost. The
fixture has four small plugins and a handful of modules.

## 2. What each workaround and limit becomes

### Workarounds in #2822

| Today                                                                                                                                                                         | Under the target shape                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Calls `DevEnvironment#fetchModule` directly, which Vite documents as not meant to be called manually, because `hot.handleInvoke` drops an error's `cause`.                    | **Removed.** No module is fetched at run time. A plugin error fails the environment's build with its `cause` and own properties intact. Its position differs by bundler: the thrown error itself on Vite 7, `error.errors[0]` on Vite 8 (**Measured**). The plugin normalises that into its own error's `cause`.                                                                                                                                                  |
| Recognises user plugins by identity through a module-level `WeakSet`, and leaves Vite's own plugins out.                                                                      | **Removed.** Vite resolves the environment's plugin list, calls `applyToEnvironment` itself, and adds its own build plugins.                                                                                                                                                                                                                                                                                                                                      |
| Forwards only `name`, `enforce`, `resolveId`, `load`, and `transform`.                                                                                                        | **Removed.** Plugins reach the environment whole.                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Runs a dev environment inside a build: hooks see `mode: 'dev'`, `command: 'serve'`, and `watchMode: true`, while the config a plugin kept from `configResolved` says `build`. | **Removed.** Hooks see a build, in both the environment and the config (**Measured**).                                                                                                                                                                                                                                                                                                                                                                            |
| `this.emitFile` warns and emits nothing.                                                                                                                                      | **Changed, not solved.** `emitFile` works as an API, but Vite deletes every asset from the bundle of an environment whose `build.emitAssets` is off, the default for a server consumer (**Read**: `node.js:32957` in 8.4.1. **Measured**: files emitted in `buildStart` and `load` vanish, one emitted in a later `generateBundle` survives). With `emitAssets: true` they land in the private bundle directory, not the site. See [new problems](#new-problems). |
| Resolves a second config with `command: 'serve'`, silencing its logger so warnings print once.                                                                                | **Changed.** The legacy trigger resolves the build config again instead, three times for two environments (**Measured**). In an app build Vite resolves one config more, for the added environment.                                                                                                                                                                                                                                                               |

### Known limits in #2822

| Today                                                                                                           | Under the target shape                                                                                                                                                                                                                         |
| --------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No lifecycle hook runs for the script. A server-only plugin has had no `buildStart` (issue #3013).              | **Removed.** Every build hook runs for the environment (**Measured**). The cost is in [new problems](#new-problems): hooks with side effects now run once more.                                                                                |
| A stylesheet import fails the build; so does a Vue component with a `<style>` block (issue #3013).              | **Removed** for plain and `?inline` imports (**Measured**). A Vue component is **Inferred** from the same cause; the prototype has none.                                                                                                       |
| A CommonJS module of the app does not load.                                                                     | **Removed** for a `.cjs` module (**Measured**). Rolldown handles it natively on Vite 8, and Vite 7 applies `@rollup/plugin-commonjs`.                                                                                                          |
| Plugins in `build.rollupOptions` and `build.rolldownOptions` do not run.                                        | **Removed** (**Measured** for the top-level option, which the environment inherits).                                                                                                                                                           |
| A plugin pushed onto the resolved plugin list in `configResolved` does not run.                                 | **Removed** (**Measured**).                                                                                                                                                                                                                    |
| `resolve.dedupe`, `resolve.extensions`, `css`, `oxc` or `esbuild`, `envDir`, and `envPrefix` do not carry over. | **Removed.** The environment inherits them (**Read**: Vite's Environment API guide, "Environments Configuration"). `resolve.conditions` and `resolve.mainFields` do not inherit by Vite's own rule, and the user sets them on the environment. |

One limit of the dev-style shape is not in #2822's list. A static asset
import evaluates to its dev URL: on a replica of the PR's environment, with
base `/solar/`, `import logo from './logo.svg'` gives `/solar/src/logo.svg`,
and `?url` gives the same, while the client build writes
`dist/assets/logo-Cpu-ZDYt.svg` (**Measured**, on a replica that resolves its
config and constructs its `DevEnvironment` as `createPrerenderEnvironment`
does, without user plugins). A prerendered page that renders an imported image
therefore points at a file the build never writes. The build environment gives
the hashed URL the client build uses (**Measured**).

### New problems

- **Lifecycle hooks with side effects run again.** A plugin that uploads,
  copies, or cleans in `writeBundle` or `closeBundle` now does so for the
  prerender environment too. A plugin that guards on `build.ssr` skips it,
  since the environment's config has `build.ssr: true` (**Measured** for the
  config value; the skip is **Inferred**). Any build with more than one
  environment has this rule.
- **Plugin instances and state.** In a legacy build the nested builder
  loads the config file again, so every user plugin in the prerender
  environment is a new instance with none of the client build's state
  (**Measured**: instance 1 builds the client, instance 4 the script). In an
  app build Vite gives each environment its own instance unless the plugin
  sets `sharedDuringBuild` or the app sets `builder.sharedPlugins`
  (**Measured**: with `sharedDuringBuild`, one instance serves both and its
  state crosses). Vite's 9.0 milestone carries an issue to make
  `sharedPlugins` the default.
- **`config` and `configResolved` run more often.** Three more times in a
  legacy build, once more in an app build (**Measured**).
- **Bundling reorders side effects against externals.** A module of the app
  that sets a global, imported before a package that reads the global at
  import time, works under a module runner and fails in a bundle: the
  bundler hoists the external import above the module's code (**Measured**,
  with one entry that imports both). Separate entries imported in sequence
  fix it for preloads, which is why the target shape bundles each preload on
  its own. A script that does this inside its own import graph has to move
  the setup into a preload.
- **`import.meta.url` names the chunk.** A module that reads a file next to
  its source through `import.meta.url` or `import.meta.dirname` finds the
  bundle directory instead (**Measured**).
- **Stack traces need source maps.** An error in the script points into the
  bundle unless the environment builds with `sourcemap` and the worker
  enables source map support. Not prototyped.
- **Linked packages.** Without `resolve.external: true`, Vite bundles a
  package that is symlinked from outside `node_modules`, as a workspace
  sibling is. With it, the package stays external (**Measured**). The config
  in [section 1](#1-target-shape) keeps `external: true`, the rule #2822 has.
- **Assets only the script imports.** Their URL is in the HTML and their
  file is nowhere (**Measured**). The fix is `emitAssets: true` plus a copy
  into the client output, which Astro and the Cloudflare plugin both do
  (**Read**: `ssrMoveAssets` in Astro's `static-build.ts`;
  `packages/vite-plugin-cloudflare/src/build.ts`).
- **`vite build --watch`.** The inline config the nested builder copies
  carries `build.watch`, so the nested build would return a watcher. The
  legacy trigger has to clear it. In an app build the `buildApp` hook
  returns before any rebuild. The Cloudflare plugin refuses `--watch`
  outright (**Read**: `src/plugins/config.ts`). Not prototyped.
- **Order against other `buildApp` hooks.** Post hooks run in plugin order
  (**Read**: `getSortedPlugins('buildApp')` in `createBuilder`). An adapter
  that packages the client output in its own post hook has to come after
  `serverRouterPlugin`.
- **A plugin that sets `builder` cannot be the only trigger.** If the
  plugin returns `builder: {}` from `config`, `vite build` builds both
  environments, but `build()` still builds the client alone and never calls
  `buildApp` (**Measured**: the script silently does not run).

## 3. Compatibility with the 0.16 contract

0.16 promises three things and keeps the environment's name and settings
private. The private part is compatible with the target as it stands: a later
minor can publish a name or add an option to choose one, and both are
additions.

| Promised in 0.16                                      | Target shape                     |
| ----------------------------------------------------- | -------------------------------- |
| A separate server environment, matched by `consumer`. | **Keeps.**                       |
| User lifecycle hooks do not run in it.                | **Breaks.** Reword for 0.16.     |
| On by default, with no switch.                        | **Keeps**, with tighter wording. |

### A separate server environment, matched by `consumer`

Kept. The environment has `consumer: 'server'`, Vite itself asks
`applyToEnvironment` about it, and `environment.config.consumer === 'server'`
selects it in both shapes (**Measured**).

One addition makes the advice exact. Today the environment's config says
`command: 'serve'`; under the target it says `build`. A plugin that matches on
`consumer` together with `command` or `mode` changes sides in the move. The
guide can say: match on `consumer` alone.

### User lifecycle hooks do not run in it

Broken by the target, where every build hook runs for the environment, and
broken sooner by issue #3013, which runs `buildStart` there. A promise that
the next fix contradicts is not worth making.

Two sentences in #2822 state it as fact with no hedge, and both ship in 0.16:

- the guide's "Plugin state" paragraph in
  `www/lit-ui-router.dev/guides/prerender-with-vite.md`: "The script loads
  after the client build has closed, and no lifecycle hook runs for it. State
  a plugin sets in `configResolved` or `buildStart` is there if the plugin
  ran in the client build and didn't clear it in `buildEnd` or `closeBundle`."
- the doc comment on `ServerRouterPluginOptions.prerender` in
  `packages/ui-router-server/src/vite.ts`, which the API reference renders:
  "No lifecycle hook (`configResolved`, `buildStart`, `closeBundle`) runs for
  it: a plugin has the state it held when the client build closed, and one
  that applies to server environments only has had no `buildStart`."

Both also promise something the target takes away without any hook being
involved: that state from the client build is there. Under the target the
script's plugins are separate instances by default.

Proposed wording for the guide paragraph, which keeps the present-tense
description and marks it as this release's behaviour:

> _Plugin state._ In this release the script loads after the client build has
> closed, with no lifecycle hook run for it, and on the client build's copy of
> each plugin. None of that is settled: a later release runs `buildStart` and
> the other build hooks for the script's environment, and may give it its own
> copy of a plugin. A plugin that works either way sets up its state on first
> use, in `resolveId`, `load`, or `transform`, keys it by `this.environment`,
> and does not expect the client build's state.

Proposed wording for the doc comment, which drops the mechanism and keeps
what holds in both shapes:

> It is a server environment of its own, so a plugin's `applyToEnvironment`
> is asked about it; match it with `environment.config.consumer === 'server'`.
> Which lifecycle hooks run for it, and on which copy of a plugin, can change
> in a minor release: set up plugin state on first use in `resolveId`, `load`,
> or `transform`.

### On by default, with no switch

Kept: the script loads through the app's plugins in both shapes, with no
option to load it without them.

Read literally, "no switch" also rules out two options the staged path may
want: a temporary one that selects the build environment
([question 4](#7-open-questions)) and one that names the environment
([question 5](#7-open-questions)). Wording that keeps the promise and leaves
both open: no option loads the script without the app's plugins.

### Other sentences in #2822 that state today's mechanism as fact

None is one of the three promises, but each reads as one and each changes
under the target. All are in the guide's "What the prerender script sees"
section unless noted.

| Sentence in #2822                                                                                                                                    | Under the target                                                                         | Suggested change before merge                                                                                   |
| ---------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| "The script runs once, after the client environment's build and before the `ssr` environment's. It uses the client build's copies of your plugins …" | In an app build, runs after every environment is built, on the environment's own copies. | "The script runs once, after the client build." Drop the rest.                                                  |
| "`this.environment.mode` is `'dev'`, `this.environment.config.command` is `'serve'`, `this.meta.watchMode` is `true`, and `options.ssr` is `true`."  | `'build'`, `'build'`, `false`, `true`.                                                   | Keep as a description of this release and add that only `options.ssr` and `consumer` are meant to be relied on. |
| "`this.emitFile` and `this.getFileName` log a warning and emit nothing."                                                                             | They work; the files are not part of the site.                                           | Say instead that a file emitted for the script is not written to the site.                                      |
| "The build's other options don't carry over, such as `resolve.dedupe` …"                                                                             | They carry over.                                                                         | "don't carry over in this release".                                                                             |
| "A plugin that another one adds to the resolved config, in `configResolved`, doesn't run for the script either."                                     | It runs.                                                                                 | Same qualifier.                                                                                                 |
| The doc comment's "Its Vite `ModuleRunner` fetches modules over a `MessagePort` from a server `DevEnvironment` in Vite's process".                   | No runner, port, or dev environment.                                                     | Move the mechanism to the guide's Details and leave the doc comment with what the script gets.                  |

One paragraph near the top of that section would carry the whole contract,
and then the rest of the section can stay a plain description of this release:

> **What you can rely on.** The script loads in a server environment of its
> own, which a plugin matches with `environment.config.consumer === 'server'`
> and never by name. Your plugins apply to it by default, and no option loads
> the script without them. The rest of this section describes how this
> release does that, and a minor release can change it: the environment's
> name and settings, which lifecycle hooks run for it and on which copy of a
> plugin, and what `command`, `mode`, and `emitFile` look like from inside a
> hook.

The asset URL limit in [section 2](#known-limits-in-2822) belongs in the
guide's list of limits too. It is not a contract matter, but the guide's "A
`?url` import works" is true of loading and not of the value.

### Published types

PR #2822 adds `ViteAlias` and `ViteResolvedPlugin`, and `plugins`, `resolve`,
and `define` on the structural config types. Under the target the plugin
forwards nothing, so those types lose their reason. They describe what the
plugin reads, not what a user passes, so removing them later breaks only code
that imports them by name or builds a structural config by hand. No change is
needed in 0.16; the removal rides the minor that deletes the runner.

## 4. Alternatives

### A. Stay on the dev-style environment

Keep #2822's shape and close its limits one at a time.

- **Costs.** Each limit needs its own emulation of something a build does for
  free. #3013 covers `buildStart`. Asset URLs need a mapping from dev URLs to
  the client build's hashed names, which exists only for assets the client
  also imports. CommonJS, `rollupOptions` plugins, and pushed plugins have no
  fix in sight. The shape leans on `DevEnvironment#fetchModule`, on a `serve`
  config resolved inside a build, and on plugins tolerating module hooks
  without lifecycle hooks. Vite's tracker has a "Bundled dev mode" milestone,
  and a hand-built `DevEnvironment` is exposed to changes there
  (**Inferred**).
- **Gains.** No bundling semantics: module order, `import.meta.url`, and
  stack traces behave as under `node`. No second config load. One instance of
  each plugin, with the client build's state.
- **Precedent.** React Router runs a Vite dev server inside its build as a
  "child compiler", for static analysis only, reloads the config file so the
  child's plugins have independent state, and calls
  `pluginContainer.buildStart({})` on it by hand (**Read**:
  `packages/react-router-dev/vite/plugin.ts`). It does not prerender through
  it: prerendering runs in a post `buildApp` hook, through a Vite preview
  server over the built output (**Read**: `vite/plugins/prerender.ts`).

### B. A real build environment, one code path

The target shape of [section 1](#1-target-shape), with both triggers.

- **Costs.** The [new problems](#new-problems). A behaviour change for every
  plugin author whose plugin touches the script. `createBuilder` and the
  `buildApp` hook are marked experimental in both majors.
- **Gains.** The workarounds and the listed limits go. Asset URLs match
  the client build. Users configure the environment the way Vite documents.
  The code that remains is a `config` hook, two triggers, and the worker.
- **Precedent.** Astro bundles a `prerender` environment, imports the result
  to generate pages, and deletes it (**Read**: `static-build.ts`,
  `vite-build-config.ts`). The `@vitejs/plugin-rsc` static-site example
  imports the built `rsc` entry in a `buildApp` hook and writes pages into the
  client output (**Read**: `packages/plugin-rsc/examples/ssg/vite.config.ts`).
  Nitro builds its environments in a `buildApp` hook and then prerenders
  (**Read**: `src/build/vite/prod.ts`).

### C. Hybrid: the build environment when `builder` is set, today's shape otherwise

- **Costs.** Two shapes to test on two majors, for as long as legacy builds
  exist. What a plugin sees in the script depends on a setting other plugins
  flip: the Cloudflare plugin returns `builder: {}` from its `config` hook
  (**Read**: `src/plugins/config.ts`), so adding it would change how the
  prerender script loads.
- **Gains.** No nested builder. Users who never set `builder` see no change.

### Recommendation

B. It is the only option whose limits shrink without per-limit code, and the
prototype shows it needs nothing from Vite that 7.0 lacks. C is useful as a
staging step and poor as a resting place. A is right only if bundling
semantics turn out to break real prerender scripts in ways preloads cannot
absorb.

What would change the recommendation:

- a real prerender script, such as the `hellosolarsystem-ssr` example or a
  sample app, that fails under bundling for a reason preloads do not fix;
- the nested builder costing seconds on an app with a heavy config, which
  would favour C or a plugin-set `builder`;
- Vite stabilising a supported way to run a module runner inside a build,
  which would remove most of A's risk.

## 5. Vite-version reality

Vite labels the Environment API a release candidate in both majors and plans
to stabilise it "in a future major release", with "potential breaking changes"
(**Read**: the banner on `docs/guide/api-environment*.md` at `v7.3.7` and
`v8.4.1`). Individual members carry `@experimental` in the type declarations.
The table reads those tags from `dist/node/index.d.ts`:

| API                                                                         | 7.3.7                                     | 8.4.1        | Used by |
| --------------------------------------------------------------------------- | ----------------------------------------- | ------------ | ------- |
| `environments`, `consumer`, `build.emitAssets`, `build.createEnvironment`   | no tag                                    | no tag       | both    |
| `applyToEnvironment`                                                        | experimental                              | experimental | both    |
| `DevEnvironment`, `createServerHotChannel`, `ModuleRunner`                  | no tag                                    | no tag       | #2822   |
| `DevEnvironment#fetchModule`                                                | no tag, "not meant to be called manually" | the same     | #2822   |
| `BuildEnvironment`, `ViteBuilder`, `isBuilt`, the `builder.buildApp` option | no tag                                    | no tag       | target  |
| the `builder` config key                                                    | experimental                              | experimental | target  |
| `createBuilder()`                                                           | experimental                              | experimental | target  |
| the `buildApp` plugin hook                                                  | experimental                              | experimental | target  |
| `sharedDuringBuild`, `builder.sharedPlugins`, `builder.sharedConfigBuild`   | experimental                              | experimental | neither |
| `environment.manifest`                                                      | absent                                    | experimental | neither |
| top-level and per-environment `input`                                       | absent                                    | no tag       | neither |
| bundler                                                                     | Rollup 4                                  | Rolldown 1.3 |         |

The `fetchModule` note is in `docs/guide/api-environment-instances.md`.

### What Vite says about app builds becoming the default

One sentence, in `docs/guide/api-environment-frameworks.md` under
"Environments During Build". At `v8.4.1`: "When the `builder` option is set
(even to an empty object `{}`, which is what `vite build --app` does),
`vite build` opts in to building the entire app instead. This will become the
default in a future major." At `v7.3.7` the same sentence reads "would later
on become the default in a future major". The page is unchanged on `main` as
of 2026-12-23. No version is named.

Vite's 9.0 milestone, read the same day, has three open issues that bear on
this and none that makes app builds the default:

- [Default to `builder.sharedPlugins: true`](https://github.com/vitejs/vite/issues/24369)
- [Enable `server.perEnvironmentStartEndDuringDev` and `server.perEnvironmentWatchChangeDuringDev` by default](https://github.com/vitejs/vite/issues/24370)
- [Run `applyToEnvironment` before `resolveConfig`](https://github.com/vitejs/vite/issues/23176)

The first of these changes how the target shape behaves: with shared plugins,
one instance of a user plugin serves the client and the script in an app
build, as `sharedDuringBuild` does today.

Vite says nothing about prerender scripts. That the script should be a build
environment is this sketch's inference, from the docs' statement that Vite
builds all environments in a single process, from the projects in
[section 4](#4-alternatives) that do it, and from the prototype.

### Floor

Vite 7.0. The `buildApp` plugin hook is the newest piece the target uses,
7.0.0 has it, and the prototype runs unchanged there (**Measured**). The
published peer range already starts there, so the target needs no peer change.

## 6. A staged path

Minor numbers assume 0.16 ships #2822 and that later steps take one minor
each. On a 0.x line a behaviour change rides a minor.

| Step | Change                                                                                                                                                                                                                                                | Visible to users                                                            | Rides                    |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- | ------------------------ |
| 1    | Reword the guide and the doc comment as in [section 3](#3-compatibility-with-the-016-contract).                                                                                                                                                       | Docs only.                                                                  | 0.16, inside #2822       |
| 2    | Run `buildStart` for the dev-style environment (issue #3013).                                                                                                                                                                                         | Yes: a lifecycle hook runs, CSS imports load. Allowed by step 1's wording.  | 0.17                     |
| 3    | Split loading from running: the worker takes a list of module URLs to import in order, and the runner bridge becomes one producer of that list.                                                                                                       | No.                                                                         | 0.17, or any later minor |
| 4    | Add the build-environment loader behind a temporary opt-in ([question 4](#7-open-questions)). Run the existing `vite-prerender.test.ts` cases and the `lit-ui-router-ssr` build spec on both loaders. Prove it on the `hellosolarsystem-ssr` example. | Opt-in only.                                                                | 0.18                     |
| 5    | Make the build environment the default. Publish the environment's name or the option that sets it. Rewrite the guide's "What the prerender script sees".                                                                                              | Yes, breaking for plugins that depend on today's hook view or shared state. | 0.19                     |
| 6    | Delete the runner bridge, the `WeakSet`, the forwarded-plugin types, and the opt-in.                                                                                                                                                                  | Types only.                                                                 | 0.20                     |
| 7    | When Vite builds apps by default, drop the legacy trigger and raise the peer floor to that major.                                                                                                                                                     | Peer range.                                                                 | With that Vite major     |

Steps 2 and 3 are independent of the decision between A and B: both are worth
having if the dev-style shape stays.

## 7. Open questions

1. **How should 0.16 word the lifecycle promise?**
   - (a) Keep it as a promise. #3013 then breaks it in the next minor.
   - (b) Describe today's behaviour and say it will change, with the wording
     in [section 3](#user-lifecycle-hooks-do-not-run-in-it). **Recommended.**
   - (c) Say nothing about lifecycle hooks. Plugin authors then learn of the
     missing `buildStart` only by hitting it.

2. **Which shape is the long-term one?**
   - (a) The dev-style environment, fixed limit by limit.
   - (b) A build environment with one code path. **Recommended.**
   - (c) A hybrid keyed on `builder`.

3. **In a legacy build, what builds the environment?**
   - (a) A builder the plugin creates in the client's `closeBundle`.
     **Recommended**: it covers `vite build` and `build()` alike, and leaves
     the user's build mode alone. It costs three extra config resolves.
   - (b) The plugin returns `builder: {}` and turns every build into an app
     build, as the Cloudflare plugin, React Router, Nitro, and Astro do. The
     `build()` API then skips the script silently, so (a) is still needed
     behind it.
   - (c) Require `builder` or `--app` for prerendering. Breaks every current
     user's build command.

4. **How does the build environment reach users first?**
   - (a) A temporary opt-in for one minor, then the default.
     **Recommended**: the change alters what every plugin sees, and one minor
     of real use is cheap.
   - (b) Automatically, whenever `builder` is set. No new option, but the
     switch is someone else's.
   - (c) As the default in one step.

5. **What is the environment called once users configure it?**
   - (a) The current private name, published as is.
   - (b) `prerender`, the name Astro uses. Short, and shared with any other
     tool that registers the same name in the same config.
   - (c) A plugin option with a namespaced default. **Recommended**: a user
     who needs `environments[name]` chooses the name, and nobody else has to
     learn one.

6. **Which imports stay external?**
   - (a) Every bare import, through `resolve.external: true`, as in #2822.
     **Recommended**: node loads each dependency once, with its own
     conditions, and a linked workspace package behaves like an installed one.
   - (b) Vite's default for a server build, which bundles linked packages.
   - (c) Vite's default, with the choice documented as the user's through
     `environments`.

7. **What happens to assets only the script imports?**
   - (a) Nothing: `emitAssets` stays off, and the guide says an asset needs a
     client import to have a file. **Recommended** for the first cut.
   - (b) `emitAssets: true` and a copy into the client output, as Astro and
     the Cloudflare plugin do.

## Appendix A: the prototype

The prototype is a scratch project outside the repo: an `index.html`, a
client entry, a prerender script, one preload, a config with two probe plugins
in `plugins` and one under `build.rollupOptions`, and a 90-line plugin that
implements [section 1](#1-target-shape) with path inputs for the preloads. It
uses none of this repo's packages. Vite 7.3.7 and 8.4.1 come from the main
checkout's install, and 7.0.0 from a fresh `npm install` in a scratch
directory.

The two triggers, as the prototype has them. `runScript` starts the worker
with the entry chunks' URLs and resolves with what the script returns:

```ts
buildApp: {
  order: 'post',
  async handler(builder) {
    const environment = builder.environments[environmentName];

    // A legacy `vite build` calls this hook too, with only `client` set up.
    if (!environment || builder.config.builder === undefined) return;

    const { client } = builder.environments;

    if (!client.isBuilt) await builder.build(client);
    if (!environment.isBuilt) await builder.build(environment);

    await runScript(builder.config, client, environment);
  },
},
closeBundle: {
  order: 'post',
  sequential: true,
  async handler(error) {
    if (error || this.environment.name !== 'client') return;

    const config = this.environment.getTopLevelConfig();

    // In an app build the `buildApp` hook runs the script.
    if (config.command !== 'build' || config.builder !== undefined) return;

    const builder = await createBuilder(
      { ...config.inlineConfig, builder: {}, logLevel: 'warn' },
      false,
    );
    const environment = builder.environments[environmentName];

    await builder.build(environment);
    await runScript(config, this.environment, environment);
  },
},
```

Each configuration ran as `vite build`, `vite build --app`, `build()`, and
`createBuilder().buildApp()`. Variants turned on `sharedDuringBuild`, a plugin
pushed in `configResolved`, a throwing `load`, `emitAssets`,
`resolve.external: true`, a plugin-set `builder`, and
`NODE_OPTIONS=--conditions=custom`.

Not covered, and so not claimed above as measured:

- `@lit-labs/ssr`'s DOM shim and `lit-ui-router-ssr/register` as preloads,
  and any real `prerender()` call;
- a Vue single-file component;
- `vite build --watch`;
- source-mapped stack traces from the worker;
- preloads given as bare specifiers, which the sketch would wrap in a
  one-line virtual entry so that they resolve through the environment and
  stay external;
- Windows;
- build time on an app of real size;
- #2822's own code. The asset URL measurement uses a replica of its
  environment setup, and every other statement about today's behaviour comes
  from the PR's guide and description.

## Appendix B: sources

Vite, at tags `v7.3.7` and `v8.4.1`:

- `docs/guide/api-environment.md`, `api-environment-frameworks.md`,
  `api-environment-plugins.md`, `api-environment-instances.md`,
  `api-environment-runtimes.md`
- `docs/changes/index.md`, `docs/changes/shared-plugins-during-build.md`
- `dist/node/index.d.ts`, `dist/node/cli.js`, and `dist/node/chunks/node.js`
  (8.4.1) or `dist/node/chunks/config.js` (7.3.7) in the installed packages

Other projects, at their default branch on 2026-12-23:

- Astro: `packages/astro/src/core/build/static-build.ts`,
  `packages/astro/src/core/build/vite-build-config.ts`,
  `packages/astro/src/core/constants.ts`
- Cloudflare Vite plugin: `packages/vite-plugin-cloudflare/src/build.ts`,
  `src/plugins/config.ts`, `src/cloudflare-environment.ts`
- React Router: `packages/react-router-dev/vite/plugin.ts`,
  `packages/react-router-dev/vite/plugins/prerender.ts`
- `@vitejs/plugin-rsc`: `packages/plugin-rsc/examples/ssg/vite.config.ts`
- Nitro: `src/build/vite/plugin.ts`, `src/build/vite/prod.ts`
