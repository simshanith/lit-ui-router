import assert from 'node:assert/strict';
import { it } from 'node:test';
import { setImmediate } from 'node:timers/promises';

import { Effect, Layer } from 'effect';
import { TestClock } from 'effect/testing';
import { HtmlLocator, HtmlPlay } from 'effect/ui/html/testing';
import { Locator, TestHost } from 'effect/ui/testing';
import { memoryLocationPlugin } from 'ui-router-runtime/location/memory';

import { App, appProps } from '../src/app.ts';
import { ModelViewerLibrary } from '../src/model-viewer.ts';
import { createRouter, Observed, Router } from '../src/router.ts';
import { StarsApi } from '../src/stars.ts';

const link = (name: string) => HtmlLocator.role('link', { name });

const alert = HtmlLocator.role('alert');

const heading = (name: string) => HtmlLocator.role('heading', { name });

const status = HtmlLocator.role('status');

/** Counts catalog loads over the real service. */
const countingApi = () => {
  const loads = { catalog: 0 };

  const layer = Layer.effect(
    StarsApi,
    Effect.map(StarsApi, (api) => ({
      fetchAll: Effect.suspend(() => {
        loads.catalog += 1;

        return api.fetchAll;
      }),
    })),
  ).pipe(Layer.provide(StarsApi.layer));

  return { loads, layer };
};

/** `<model-viewer>` needs a DOM, so the tests wait as long as a download might and define nothing. */
const SlowLibrary = Layer.succeed(ModelViewerLibrary, {
  load: Effect.sleep('400 millis'),
});

const setup = (url = '', api = countingApi()) => {
  const makeRouter = () => {
    const router = createRouter();

    router.plugin(memoryLocationPlugin);
    router.urlService.url(url);

    return router;
  };

  const layer = Router.layer(makeRouter).pipe(
    Layer.provideMerge(Layer.mergeAll(Observed.layer, api.layer, SlowLibrary)),
    Layer.provideMerge(TestHost.layer()),
    Layer.provideMerge(TestClock.layer()),
  );

  return {
    loads: api.loads,
    layer,
    play: Effect.flatMap(Router, (router) =>
      HtmlPlay.make(App, appProps(router)),
    ),
  };
};

/** An api that answers at once, so the first transition settles before the page mounts. */
const instantApi = (fetchAll: StarsApi['Service']['fetchAll']) => ({
  loads: { catalog: 0 },
  layer: Layer.succeed(StarsApi, { fetchAll }),
});

const run = <E>(test: Effect.Effect<void, E>) => Effect.runPromise(test);

it('opens stars from the list, loading the catalog once', () => {
  const { loads, layer, play: start } = setup();

  return run(
    Effect.gen(function* () {
      const router = yield* Router;
      const play = yield* start;

      yield* play.expect(status).toHaveText('Loading galaxy.stars…');
      yield* TestClock.adjust('200 millis');
      yield* play.expect(status).toHaveText('Under galaxy.stars');
      yield* play
        .expect(link('Vega'))
        .toHaveAttribute('href', '#/galaxy/stars/vega');

      yield* play.click(link('Vega'));
      yield* play.expect(heading('Vega')).toExist();
      yield* play.expect(link('Vega')).toHaveAttribute('aria-current', 'page');
      assert.equal(router.urlService.path(), '/galaxy/stars/vega');

      yield* TestClock.adjust('2 seconds');
      yield* play.expect(Locator.text('observing vega for 2s')).toExist();

      yield* play.click(link('Rigel'));
      yield* play.expect(heading('Rigel')).toExist();
      yield* play.expect(Locator.text('observing rigel for 0s')).toExist();

      yield* play.click(link('Stars'));
      yield* play.expect(heading('Rigel')).toBeAbsent();
      assert.equal(loads.catalog, 1);
    }).pipe(Effect.scoped, Effect.provide(layer)),
  );
});

it('waits for the astronaut, keeping the settled page until then', () => {
  const { layer, play: start } = setup('/galaxy/stars/vega');

  return run(
    Effect.gen(function* () {
      const play = yield* start;

      yield* TestClock.adjust('200 millis');
      yield* play.click(link('Astronaut'));
      yield* play.expect(status).toHaveText('Loading galaxy.astronaut…');
      yield* play.expect(heading('Vega')).toExist();
      yield* TestClock.adjust('400 millis');
      yield* play.expect(status).toHaveText('Elsewhere in the galaxy');
      yield* play.expect(Locator.tag('model-viewer')).toExist();
      yield* play.expect(heading('Vega')).toBeAbsent();
    }).pipe(Effect.scoped, Effect.provide(layer)),
  );
});

it('follows the last of two quick clicks', () => {
  const { layer, play: start } = setup();

  return run(
    Effect.gen(function* () {
      const play = yield* start;

      yield* TestClock.adjust('200 millis');
      yield* play.click(link('Astronaut'));
      yield* TestClock.adjust('200 millis');
      yield* play.click(link('Rigel'));
      yield* TestClock.adjust('400 millis');
      yield* play.expect(heading('Rigel')).toExist();
      yield* play.expect(Locator.tag('model-viewer')).toBeAbsent();
      yield* play.expect(alert).toBeAbsent();
    }).pipe(Effect.scoped, Effect.provide(layer)),
  );
});

it('reports a url whose star does not exist, and clears it on a click', () => {
  const { layer, play: start } = setup('/galaxy/stars/vega');

  return run(
    Effect.gen(function* () {
      const router = yield* Router;
      const play = yield* start;

      yield* TestClock.adjust('200 millis');
      yield* play.expect(heading('Vega')).toExist();

      router.urlService.url('/galaxy/stars/pluto');
      // No `go` Command runs for a url change, so the play has nothing to wait on.
      yield* Effect.promise(() => setImmediate());
      yield* play.expect(alert).toHaveText('No star named “pluto”');
      yield* play.expect(heading('Vega')).toExist();

      yield* play.click(link('Vega'));
      yield* play.expect(alert).toBeAbsent();
      assert.equal(router.urlService.path(), '/galaxy/stars/vega');
    }).pipe(Effect.scoped, Effect.provide(layer)),
  );
});

it('still links to the list when the first url is a star that does not exist', () => {
  const { layer, play: start } = setup('/galaxy/stars/pluto');

  return run(
    Effect.gen(function* () {
      const play = yield* start;

      yield* TestClock.adjust('200 millis');
      yield* play.expect(alert).toHaveText('No star named “pluto”');
      yield* play.click(link('Stars'));
      yield* TestClock.adjust('200 millis');
      yield* play.expect(link('Vega')).toExist();
    }).pipe(Effect.scoped, Effect.provide(layer)),
  );
});

it('reports a first url that failed before the page mounted', () => {
  const { layer, play: start } = setup(
    '/galaxy/stars/pluto',
    instantApi(Effect.succeed([])),
  );

  return run(
    Effect.gen(function* () {
      yield* Effect.promise(() => setImmediate());

      const play = yield* start;

      yield* play.expect(alert).toHaveText('No star named “pluto”');
    }).pipe(Effect.scoped, Effect.provide(layer)),
  );
});

it('keeps the text of a defect off the page', () => {
  const { layer, play: start } = setup(
    '/galaxy/stars',
    instantApi(Effect.die(new Error('secret'))),
  );

  return run(
    Effect.gen(function* () {
      yield* Effect.promise(() => setImmediate());

      const play = yield* start;

      yield* play.expect(alert).toHaveText('Could not load this page');
      yield* play.expect(Locator.text('secret')).toBeAbsent();
    }).pipe(Effect.scoped, Effect.provide(layer)),
  );
});
