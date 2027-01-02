# ui-router-devtools

[![npm version](https://img.shields.io/npm/v/ui-router-devtools.svg)](https://npmx.dev/package/ui-router-devtools)
[![GitHub Release](https://img.shields.io/github/v/release/simshanith/lit-ui-router?filter=ui-router-devtools@*&color=blue)](https://lit-ui-router.dev/gh/releases/ui-router-devtools/latest)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://opensource.org/licenses/MIT)
[![Website](https://img.shields.io/website?url=https%3A%2F%2Flit-ui-router.dev)](https://lit-ui-router.dev/packages/ui-router-devtools)
[![codecov](https://codecov.io/gh/simshanith/lit-ui-router/graph/badge.svg?component=ui-router-devtools)](https://app.codecov.io/gh/simshanith/lit-ui-router?components%5B0%5D=ui-router-devtools)

Devtools for any [UI-Router](https://ui-router.github.io) `@uirouter/core` or `ui-router-runtime` router: a recorder of versioned, JSON-safe transition events, a Lit panel that shows the state tree and the transition log, and reporters for the browser's Performance panel and console.

## Installation

```bash
npm install --save-dev ui-router-devtools
```

The panel needs Chrome 123, Edge 123, Firefox 125 or Safari 17.5, or later, for Popover and `light-dark()`. In a browser without Popover, the pill and the fixed panel aren't drawn and one console warning names those versions. The recorder, the reporters and an [inline panel](#embedding) still run.

The panel works on a page whose Content Security Policy is `style-src 'self'`.

## The panel

The outline marks what a declaration says about a state: a box in place of the ring for `abstract`, a dot and arrow for `redirectTo` (drawn on the rail into a default child), a circled H for `dsr` or `deepStateRedirect` from `@uirouter/dsr`, and a box split by a dashed line for `sticky` from `@uirouter/sticky-states`. The inspector names each in words.

The Map tab draws the state tree two ways, chosen in the panel header and remembered per viewer: nested boxes, child states inside their parent, and a node-link tree. The nested layout keeps every box at its natural size, composes them for the panel's shape and steps down a fit ladder when the tree is too large; under 560px of width the tree shows. A layout that still does not fit, or one zoomed with `−` and `+` in the panel header, is panned: by a drag, the wheel, Shift with an arrow key or the minimap that shows while it overflows, and `Fit` returns to the fitted view. Zoom moves between whole type sizes and never scales the drawing. No edge is drawn at rest: selecting a transition draws its edge, and selecting a state draws the traffic it has seen, with a count on a line travelled more than once. The inspector's close button, a click on the Map's empty room, a second click on the selection or `Escape` anywhere in the panel clears the selection or closes the Router card, and on the Map hides the inspector popover. Boxes move to their new places when the layout changes, and edges draw in after them; under reduced motion nothing moves. The Map's code loads on first use of the tab. The rules are in [the nested Map](../../docs/visualizer-proposal/map.md).

A click on a state in the Outline, on the Map or in the tree selects it, and a second click clears the selection. A double-click goes to the state, as the inspector's Go button does, and leaves it selected; a lazy state loads first, and the selection moves from `reports.**` to the `reports` its load registers. A selected state the router lets go of with nothing in its place is no longer selected. A state the Go button does not offer, one that is abstract, has a required param or belongs to an imported session, a replay or a paused panel, is only selected.

The inspector shows a state's full name, which a box on the Map shortens to its last segment. A copy button beside the name copies it as a target for `go()`, so a lazy `reports.**` copies `reports`, and one beside the URL copies the URL pattern. Each says what it copied through the panel's live region and shows a check for a moment. Where the Clipboard API is missing or refuses, it selects the text in the inspector to copy by hand and says so. Copying works in an imported session too.

A state has one colour wherever it appears: its box on the Map, its glyph and rail in the Outline, its node in the tree and its name in the inspector. The colour follows the state's depth in the tree, from a cycle of four, `--uird-depth-1` to `--uird-depth-4`. While a transition is selected, previewed or running, those colours recede and `--uird-active` and `--uird-exit` mark what it enters, retains and exits. Set the four depth tokens to one value for a monochrome panel.

`observedEdges(session)` folds a recorded session into one edge per ordered pair of states, with its count and outcomes, for exporters as well as the Map.

The design, the screenshots and the open decisions are in the [router visualizer proposal](../../docs/visualizer-proposal/README.md) and its [devtools scope](../../docs/visualizer-proposal/devtools.md).

## Timeline

The Timeline view draws the transition in focus, or the latest, as a waterfall: the transition and its redirect chain as top bars, and its phases and resolves under them on one time axis, each row with its start and its duration as text. A running transition's bars grow with the clock. A phase cut short by a redirect or a supersede, a cached resolve and the resolves of a session recorded without `timeResolves` are tagged, not drawn as bars. The rows are a `tree` with the Outline's keys; Enter shows a bar's details. Its code and styles load on first use of the view. The rules are in [the Timeline](../../docs/visualizer-proposal/timeline.md).

Given spans from a tracer, the Timeline nests the ones that ran during the transition under it, each tagged by how the panel knows it belongs: a child of the router's own span, a span of the same trace, or `during` when it only overlaps in time. The element takes spans in a shape that names no tracing library, `SpanRecord`:

| Member          | Effect                                                                                     |
| --------------- | ------------------------------------------------------------------------------------------ |
| `spans`         | The spans the panel holds, the latest 2000; setting it replaces them all                   |
| `addSpan(span)` | Adds a span, or replaces the one with its `spanId`, so a span can be sent at start and end |

[`ui-router-otel`](../ui-router-otel/README.md#the-devtools-timeline)'s `DevtoolsSpanProcessor` feeds it from an OpenTelemetry tracer provider. A panel that is given no span shows nothing about spans.

The Timeline shows one transition and its redirect chain at a time. It has no search or filter across spans and does not compare transitions; a trace viewer does that from the same spans, as in [other trace viewers](../ui-router-otel/README.md#other-trace-viewers).

## Views

The Views tab draws the router's `ui-view`s as nested boxes, a view inside the view its content sits in, each named with the state that fills it. An empty view is a dashed box tagged `Empty`, and a view a state off the active path still fills, as a sticky state does, is dashed and tagged `Inactive`. View configs no `ui-view` took are listed under the boxes. Selecting a view shows its path, renderer type, creating state, filling state, declaration, target and component; a state there opens the Outline with it selected. Its code and styles load on first use of the view, or of the Map once a views snapshot is recorded.

Under the Map, one row shows the view path of the selected state, else the active one: the views it fills inside the views that hold them, coloured by the state that fills each, then a count of the other views that opens the Views tab. In a panel under 640px wide or 240px tall the same items stack as nested boxes. A long path scrolls. `View path` in the panel header hides or shows the row, and the choice is remembered per viewer. The row is one tab stop, stepped through with the arrow keys. A view selected there shows in the panel's own inspector, one selection at a time, and marks the state that fills it and the one whose content created it. The rules, the data and what other renderers would need are in [the view map](../../docs/visualizer-proposal/views.md).

The view data comes from the router alone and works for any renderer; finding a view on the page needs the renderer, through an optional `ViewLocator` the panel calls when one is set:

| Member            | Effect                                                                        |
| ----------------- | ----------------------------------------------------------------------------- |
| `highlight(view)` | Marks the view's place on the page while the views point at it; `null` clears |
| `describe(view)`  | Optional: where the page shows the view, in words, for the details            |

`litViewLocator` from `ui-router-devtools/lit-ui-router` is the `lit-ui-router` one: it matches `<ui-view>` elements by router and path through open shadow roots and outlines the one in focus. It imports neither `lit-ui-router` nor `lit`.

```ts
import { UIRouter } from '@uirouter/core';
import {
  DevtoolsPlugin,
  type DevtoolsPluginOptions,
} from 'ui-router-devtools/plugin';
import { litViewLocator } from 'ui-router-devtools/lit-ui-router';

declare const router: UIRouter;

router.plugin(DevtoolsPlugin, {
  viewLocator: litViewLocator,
} satisfies DevtoolsPluginOptions);
```

`viewTree(views)` nests a views snapshot by path, for exporters as well as the panel.

## Pause and seek

`Pause` in the panel header holds the panel at the newest transition while the app runs on, and the header and the pill say `Paused`. A row under the header then steps through the recorded transitions, with a button either way and a slider with one stop for each. The Outline, the Map, the Timeline, the Views, the log and the inspector all show the router as that transition left it, just before the next one started, so one that the next cut short is still running at its stop. At an ignored transition's stop the views show the last transition that ran, as the live panel does. `Resume`, the same button, goes back to the live router.

Seeking is a view of the recording. It never calls the router: nothing navigates, resolves or loads, the URL stays, and the Go button and double-click are off until the panel is live again.

Recording goes on while the panel is paused. The row counts the transitions recorded since, as in `3 new`, and `Resume` shows them; `Export` writes them too. The slider's stops are the transitions in the log whose events the recorder still held when the panel was paused: at most `history`, and fewer once the recorder's ring buffer has dropped the oldest or `clear()` has emptied it. The log goes on listing the ones without a stop.

An imported session has the same row, and opens at its last transition. A [replay](#playback) has both the button and the row.

The slider is a native range input: the arrow keys, Page Up, Page Down, Home and End move it, and it names each stop's transition, outcome and target. The step buttons keep focus at either end. Pausing, stepping and resuming are announced through the panel's live region, and a transition recorded while paused is not. A panel too small for the row keeps `Resume` while it is paused. The row's code and styles load when a panel is first paused.

## Drawing a Map outside the panel

`ui-router-devtools/map` lays a state tree out and draws it the way the Map tab does, without the panel, lit or the DOM, so a build step can draw a Map in Node. `layoutNested(input)` packs the states for a room of `size`, stepping down the same fit ladder, and `renderMapSvg(layout, edges, options)` returns a static SVG string: a box per state with its depth colour, glyph and name, child states inside their parent, and the edges routed between them, a redirect dashed with an open chevron and a self-transition as a loop.

```ts check
import { layoutNested, renderMapSvg } from 'ui-router-devtools/map';

const layout = layoutNested({
  states: [
    { name: 'app' },
    { name: 'app.home', parent: 'app' },
    {
      name: 'app.mail',
      parent: 'app',
      redirects: true,
      redirectTo: 'app.mail.inbox',
    },
    { name: 'app.mail.inbox', parent: 'app.mail' },
    { name: 'app.mail.compose', parent: 'app.mail' },
  ],
  size: { width: 640, height: 320 },
  current: 'app.mail.inbox',
});

const svg = renderMapSvg(
  layout,
  [
    { from: 'app.home', to: 'app.mail' },
    { from: 'app.mail', to: 'app.mail.inbox', style: 'redirect' },
  ],
  { title: 'Opening the mail app lands in the inbox' },
);

console.log(svg);
```

A state needs only its `name` and `parent`; a recorded `StateInfo` fits as it is, and `future`, `abstract`, `redirectTo`, `dsr` and `sticky` add the marks the Outline shows. Labels are measured with `measure(text, font)`, which defaults to `monoWidth`, an estimate for a monospace face; pass a real measure, such as a canvas's, for exact widths, and pass the same one to `renderMapSvg`. `folds` opens or closes compounds by hand, and `rtl` mirrors the layout. An edge to a state inside a closed compound is drawn to the compound. The figure is `role="img"` with a `<title>`, its accessible name, and a `<desc>` that states the tree and its edges in words; the `title` and `description` options replace them. It sets its colours in `style` attributes, with no `<style>` element, so it can sit in a Vue template. A page whose Content Security Policy is `style-src 'self'` refuses those attributes; allow them with `style-src-attr 'unsafe-inline'`.

The entry also exports the edge router, for a page that draws its own boxes: `route(boxes, edges)` returns each edge's path, and `mapBoxes(layout)` turns a layout into the boxes it takes. `observedEdges(session)`, from the package root, turns a recorded session into edges `renderMapSvg` can draw.

## Colour tokens

The panel's colours are `--uird-*` custom properties: `surface`, `surface-raised`, `ink`, `muted`, `rule`, `rule-strong`, `red`, `on-red`, `active`, `exit`, `active-wash`, `depth-1` to `depth-4` and `select`. `ui-router-devtools/tokens.css` declares them on `:root`, and as system colours under `forced-colors: active`, so a page can draw in the panel's colours:

```css
@import 'ui-router-devtools/tokens.css';
```

Each pair is a `light-dark()` value, so it follows the `color-scheme` of the element that uses it. A site that switches schemes with a class sets `color-scheme` with it, as VitePress does on `html.dark`. `ui-router-devtools/tokens` exports the same values as data, `TOKENS`, with `tokenValue(name)` and `tokensCss()`; the element's own `:host` block is generated from it too. `renderMapSvg` falls back to these values where a page sets none.

A figure from `renderMapSvg` needs the sheet to follow forced colours. Browsers don't force SVG colours, and the figure's own fallbacks can't read the media query. With the sheet, `forced-colors: active` draws the figure in `Canvas` and `CanvasText` even where the page sets its own `--uird-*` colours, and so does the panel, which needs no sheet. A `fault` edge is then told from an `ok` one by the figure's `<desc>` alone.

## Entry points

| Subpath                 | Contents                                                                                                                                                          |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.`                     | `observe` (the adapter), `record` (a ring-buffered recorder), `observedEdges`, `viewTree`, `SCHEMA_VERSION`, the event, session and span types, and `ViewLocator` |
| `./define`              | Registers `<ui-router-devtools>`; set its `router` property                                                                                                       |
| `./plugin`              | `DevtoolsPlugin`, for `router.plugin(DevtoolsPlugin)`; it appends the element to `document.body`                                                                  |
| `./lazy`                | `LazyDevtoolsPlugin`: records from registration and loads the element on `mount(target)`, without lit, d3 or the element in the startup chunk                     |
| `./performance`         | `reportToPerformance(events \| recorder)`: User Timing track entries for the Performance panel                                                                    |
| `./console`             | `reportToConsole(events \| recorder)`: one collapsed group per settled transition                                                                                 |
| `./testing`             | `transitions(session \| recorder)`, a snapshot-stable log, and `settled(recorder)`                                                                                |
| `./tokens`              | `TOKENS`, the panel's colour tokens as light and dark values, with `tokenValue` and `tokensCss`                                                                   |
| `./tokens.css`          | The colour tokens as `--uird-*` custom properties on `:root`                                                                                                      |
| `./lit-ui-router`       | `litViewLocator(router)`: finds and outlines a `<ui-view>` for the Views                                                                                          |
| `./map`                 | `layoutNested`, `renderMapSvg` and the edge router, `route`: the nested Map without lit or the DOM                                                                |
| `./session.schema.json` | The session file's JSON Schema                                                                                                                                    |

`lit`, `valibot` and `d3-hierarchy` are dependencies. `@uirouter/core` is the only peer, and an optional one: no entry imports it, in its JS or its types, so an app on `ui-router-runtime` alone installs no core. `valibot` reads an imported session file, in a chunk the panel loads on first import. The adapter and its event schema live in private shared source, [`@repo/router-events`](../shared/router-events/), which the build inlines into `dist/shared/`; [`ui-router-otel`](../ui-router-otel/README.md) carries its own copy. The adapter reads only public hooks, with three exceptions, each isolated in its own module: `options().source`, typed `@internal` in core, tells a URL sync from a `go()` (`transition-source.ts`); the opt-in `timeResolves` option wraps each transition's `resolveFn` copies to time resolves (`resolve-timing.ts`); and the `views` option, which `record` turns on, reads the registered `ui-view`s through `viewService._pluginapi`, also typed `@internal`, after each sync (`views.ts`). `timeResolves` is off by default, because core has no resolve notification and the wrapper patches core objects.

```ts
import { UIRouter } from '@uirouter/core';
import {
  DevtoolsPlugin,
  type DevtoolsPluginOptions,
} from 'ui-router-devtools/plugin';
import { reportToPerformance } from 'ui-router-devtools/performance';

declare const router: UIRouter;

const { element } = router.plugin(DevtoolsPlugin, {
  timeResolves: true,
} satisfies DevtoolsPluginOptions);
if (element.recorder) reportToPerformance(element.recorder);
```

## Loading the panel on demand

`DevtoolsPlugin` loads the element, lit and d3 with the app. `LazyDevtoolsPlugin` from `ui-router-devtools/lazy` loads only the recorder: registered before the router starts, it records the first transition and everything after it, and `mount(target)` loads `<ui-router-devtools>`, hands it that recorder and appends it to `target`. The panel replays what was recorded, then follows the router. It takes `DevtoolsPlugin`'s options, plus `history`, and its `recorder` is there for the reporters from the start.

```ts
import { UIRouter } from '@uirouter/core';
import {
  LazyDevtoolsPlugin,
  type LazyDevtoolsPluginOptions,
} from 'ui-router-devtools/lazy';
import { litViewLocator } from 'ui-router-devtools/lit-ui-router';

declare const router: UIRouter;

const devtools = router.plugin(LazyDevtoolsPlugin, {
  timeResolves: true,
  viewLocator: litViewLocator,
} satisfies LazyDevtoolsPluginOptions);

const container = document.createElement('aside');
document.body.append(container);

let shown = false;

addEventListener('keydown', (event) => {
  if (!event.altKey || event.key !== 'd') return;
  shown = !shown;
  if (shown)
    devtools.mount(container).catch((error: unknown) => {
      shown = false;
      console.error(error);
    });
  else devtools.unmount();
});
```

`mount()` resolves once the element is in the DOM, as `devtools.element`; it shows the pill, which opens the panel when clicked. `unmount()` removes the element and keeps recording, so the next `mount()` replays everything since registration; called while `mount()` is still loading, it cancels the append. `mount()` rejects while the plugin is mounted or mounting, and `unmount()` throws while it is not. Disposing the plugin stops the recorder and unmounts the element. `DevtoolsPlugin` and `LazyDevtoolsPlugin` share the plugin name `devtools`, so register one or the other. The element's `recorder` property takes any recorder of its `router` the same way, and the panel leaves a recorder it was given running when it is removed.

## Embedding

With `inline`, `<ui-router-devtools>` is the panel itself, in page flow: no pill, no popover, no close or maximise button. It fills its host, so the host's size, or its parent's, decides how large it is, and an inline panel without a block size is one line tall.

```html
<ui-router-devtools
  inline
  aria-label="Tour router"
  style="display: block; inline-size: 720px; block-size: 420px"
></ui-router-devtools>
```

```ts check
import { UIRouter } from '@uirouter/core';
import 'ui-router-devtools/define';
import { litViewLocator } from 'ui-router-devtools/lit-ui-router';

declare const router: UIRouter;

const panel = document.querySelector('ui-router-devtools');

if (panel) {
  panel.viewLocator = litViewLocator(router);
  panel.router = router;
}
```

### Size tiers

The panel lays itself out by its own size, through container queries, inline and fixed alike. The fixed panel's dock, side sheet and bottom sheet are the same tiers at the sizes the viewport gives them.

| Tier        | Panel size                                                                       | Shows                                                                                                               |
| ----------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Strip       | Under 72px tall                                                                  | One line: the latest transition's outcome, target and duration, and the outcome counts                              |
| Single view | Under 240px tall, or under 640px wide and under 400px tall                       | The view it opens on under that line, with no switches, log or inspector                                            |
| Tabs        | Under 480px wide and 400px to 559px tall                                         | States, Transitions and Router as tabs                                                                              |
| Sheet       | Under 480px wide and 560px or taller, or 480px to 639px wide and 400px or taller | The states over the log                                                                                             |
| Dock        | 640px or wider and 240px or taller                                               | The drawing over the transition strip, the switches in the header, the inspector beside the Outline or over the Map |
| Full        | 640px or wider and 640px or taller                                               | The drawing over the full log and the inspector, as the maximised panel lays them out                               |

Between 640px and 839px wide the dock drops Export and Import from its header, keeping Live, and narrows the Outline's columns. Under 640px of width or 240px of height the view path under the Map stacks its items as nested boxes.

### Options

| Attribute       | Property       | Effect                                                                                                                                                 |
| --------------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `inline`        | `inline`       | In page flow, filling its host, with no pill                                                                                                           |
| `view`          | `view`         | The view shown: `outline`, `map`, `timeline` or `views`. Unset, a panel opens on the first of `views`, else inline on the Map and fixed on the Outline |
| `views`         | `views`        | The views offered, in order, separated by spaces; unset offers all four. With one, the header has no view switch                                       |
| `layout`        | `layout`       | The Map's layout, `nested` or `tree`, over the viewer's stored choice                                                                                  |
| `hide`          | `hide`         | Chrome taken away at every size, separated by spaces: `log`, `inspector`, `path` or `controls`                                                         |
| `readonly`      | `readonly`     | No Go buttons and no double-click navigation                                                                                                           |
| `persist`       | `persist`      | Keeps the Map's layout and view-path choices in `localStorage`; a fixed panel always does, an inline one only with this set                            |
| `aria-label`    |                | The panel region's name, in place of `Router devtools`                                                                                                 |
| `heading-level` | `headingLevel` | The level of the panel's section headings, 2 by default; their subsections go one deeper                                                               |
|                 | `selection`    | What the inspector shows, `{ state: name }` or `{ tx: number }`, or `null`; set before the panel holds it, it waits for it                             |

`hide` keeps the vocabulary small on purpose:

- `log` takes away the transition log, its tab and the transition strip.
- `inspector` takes away the inspector, the Router card and its button.
- `path` takes away the view path under the Map and its toggle.
- `controls` takes away the header's layout switch, zoom, view-path toggle, Export, Import, Pause and maximise, and the row that steps through transitions. The close button stays on a fixed panel.

The panes that are left take the room the hidden ones held.

### Playback

`play(session, { speed, loop })` replays a recorded session on its own clock in place of the live router: transitions appear as they were recorded, `speed` times faster, and with `loop` it starts again after a pause at the end until `stop()`. The promise settles at the end, or on `stop()`, which leaves the replay where it is. The header tags it `Replay`; a replay has no Export, and offers Live only when the panel has a router to return to. A selection set from outside holds across the replay. The state tree and the views come from the session's latest snapshots and show from the start. `play()` throws for a session of another schema version, as Import refuses one, and for a `speed` that is not above 0.

```ts check
import 'ui-router-devtools/define';
import type { Session } from 'ui-router-devtools';
import type { UIRouterDevtools } from 'ui-router-devtools/define';

declare const session: Session;

const player = document.querySelector<UIRouterDevtools>('#player');
void player?.play(session, { loop: true });
```

The panel's own controls for holding it and stepping through it have methods too, which work on a live panel as well as a replay, and under `hide="controls"`:

| Member     | Effect                                                                                                                                                             |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `pause()`  | Holds a live panel at its newest transition, or a replay at its playhead. The promise from `play()` stays pending                                                  |
| `resume()` | Takes a live panel back to the router, or a replay on from its playhead, and from its start once it has ended. An imported session stays as it is                  |
| `seek(tx)` | Shows the router as transition `tx` left it, pausing first. `tx` is its number in the log, as in `selection`; one the slider has no stop for throws a `RangeError` |
| `paused`   | Read-only: whether the panel is held, by `pause()` or `seek()`, at a replay's end or on an imported session                                                        |

```ts check
import 'ui-router-devtools/define';
import type { UIRouterDevtools } from 'ui-router-devtools/define';

const panel = document.querySelector<UIRouterDevtools>('#panel');

// Transitions are numbered from 0.
panel?.seek(0);
```

### Colour scheme and announcements

A fixed panel follows the system's light or dark setting. An inline panel inherits the page's `color-scheme`, so it follows a page that sets `color-scheme` on a dark-mode class, as VitePress does on `.dark`; a page that sets none gets the light panel.

When several panels follow one router, only the first attached announces each transition through its live region; the others stay quiet, so a screen reader hears each transition once.

### Theming

The panel reads `--uird-*` custom properties, set on the element or inherited from the page. Most colour tokens take `light-dark()` pairs, so a value set for both schemes keeps the panel's scheme switching.

| Tokens                                                                                                       | What they set                                                                              |
| ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| `--uird-surface`, `--uird-surface-raised`, `--uird-ink`, `--uird-muted`, `--uird-rule`, `--uird-rule-strong` | The panel's ground, raised ground, text, secondary text, rules and strong rules            |
| `--uird-red`, `--uird-on-red`                                                                                | Failures, and text on a failure fill                                                       |
| `--uird-active`, `--uird-exit`, `--uird-active-wash`                                                         | What a transition enters and retains, what it exits, and the wash behind active rows       |
| `--uird-depth-1` to `--uird-depth-4`                                                                         | A state's identity colour, by depth                                                        |
| `--uird-select`                                                                                              | The selection mark                                                                         |
| `--uird-font`, `--uird-font-mono`, `--uird-size`, `--uird-size-small`, `--uird-line`                         | Type: faces, sizes and line height                                                         |
| `--uird-unit`, `--uird-row`, `--uird-band`, `--uird-margin`, `--uird-indent`, `--uird-gap`                   | Spacing: the base unit, row and band heights, the pane margin, the tree indent and the gap |

Two tokens size the fixed panel only: `--uird-dock-height`, the dock's height, and `--uird-sheet-width`, the side sheet's width. Other `--uird-*` names, such as `--uird-id`, `--uird-pop-x`, `--uird-edge-delay` and `--uird-ease-out`, are internal and can change in any release. The panel exposes no `::part`s.

## Session files and redaction

`recorder.session()` and the panel's Export button write a session file: an envelope (`format: 'ui-router-session'`, `v`, a session `id`, the `generator`'s name and version, `routerId`, `timeOrigin`, the event clock `t` at export, the count of `dropped` events, `timeResolves` and the `redaction` applied) around the latest config, states, current and views snapshots and the recorded events. The `id` names the recording, not the file: every export of one recorder carries the same `id`, and `(id, seq)` identifies an event across them. The types are `Session` and `RouterEvent` in [`src/schema.ts`](src/schema.ts); [`./session.schema.json`](src/session-schema.ts) describes the file for other tools.

A session file from a panel that was given spans also holds them, in an optional `spans` field: the spans that overlap any of its transitions, with epoch times. An export keeps a span's name, ids, times and status, and scrubs its attributes by the `params` field below: with `'all'` every value stays; otherwise the router's own `uirouter.*` attributes stay, a `uirouter.transition.param.<key>` stays when `params` lists the key, and every other attribute keeps its key with `[redacted]` for its value, since span attributes carry URLs and query strings. A file without spans has no field.

The views snapshot is a `views` event: per `ui-view` its id, name, path, renderer type, creating state and what fills it, and the active view configs no view took. It names states and views only, so a redaction leaves it as it is. A file recorded without views imports as before, and its Views say so.

A recorder's ring buffer drops whole transitions, oldest first, and counts the events it dropped in `dropped`; the panel notes them at the end of the log and in the router card. The panel's Import reads a file through the same schema: it refuses a file that is not a session, and skips and counts events of a type it does not know and spans that do not read.

An export is scrubbed by a `Redaction`, the model `ui-router-otel` shares:

| Field      | Default | Effect                                                                                                           |
| ---------- | ------- | ---------------------------------------------------------------------------------------------------------------- |
| `params`   | `[]`    | The param keys whose values are kept, or `'all'`. Every other key stays, with `[redacted]` in place of its value |
| `messages` | `true`  | Whether the free-text `message` of a result or resolve is kept; `invalidParams` and `errorName` stay either way  |

`DevtoolsPlugin`'s `redaction` option and the element's `redaction` property set the defaults, and the router card's Export toggles, Param values and Messages, change them for the page. Re-exporting an imported session keeps the file's `id`, `generator` and `routerId`, since it is still that recording, applies the redaction on top of what the file already scrubbed, and records the stricter of the two: the keys both keep, and messages only if both keep them. The live panel and the reporters see every value; only a session leaving the page is scrubbed. [`ui-router-otel`](../ui-router-otel/README.md#options) takes the same `redaction` shape but omits an unlisted param from its spans instead of redacting its value.

## Schema and compatibility

The event schema and the session file are versioned together by `v`, which is `1`. Within v1, a new optional field, a new event type or a new value of an open enum does not bump `v`, so a reader must ignore fields and event types it does not know and tolerate open-enum values it does not know; the panel does. Only a breaking change, such as a removed or renamed field or a changed meaning, bumps `v`. The session file carries no `$id`; `format` identifies it.

Unqualified event `type` values and top-level field names, of the envelope and of each event, belong to this schema. A third party that adds its own namespaces them with a prefix and a colon, such as a `sticky-states:inactivate` event type or a `sticky-states:inactive` field, so a later v1 cannot collide with them.

| Enum                  | Values                                                                          | An unknown value                                                                                                                                       |
| --------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `PhaseEvent.phase`    | `before`, `start`, `exit`, `retain`, `enter`, `finish`, `success`, `error`      | Open. Kept by its own name: the log, the Performance reporter and `ui-router-otel` show it as written, and pair its start and end only with each other |
| `ResultEvent.outcome` | `success`, `error`, `redirected`, `superseded`, `aborted`, `ignored`, `invalid` | Open. Reads as `aborted`                                                                                                                               |
| `options.source`      | `sref`, `url`, `redirect`, `otherwise`, `unknown`                               | Open. Reads as `unknown`                                                                                                                               |
| `location.kind`       | `hash`, `pushState`, `navigation`, `memory`, `other`                            | Open. Reads as `other`                                                                                                                                 |
| `PhaseEvent.edge`     | `start`, `end`                                                                  | Closed: a phase is a pair of edges, and a reader cannot pair a third kind. The event is skipped and counted                                            |
| `options.location`    | `true`, `false`, `replace`                                                      | Closed: it mirrors core's `TransitionOptions.location`. The event is skipped and counted                                                               |
| `redaction.params`    | a list of keys, or `all`                                                        | Closed: a reader that does not know what a mode scrubbed cannot say what the file holds. The file is refused                                           |

The published JSON Schema writes an open enum as `anyOf` of the known values and any string.

## Demo

```sh
pnpm -C packages/ui-router-devtools dev --port 5391 --strictPort
```

Open `http://localhost:5391/inline.html` for inline panels: one per size tier with no options set, then a few with options and one replaying a session. Open `http://localhost:5391/?demo=1` to play a fixed sequence: a success, a param change, a redirect, a superseded transition, two ignored, an error, a URL change, `location: 'replace'`, `reload: true`, an invalid target and a transition with an invalid param value. `?perf=1` and `?console=1` turn on the two reporters. The demo opts into `timeResolves`. `?spans` sends the panel spans as an instrumented app would: a router span per transition and a fetch span per resolve, the `stars` fetch under a resolve span as `ui-router-otel`'s `activateResolveSpans` sends it, and the others in traces of their own, for the Timeline. `?views` registers four stub `ui-view`s and gives each state a default view, for the Views and the Map's view path. `?stress=1` registers a 60-state tree instead, six levels deep with 20 top-level siblings and a 40-character segment, to exercise the nested Map's fit ladder.

The demo fakes what a real app would supply:

- States have no components; the page renders a stub line on success. It registers no `ui-view` unless `?views` is set, and then its views are stand-ins core fills without rendering anything; the sample apps show real ones.
- Resolves are `setTimeout` stubs (40 to 200 ms), and with `?spans` their fetch spans are made up too. `galaxy.blackhole` (a rejecting resolve), `mission` (an abstract state) and `admin.**` (a lazy future state) exist only here.
- `galaxy.stars` declares `dsr` and `sticky` to show their marks; neither plugin is loaded, so the properties do nothing.
- Inspector subsections for hooks and views are not built.

Two scripts work against the running demo: `pnpm shots` writes the proposal screenshots into `docs/visualizer-proposal/screenshots/`, and the inline page's figures as `10-inline-*`, and runs axe on the open panel and the inline page (`--port`, `--out`, `--only <prefix>`, `--scale`), and `pnpm size` reports min and gzip sizes per entry and per chunk with `lit` and `@uirouter/core` external: `with` chunks load with the entry and `lazy` ones on demand.

## Known limits

- An app `onInvalid` handler registered after the devtools that rescues a target still leaves an `invalid` row: callbacks run in registration order and the adapter cannot see the outcome.
- On a `ui-router-runtime` router, install `onInvalidPlugin` before `DevtoolsPlugin` or `record()`: the adapter looks for `stateService.onInvalid` once, when it starts, so with the plugin installed later no `invalid` rows appear.
- RTL mirrors the rails, map edges and selection bar; Latin text inside rows is not bidi-isolated.
- In the dock the nested Map keeps a column free at its end for the inspector popover whenever the diagram leaves room for one, so a selection moves nothing. When it does not, the popover takes the place that covers least: never the selected box when any place clears it, then edges and the boxes they end at, then pills. The maximised panel shows the inspector below the diagram.
- Selecting a transition whose states sit inside a collapsed compound opens it, which re-packs the diagram.
- The wheel zooms the Map only with Control or Command held, so the page scrolls as usual; without a modifier it pans a Map that overflows.
- An edge's sides are chosen before it is routed, so one that has to go round a third box can take a bend more than it needs; [map.md](../../docs/visualizer-proposal/map.md#edge-routing) lists what still reads poorly.
- Maximised, edges and arrowheads keep their dock weight beside the larger type.
- The transition strip and the log name states in ink; identity colour is on the Map, the Outline, the tree and the inspector.
- The Views show the latest views snapshot, not a history, and have no fit ladder, zoom or pan: a tree larger than the panel scrolls.
- The view path does not take a transition's status colours, since the snapshot holds the latest views only; the configs no view took are listed in the Views tab alone.
- A replay and an imported session show the session's latest states and views snapshots at every stop, since a session file holds no history of either. A paused live panel shows each stop's own, as far back as its recorder's buffer goes.
- A paused panel goes live when it is given another router or recorder, or leaves the page.
- `litViewLocator` matches an element by path, since `<ui-view>`'s registration id is not public; of two views with one path it outlines the first.
