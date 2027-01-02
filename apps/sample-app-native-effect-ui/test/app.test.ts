import assert from 'node:assert/strict';
import { it } from 'node:test';
import { setImmediate } from 'node:timers/promises';

import * as Linking from '@effect/ui-native/kit/Linking';
import * as Native from '@effect/ui-native/Native';
import { TestDevice } from '@effect/ui-native/testing';
import { Effect, Layer, Option } from 'effect';
import { Locator, Play, TestHost } from 'effect/ui/testing';
import { go } from 'ui-router-effect';

import { App } from '../src/app.ts';
import { START_URL } from '../src/router.ts';
import { Routing } from '../src/routing.ts';
import { SessionStorage } from '../src/session.ts';
import { stars, StarsApi } from '../src/stars.ts';

const LIST = 'Milky Way stars';

const VEGA = 'hellogalaxy://galaxy/stars/vega';

const ASTRONAUT = 'hellogalaxy://galaxy/astronaut';

const title = Locator.testId('title');

const backControl = Locator.testId('back');

const star = (id: string) => Locator.testId(`star-${id}`);

/** Storage that outlives a launch, as a device's does. */
const makeStorage = () => {
  let text: string | null = null;

  return {
    read: () => text,
    write: (session: string) => {
      text = session;
    },
    clear: () => {
      text = null;
    },
  };
};

const startApp = () => Play.make(App, {});

interface Session {
  readonly device: ReturnType<typeof TestDevice.make>;
  readonly play: Effect.Success<ReturnType<typeof startApp>>;
  readonly routing: Routing['Service'];
  /** The entries' urls, the current one in brackets. */
  readonly history: () => string;
}

interface Launch {
  readonly platform?: TestDevice.Platform;
  /** What `Linking.initialURL` reports. */
  readonly link?: string;
  readonly storage?: ReturnType<typeof makeStorage>;
}

/** One launch of the app, from its first read of the launch link until the system ends it. */
const launch = <E>(
  { platform = 'android', link, storage = makeStorage() }: Launch,
  session: (app: Session) => Effect.Effect<void, E, TestHost.TestHost>,
) => {
  const device = TestDevice.make(platform);
  device.setInitialURL(link);

  const layer = Routing.layer.pipe(
    Layer.provideMerge(
      Layer.mergeAll(
        Layer.succeed(StarsApi, { fetchAll: Effect.succeed(stars) }),
        Layer.succeed(SessionStorage, storage),
        Layer.succeed(Native.Device, device),
      ),
    ),
    Layer.provideMerge(TestHost.layer()),
  );

  return Effect.runPromise(
    Effect.gen(function* () {
      const routing = yield* Routing;
      const play = yield* startApp();

      const history = () =>
        routing.location.history.entries
          .map(({ url }, at) =>
            at === routing.location.history.index ? `[${url}]` : url,
          )
          .join(' ');

      yield* session({ device, play, routing, history });
    }).pipe(Effect.scoped, Effect.provide(layer)),
  );
};

const pressBack = ({ device }: Session) =>
  Effect.andThen(
    Effect.sync(() => device.pressBack()),
    TestHost.settle,
  );

const openLink = ({ device }: Session, link: string) =>
  Effect.andThen(
    Effect.sync(() => device.receiveURL(link)),
    TestHost.settle,
  );

const exits = ({ device }: Session) =>
  device.log().filter(({ _tag }) => _tag === 'Exit').length;

it('Back still closes the app after a url no state has opened the list', () =>
  launch({}, (app) =>
    Effect.gen(function* () {
      const { play, routing, history } = app;
      yield* play.fire(star('vega'), 'press');
      yield* play.expect(title).toHaveText('Vega');
      routing.router.urlService.url('/nowhere', false);
      // Started outside the page, so `settle` alone doesn't wait for it.
      yield* Effect.promise(() => setImmediate());
      yield* TestHost.settle;
      yield* play.expect(title).toHaveText(LIST);
      assert.equal(
        history(),
        '/galaxy/stars /galaxy/stars/vega /nowhere [/galaxy/stars]',
      );

      // Onto `/nowhere`, which opens the list again.
      yield* pressBack(app);
      yield* play.expect(title).toHaveText(LIST);
      yield* pressBack(app);
      yield* play.expect(title).toHaveText('Vega');
      yield* pressBack(app);
      yield* play.expect(title).toHaveText(LIST);
      assert.equal(exits(app), 0);

      yield* pressBack(app);
      assert.equal(exits(app), 1);
    }),
  ));

it('Back goes to the previous star, then the list, then closes the app', () =>
  launch({}, (app) =>
    Effect.gen(function* () {
      const { play, routing, history } = app;
      yield* play.expect(title).toHaveText(LIST);
      yield* play.expect(backControl).toBeAbsent();

      yield* play.fire(star('vega'), 'press');
      yield* play.expect(title).toHaveText('Vega');
      // The star screen links to no sibling, so ask the router.
      yield* go(routing.router, 'galaxy.stars.star', { starId: 'rigel' });
      yield* TestHost.settle;
      yield* play.expect(title).toHaveText('Rigel');

      // The previous entry is a sibling, not the parent.
      yield* pressBack(app);
      yield* play.expect(title).toHaveText('Vega');
      yield* pressBack(app);
      yield* play.expect(title).toHaveText(LIST);
      assert.equal(
        history(),
        '[/galaxy/stars] /galaxy/stars/vega /galaxy/stars/rigel',
      );
      assert.equal(exits(app), 0);

      yield* pressBack(app);
      assert.equal(exits(app), 1);
    }),
  ));

it('the Back control goes back on iOS, which has no Back key', () =>
  launch({ platform: 'ios' }, ({ play }) =>
    Effect.gen(function* () {
      yield* play.fire(star('vega'), 'press');
      yield* play.expect(title).toHaveText('Vega');
      yield* play.fire(backControl, 'press');
      yield* play.expect(title).toHaveText(LIST);
      yield* play.expect(backControl).toBeAbsent();
    }),
  ));

it('a refused Back keeps the history and the screen', () =>
  launch({}, (app) =>
    Effect.gen(function* () {
      const { play, routing, history } = app;
      yield* play.fire(star('vega'), 'press');

      const allow = routing.router.transitionService.onStart(
        { from: 'galaxy.stars.star' },
        () => false,
      );

      yield* pressBack(app);
      yield* play.expect(title).toHaveText('Vega');
      assert.equal(history(), '/galaxy/stars [/galaxy/stars/vega]');

      allow();
      yield* pressBack(app);
      yield* play.expect(title).toHaveText(LIST);
      assert.equal(history(), '[/galaxy/stars] /galaxy/stars/vega');
      assert.equal(exits(app), 0);
    }),
  ));

it('a second Back while a guard decides does not close the app', () =>
  launch({}, (app) =>
    Effect.gen(function* () {
      const { play, routing } = app;
      yield* play.fire(star('vega'), 'press');

      let answer: (leave: boolean) => void = () => undefined;

      routing.router.transitionService.onStart(
        { from: 'galaxy.stars.star' },
        () =>
          new Promise<boolean>((resolve) => {
            answer = resolve;
          }),
      );

      yield* pressBack(app);
      yield* pressBack(app);
      assert.equal(exits(app), 0);

      answer(false);
      yield* play.expect(title).toHaveText('Vega');
      assert.equal(exits(app), 0);
    }),
  ));

it('a cold deep link opens its screen over the list', () =>
  launch({ link: VEGA }, (app) =>
    Effect.gen(function* () {
      const { play, history } = app;
      yield* play.expect(title).toHaveText('Vega');
      assert.equal(history(), '/galaxy/stars [/galaxy/stars/vega]');

      yield* pressBack(app);
      yield* play.expect(title).toHaveText(LIST);
      yield* pressBack(app);
      assert.equal(exits(app), 1);
    }),
  ));

it('a cold link no state has opens the list', () =>
  launch({ link: 'hellogalaxy://nowhere' }, ({ play, history }) =>
    Effect.gen(function* () {
      yield* play.expect(title).toHaveText(LIST);
      assert.equal(history(), `[${START_URL}]`);
    }),
  ));

it('a cold link to a star that does not exist says so, over the list', () =>
  launch({ link: 'hellogalaxy://galaxy/stars/pluto' }, (app) =>
    Effect.gen(function* () {
      const { play } = app;
      yield* play
        .expect(Locator.testId('error'))
        .toHaveText('No star named “pluto”');

      yield* pressBack(app);
      yield* play.expect(title).toHaveText(LIST);
      assert.equal(exits(app), 0);
    }),
  ));

it('a warm deep link is a new entry, and the launch link is not applied again', () =>
  launch({ link: VEGA }, (app) =>
    Effect.gen(function* () {
      const { device, play, history } = app;
      yield* openLink(app, ASTRONAUT);
      yield* play.expect(title).toHaveText('Someone is exploring out here too');
      assert.equal(
        history(),
        '/galaxy/stars /galaxy/stars/vega [/galaxy/astronaut]',
      );

      // As Android does, the device still reports the link that launched the app.
      const reported = yield* Linking.initialURL.pipe(
        Effect.provideService(Native.Device, device),
      );

      assert.equal(Option.getOrNull(reported), VEGA);

      yield* openLink(app, 'hellogalaxy://nowhere');
      assert.match(history(), /\[\/galaxy\/astronaut\]$/);

      yield* pressBack(app);
      yield* play.expect(title).toHaveText('Vega');
    }),
  ));

it('restores the session when the system ended the app, past a stale launch link', async () => {
  const storage = makeStorage();

  await launch({ link: VEGA, storage }, (app) =>
    Effect.gen(function* () {
      yield* openLink(app, ASTRONAUT);
      yield* app.play
        .expect(title)
        .toHaveText('Someone is exploring out here too');
    }),
  );

  // The system recreates the app with the link that first launched it.
  await launch({ link: VEGA, storage }, (app) =>
    Effect.gen(function* () {
      const { play, history } = app;
      yield* play.expect(title).toHaveText('Someone is exploring out here too');
      assert.equal(
        history(),
        '/galaxy/stars /galaxy/stars/vega [/galaxy/astronaut]',
      );
      yield* pressBack(app);
      yield* play.expect(title).toHaveText('Vega');
    }),
  );

  // A different link wins over the saved session.
  await launch({ link: ASTRONAUT, storage }, ({ play, history }) =>
    Effect.gen(function* () {
      yield* play.expect(title).toHaveText('Someone is exploring out here too');
      assert.equal(history(), '/galaxy/stars [/galaxy/astronaut]');
    }),
  );
});

it('starts fresh after Back closed the app', async () => {
  const storage = makeStorage();

  await launch({ link: VEGA, storage }, (app) =>
    Effect.gen(function* () {
      yield* pressBack(app);
      assert.notEqual(storage.read(), null);
      yield* pressBack(app);
      assert.equal(exits(app), 1);
      assert.equal(storage.read(), null);
    }),
  );

  // Reopened from the launcher, Android reports no link.
  await launch({ storage }, ({ play, history }) =>
    Effect.gen(function* () {
      yield* play.expect(title).toHaveText(LIST);
      assert.equal(history(), `[${START_URL}]`);
    }),
  );
});

it('stays fresh when a screen was still loading as Back closed the app', async () => {
  const storage = makeStorage();

  await launch({ storage }, (app) =>
    Effect.gen(function* () {
      const { play, routing } = app;
      let load: () => void = () => undefined;

      routing.router.transitionService.onStart(
        { to: 'galaxy.stars.star' },
        () =>
          new Promise<void>((resolve) => {
            load = resolve;
          }),
      );

      yield* play.fire(star('vega'), 'press');
      yield* pressBack(app);
      assert.equal(exits(app), 1);

      load();
      yield* TestHost.settle;
      yield* play.expect(title).toHaveText(LIST);
      assert.equal(storage.read(), null);
    }),
  );
});

const MALFORMED = 'hellogalaxy://galaxy/stars/%E0%A4%A';

it('a malformed cold link opens the list', () =>
  launch({ link: MALFORMED }, ({ play, history }) =>
    Effect.gen(function* () {
      yield* play.expect(title).toHaveText(LIST);
      assert.equal(history(), `[${START_URL}]`);
    }),
  ));

it('a malformed warm link changes nothing', () =>
  launch({ link: VEGA }, (app) =>
    Effect.gen(function* () {
      yield* openLink(app, MALFORMED);
      yield* app.play.expect(title).toHaveText('Vega');
      assert.equal(app.history(), '/galaxy/stars [/galaxy/stars/vega]');

      yield* openLink(app, ASTRONAUT);
      yield* app.play
        .expect(title)
        .toHaveText('Someone is exploring out here too');
    }),
  ));

const LIST_PATHS = [
  'galaxy',
  'galaxy/',
  'galaxy/stars',
  'galaxy/stars/',
  'galaxy/stars/?utm=1',
  'galaxy?utm=1',
];

const savedSession = (index: number, launchUrl: string | null) =>
  JSON.stringify({
    history: {
      entries: [{ url: START_URL }, { url: '/galaxy/astronaut' }],
      index,
    },
    launchUrl,
  });

for (const link of ['hellogalaxy://nowhere', MALFORMED])
  it(`a cold link no state has restores a saved session: ${link}`, () => {
    const storage = makeStorage();
    storage.write(savedSession(1, null));

    return launch({ link, storage }, ({ history }) =>
      Effect.sync(() => {
        assert.equal(history(), '/galaxy/stars [/galaxy/astronaut]');
      }),
    );
  });

for (const index of [0, 1])
  it(`a save with a malformed url counts as none, at entry ${index} of two`, () => {
    const storage = makeStorage();

    storage.write(
      JSON.stringify({
        history: {
          entries: [{ url: '/galaxy/stars/%E0%A4%A' }, { url: START_URL }],
          index,
        },
        launchUrl: VEGA,
      }),
    );

    return launch({ link: VEGA, storage }, ({ play, history }) =>
      Effect.gen(function* () {
        yield* play.expect(title).toHaveText('Vega');
        assert.equal(history(), '/galaxy/stars [/galaxy/stars/vega]');
      }),
    );
  });

for (const path of LIST_PATHS) {
  it(`a cold link to ${path} wins over a saved session`, () => {
    const storage = makeStorage();
    storage.write(savedSession(1, null));

    return launch(
      { link: `hellogalaxy://${path}`, storage },
      ({ play, history }) =>
        Effect.gen(function* () {
          yield* play.expect(title).toHaveText(LIST);
          assert.equal(history(), `[${START_URL}]`);
        }),
    );
  });

  it(`a warm link to ${path} opens the list as a new entry`, () =>
    launch({ link: VEGA }, (app) =>
      Effect.gen(function* () {
        yield* openLink(app, `hellogalaxy://${path}`);
        yield* app.play.expect(title).toHaveText(LIST);
        assert.equal(
          app.history(),
          '/galaxy/stars /galaxy/stars/vega [/galaxy/stars]',
        );
      }),
    ));
}

it('a link to a star takes a trailing slash', () =>
  launch({ link: `${VEGA}/` }, ({ play, history }) =>
    Effect.gen(function* () {
      yield* play.expect(title).toHaveText('Vega');
      assert.equal(history(), '/galaxy/stars [/galaxy/stars/vega]');
    }),
  ));

for (const index of [9, 2, -1])
  it(`a save at entry ${index} of two counts as none, so its link opens again`, () => {
    const storage = makeStorage();
    storage.write(savedSession(index, VEGA));

    return launch({ link: VEGA, storage }, ({ play, history }) =>
      Effect.gen(function* () {
        yield* play.expect(title).toHaveText('Vega');
        assert.equal(history(), '/galaxy/stars [/galaxy/stars/vega]');
      }),
    );
  });

for (const path of LIST_PATHS)
  it(`a cold link to ${path} opens the list with nothing behind it`, () =>
    launch({ link: `hellogalaxy://${path}` }, (app) =>
      Effect.gen(function* () {
        yield* app.play.expect(title).toHaveText(LIST);
        assert.equal(app.history(), `[${START_URL}]`);
        yield* pressBack(app);
        assert.equal(exits(app), 1);
      }),
    ));

for (const save of [
  '{',
  'null',
  '{"launchUrl":null}',
  '{"history":{"entries":[null],"index":0},"launchUrl":null}',
])
  it(`a damaged save starts at the list: ${save}`, () => {
    const storage = makeStorage();
    storage.write(save);

    return launch({ storage }, ({ play, history }) =>
      Effect.gen(function* () {
        yield* play.expect(title).toHaveText(LIST);
        assert.equal(history(), `[${START_URL}]`);
      }),
    );
  });
