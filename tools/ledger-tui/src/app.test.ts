import assert from 'node:assert/strict';
import { it } from 'node:test';

import { OpenTuiPlay } from '@effect/ui-opentui/testing';
import { Effect, Layer } from 'effect';
import { Locator, TestHost } from 'effect/ui/testing';

import { App, Navigate } from './app.ts';
import { fakeHttp, fixtureNames, type Answer } from './fixture-http.ts';
import { Ledger } from './ledger.ts';
import { Router } from './router.ts';

// OpenTuiPlay draws to an element tree, without OpenTUI's native library: text and focus, not layout.
const layerAt = (path: string, answers?: ReadonlyMap<string, Answer>) =>
  Navigate.layer.pipe(
    Layer.provideMerge(Router.layer(path)),
    Layer.provideMerge(Ledger.layer(fixtureNames)),
    Layer.provide(fakeHttp(answers).layer),
    Layer.provideMerge(TestHost.layer()),
  );

const list = Locator.tag('select');

const line = (text: string | RegExp) =>
  Locator.and(Locator.tag('text'), Locator.text(text));

const pathOf = Effect.map(Router, (router) => router.urlService.path());

it('opens a package, then a release, and goes back up with the cursor on each', () =>
  Effect.gen(function* () {
    const packages = yield* (yield* Ledger).packages;
    const at = packages.findIndex(({ name }) => name === 'ui-router-effect');
    const play = yield* OpenTuiPlay.make(App, {});

    yield* play.expect(list).toBeFocused();
    yield* play.select(list, at);
    yield* play.pressKey('return');
    assert.equal(yield* pathOf, '/ui-router-effect');

    yield* play.select(list, 1);
    yield* play.pressKey('return');
    assert.equal(yield* pathOf, '/ui-router-effect/0.7.0');
    yield* play.expect(list).toBeAbsent();
    yield* play
      .expect(line('commit     181f3e864a489e13aade7437396ee670892a05f2'))
      .toExist();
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

it('names a package the list lacks, and goes back to the list', () =>
  Effect.gen(function* () {
    const play = yield* OpenTuiPlay.make(App, {});

    yield* play.expect(line('no package nope  (esc for the list)')).toExist();
    yield* play.pressKey('escape');
    yield* play.expect(line(/^enter open/)).toExist();
    assert.equal(yield* pathOf, '/');
  }).pipe(Effect.scoped, Effect.provide(layerAt('/nope')), Effect.runPromise));

it('stays on the package when a version has no ledger row', () =>
  Effect.gen(function* () {
    const play = yield* OpenTuiPlay.make(App, {});

    yield* play.pressKey('return');
    yield* play
      .expect(line('no ledger row for ui-router-effect@0.7.1'))
      .toExist();
    yield* play.expect(list).toBeFocused();
    assert.equal(yield* pathOf, '/ui-router-effect');
  }).pipe(
    Effect.scoped,
    Effect.provide(
      layerAt(
        '/ui-router-effect',
        new Map([
          [
            'https://lit-ui-router.dev/releases/ui-router-effect/0.7.1/',
            () => new Response('{}', { status: 404 }),
          ],
        ]),
      ),
    ),
    Effect.runPromise,
  ));

it('says npm is unreachable, and asks it again on Esc', () => {
  const url = 'https://registry.npmjs.org/ui-router-effect';
  const answers = new Map<string, Answer>([[url, 'offline']]);

  return Effect.gen(function* () {
    const play = yield* OpenTuiPlay.make(App, {});

    yield* play
      .expect(line('registry.npmjs.org: no connection  (esc for the list)'))
      .toExist();

    answers.delete(url);
    yield* play.pressKey('escape');
    yield* play.expect(line(/^enter open/)).toExist();
  }).pipe(
    Effect.scoped,
    Effect.provide(layerAt('/', answers)),
    Effect.runPromise,
  );
});
