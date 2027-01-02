import assert from 'node:assert/strict';
import { it } from 'node:test';

import { OpenTuiPlay } from '@effect/ui-opentui/testing';
import { Effect, Layer } from 'effect';
import { Locator, TestHost } from 'effect/ui/testing';

import { App, Navigate } from './app.ts';
import { Ledger, latestReleases, releasesOf } from './ledger.ts';
import { Router } from './router.ts';

// OpenTuiPlay draws to an element tree, without OpenTUI's native library: text and focus, not layout.
const layerAt = (path: string) =>
  Navigate.layer.pipe(
    Layer.provideMerge(Router.layer(path)),
    Layer.provideMerge(Ledger.fixture),
    Layer.provideMerge(TestHost.layer()),
  );

const list = Locator.tag('select');

const line = (text: string | RegExp) =>
  Locator.and(Locator.tag('text'), Locator.text(text));

const pathOf = Effect.map(Router, (router) => router.urlService.path());

it('opens a package, then a release, and goes back up with the cursor on each', () =>
  Effect.gen(function* () {
    const { snapshot } = yield* Ledger;
    const ledger = yield* snapshot;
    const names = latestReleases(ledger).map(({ name }) => name);
    const at = names.indexOf('ui-router-effect');
    const releases = releasesOf(ledger, 'ui-router-effect');
    const release = releases[1];
    const play = yield* OpenTuiPlay.make(App, {});

    yield* play.expect(list).toBeFocused();
    yield* play.select(list, at);
    yield* play.pressKey('return');
    assert.equal(yield* pathOf, '/ui-router-effect');

    yield* play.select(list, 1);
    yield* play.pressKey('return');
    assert.equal(yield* pathOf, `/ui-router-effect/${release.version}`);
    yield* play.expect(list).toBeAbsent();
    yield* play.expect(line(`commit     ${release.git_sha}`)).toExist();
    yield* play.expect(line('status     released')).toExist();

    yield* play.pressKey('escape');
    assert.equal(yield* pathOf, '/ui-router-effect');
    yield* play.expect(list).toHaveSelectedIndex(1);

    yield* play.pressKey('backspace');
    assert.equal(yield* pathOf, '/');
    yield* play.expect(list).toHaveSelectedIndex(at);
  }).pipe(Effect.scoped, Effect.provide(layerAt('/')), Effect.runPromise));

it('starts at a deep link, and goes up from it with no history', () =>
  Effect.gen(function* () {
    const play = yield* OpenTuiPlay.make(App, {});

    yield* play.expect(line('dist-tags  latest')).toExist();
    yield* play.pressKey('escape');
    assert.equal(yield* pathOf, '/ui-router-effect');
  }).pipe(
    Effect.scoped,
    Effect.provide(layerAt('/ui-router-effect/0.7.1')),
    Effect.runPromise,
  ));

it('names a package the ledger lacks, and goes back to the list', () =>
  Effect.gen(function* () {
    const play = yield* OpenTuiPlay.make(App, {});

    yield* play.expect(line('nope is not in the ledger')).toExist();
    yield* play.pressKey('escape');
    yield* play.expect(line(/^enter open/)).toExist();
    assert.equal(yield* pathOf, '/');
  }).pipe(Effect.scoped, Effect.provide(layerAt('/nope')), Effect.runPromise));
