import assert from 'node:assert/strict';
import { it } from 'node:test';

import { OpenTuiTest } from '@effect/ui-opentui/testing';
import { Effect, Layer } from 'effect';

import { App, Navigate } from './app.ts';
import { fixtureLedger } from './fixture-http.ts';
import { startPath } from './main.ts';
import { Router } from './router.ts';

const layerFor = (argv: readonly string[]) =>
  Navigate.layer.pipe(
    Layer.provideMerge(Router.layer(startPath(argv) ?? assert.fail())),
    Layer.provide(fixtureLedger),
  );

// OpenTuiTest draws through OpenTUI's native library into memory, so these need no terminal.
const open = OpenTuiTest.mount(App, {}, { width: 60, height: 12 });

type Opened = Effect.Success<typeof open>;

const shows = (app: Opened, frame: string) =>
  Effect.map(app.render, (drawn) => assert.equal(drawn.trim(), frame));

const packages = `
┌─Release ledger───────────────────────────────────────────┐
│    lit-ui-router  1.32.0                                 │
│    on npm 2026-12-31                                     │
│    lit-ui-router-mobx  2.1.0                             │
│    on npm 2026-12-30                                     │
│  ▶ ui-router-effect  0.7.1                               │
│    on npm 2026-12-31                                     │
│    ui-router-runtime  0.10.2                             │
│    on npm 2027-01-01                                     │
│                                                          │
│ enter open  esc back  q quit                             │
└──────────────────────────────────────────────────────────┘
`.trim();

const releases = `
┌─ui-router-effect─────────────────────────────────────────┐
│  ▶ 0.7.1                                                 │
│    on npm 2026-12-31                                     │
│    0.7.0                                                 │
│    on npm 2026-12-28                                     │
│    0.6.0                                                 │
│    on npm 2026-12-27                                     │
│    0.5.1                                                 │
│    on npm 2026-12-23                                     │
│                                                          │
│ enter open  esc back  q quit                             │
└──────────────────────────────────────────────────────────┘
`.trim();

const release = `
┌─ui-router-effect@0.7.1───────────────────────────────────┐
│ status     released                                      │
│ npm        active 2026-12-31T18:53:05.610Z               │
│ dist-tags  latest                                        │
│ github     final 2026-12-31T18:51:31Z                    │
│ commit     c35838e85498a52e6914d24836473c1f44722ace      │
│ deprecated no                                            │
│                                                          │
│                                                          │
│                                                          │
│ enter open  esc back  q quit                             │
└──────────────────────────────────────────────────────────┘
`.trim();

it('draws the list, a package, a release, and each again on the way back', () =>
  Effect.gen(function* () {
    const app = yield* open;

    yield* app.pressArrow('down');
    yield* app.pressArrow('down');
    yield* shows(app, packages);

    yield* app.pressEnter;
    yield* shows(app, releases);

    yield* app.pressEnter;
    yield* shows(app, release);

    yield* app.pressEscape;
    yield* shows(app, releases);

    yield* app.pressKey('BACKSPACE');
    yield* shows(app, packages);
  }).pipe(Effect.scoped, Effect.provide(layerFor([])), Effect.runPromise));

it('draws the release a command-line path names, and its package on Back', () =>
  Effect.gen(function* () {
    const app = yield* open;

    yield* shows(app, release);

    yield* app.pressEscape;
    yield* shows(app, releases);
  }).pipe(
    Effect.scoped,
    Effect.provide(layerFor(['/ui-router-effect/0.7.1'])),
    Effect.runPromise,
  ));
