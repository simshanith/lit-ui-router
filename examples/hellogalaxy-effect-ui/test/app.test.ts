import assert from 'node:assert/strict';
import { it } from 'node:test';
import { setImmediate } from 'node:timers/promises';

import { memoryLocationPlugin } from '@uirouter/core';
import { Effect, Layer } from 'effect';
import { TestClock } from 'effect/testing';
import { HtmlLocator, HtmlPlay } from 'effect/ui/html/testing';
import { Locator, TestHost } from 'effect/ui/testing';

import { App, Navigate } from '../src/app.ts';
import { createRouter, Observed, Router } from '../src/router.ts';
import { StarsApi } from '../src/stars.ts';

const link = (name: string) => HtmlLocator.role('link', { name });

const heading = (name: string) => HtmlLocator.role('heading', { name });

const status = HtmlLocator.role('status');

/** Counts catalog loads over the real service. */
const countingApi = () => {
  const loads = { catalog: 0 };

  const layer = Layer.effect(
    StarsApi,
    Effect.map(StarsApi, (api) => ({
      ...api,
      list: Effect.suspend(() => {
        loads.catalog += 1;

        return api.list;
      }),
    })),
  ).pipe(Layer.provide(StarsApi.layer));

  return { loads, layer };
};

const setup = (url = '') => {
  const router = createRouter();
  const api = countingApi();

  router.plugin(memoryLocationPlugin);
  router.urlService.url(url);

  const layer = Navigate.layer.pipe(
    Layer.provideMerge(Router.layer(router)),
    Layer.provideMerge(Layer.merge(Observed.layer, api.layer)),
    Layer.provideMerge(TestHost.layer()),
    Layer.provideMerge(TestClock.layer()),
  );

  return { router, loads: api.loads, layer };
};

const run = <E>(test: Effect.Effect<void, E>) => Effect.runPromise(test);

it('opens stars from the list, loading the catalog once', () => {
  const { router, loads, layer } = setup();

  return run(
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(App, {});

      yield* play.expect(status).toHaveText('Loading the star list…');
      yield* TestClock.adjust('200 millis');
      yield* play.expect(status).toHaveText('');
      yield* play.expect(link('Vega')).toHaveAttribute('href', '#/stars/vega');

      yield* play.click(link('Vega'));
      yield* play.expect(status).toHaveText('Loading vega…');
      yield* play.expect(heading('Vega')).toBeAbsent();
      yield* TestClock.adjust('400 millis');
      yield* play.expect(heading('Vega')).toExist();
      yield* play.expect(Locator.text('Observed for 0s')).toExist();
      assert.equal(router.urlService.path(), '/stars/vega');

      yield* TestClock.adjust('2 seconds');
      yield* play.expect(Locator.text('Observed for 2s')).toExist();

      yield* play.click(link('Rigel'));
      yield* TestClock.adjust('400 millis');
      yield* play.expect(heading('Rigel')).toExist();
      yield* play.expect(Locator.text('Observed for 0s')).toExist();

      yield* play.click(link('All stars'));
      yield* play.expect(heading('Rigel')).toBeAbsent();
      assert.equal(loads.catalog, 1);
    }).pipe(Effect.scoped, Effect.provide(layer)),
  );
});

it('follows the last of two quick clicks', () => {
  const { layer } = setup();

  return run(
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(App, {});

      yield* TestClock.adjust('200 millis');
      yield* play.click(link('Vega'));
      yield* TestClock.adjust('200 millis');
      yield* play.click(link('Rigel'));
      yield* play.expect(status).toHaveText('Loading rigel…');
      yield* TestClock.adjust('400 millis');
      yield* play.expect(heading('Rigel')).toExist();
      yield* play.expect(heading('Vega')).toBeAbsent();
      yield* play.expect(HtmlLocator.role('alert')).toBeAbsent();
    }).pipe(Effect.scoped, Effect.provide(layer)),
  );
});

it('opens a star from its url, and reports one that does not exist', () => {
  const { router, layer } = setup('/stars/vega');

  return run(
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(App, {});

      yield* TestClock.adjust('1 second');
      yield* play.expect(heading('Vega')).toExist();

      router.urlService.url('/stars/pluto');
      // No `go` Command runs for a url change, so the play has nothing to wait on.
      yield* Effect.promise(() => setImmediate());
      yield* play
        .expect(HtmlLocator.role('alert'))
        .toHaveText('No star named “pluto”');
      yield* play.expect(heading('Vega')).toExist();

      yield* play.click(link('Vega'));
      yield* play.expect(HtmlLocator.role('alert')).toBeAbsent();
      assert.equal(router.urlService.path(), '/stars/vega');
    }).pipe(Effect.scoped, Effect.provide(layer)),
  );
});

it('offers the list when the first url is a star that does not exist', () => {
  const { layer } = setup('/stars/pluto');

  return run(
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(App, {});

      yield* TestClock.adjust('200 millis');
      yield* play
        .expect(HtmlLocator.role('alert'))
        .toHaveText('No star named “pluto”');
      yield* play.click(HtmlLocator.role('button', { name: 'Show all stars' }));
      yield* TestClock.adjust('200 millis');
      yield* play.expect(link('Vega')).toExist();
    }).pipe(Effect.scoped, Effect.provide(layer)),
  );
});
