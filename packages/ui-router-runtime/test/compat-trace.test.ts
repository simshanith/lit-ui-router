import assert from 'node:assert/strict';
import { after, afterEach, describe, it } from 'node:test';

import {
  Category,
  hashLocationPlugin,
  memoryLocationPlugin,
  navigationLocationPlugin,
  pushStateLocationPlugin,
  Trace,
  trace,
  tracePlugin,
  UIRouter,
} from '../src/compat.ts';
import type { CompatLocation } from '../src/compat.ts';

import { createFakeBrowser } from './fake-browser.ts';
import { createWindow } from './happy-window.ts';
import { captureConsole } from './trace-cases.ts';

// Core's `trace` singleton on ./compat: the tracer of each router that installs a compat location plugin, and of no other.

const HOME_LINES = [
  `Transition #0-R: Started  -> "Transition#0( ''{} -> 'home'{} )"`,
  `Transition #0-R: <- Success  "Transition#0( ''{} -> 'home'{} )", final state: home`,
];

const TRACER_KEPT =
  'warn tracePlugin is already installed on this router: its tracer stays, and the `trace` option is ignored';

const homeRouter = (): UIRouter => {
  const router = new UIRouter();

  router.stateRegistry.register({ name: 'home' });

  return router;
};

const goHome = (router: UIRouter) => async () => {
  await router.stateService.go('home');
};

const windows: ReturnType<typeof createWindow>[] = [];

after(() => Promise.all(windows.map((window) => window.happyDOM.close())));

// The fake browser takes no write to `location.hash`; happy-dom does.
const openWindow = () => {
  const window = createWindow('https://example.test/');

  windows.push(window);

  return window;
};

const fakeWindow = () => createFakeBrowser('https://example.test/').window;

// Node has no Navigation API, so the navigation plugin installs through its fallback; the native path is the browser project's.
const LOCATIONS: readonly (readonly [
  label: string,
  install: (router: UIRouter) => CompatLocation,
])[] = [
  ['memory', (router) => router.plugin(memoryLocationPlugin)],
  [
    'hash',
    (router) => router.plugin(hashLocationPlugin, { window: openWindow() }),
  ],
  [
    'push-state',
    (router) =>
      router.plugin(pushStateLocationPlugin, { window: fakeWindow() }),
  ],
  [
    'navigation (its fallback)',
    (router) =>
      router.plugin(navigationLocationPlugin, {
        fallback: (owner) =>
          pushStateLocationPlugin(owner, { window: fakeWindow() }),
      }),
  ],
];

describe("./compat's trace singleton", () => {
  afterEach(() => {
    trace.disable();
  });

  it('is the trace of a router with a compat location plugin', async () => {
    const router = homeRouter();

    assert.ok(trace instanceof Trace);
    router.plugin(memoryLocationPlugin);
    assert.equal(router.trace, trace);

    trace.enable(Category.TRANSITION);

    assert.deepEqual(await captureConsole(goHome(router)), HOME_LINES);
  });

  it('traces a transition to a state registered from a class marked __uiRouterState', async () => {
    class Marked {
      static readonly __uiRouterState = true;
      name = 'marked';
      url = '/marked';
    }

    const router = new UIRouter();

    router.plugin(memoryLocationPlugin);
    trace.enable(Category.TRANSITION);

    assert.equal(router.stateRegistry.register(Marked).name, 'marked');
    assert.deepEqual(
      await captureConsole(async () => {
        await router.stateService.go('marked');
      }),
      HOME_LINES.map((line) => line.replaceAll('home', 'marked')),
    );
    assert.equal(router.stateService.href('marked'), '#/marked');
  });

  for (const [label, install] of LOCATIONS)
    it(`reaches a router through the ${label} location, and no router beside it`, async () => {
      const compat = homeRouter();
      const beside = homeRouter();

      assert.equal(install(compat).trace, trace);
      assert.equal(compat.trace, trace);
      trace.enable('TRANSITION');

      assert.deepEqual(await captureConsole(goHome(beside)), []);
      assert.equal(beside.getPlugin('runtime.trace'), undefined);
      assert.equal(beside.trace, undefined);
      assert.equal('trace' in beside, false);
      assert.deepEqual(await captureConsole(goHome(compat)), HOME_LINES);

      compat.dispose();
    });

  it('puts nothing on the router class', () => {
    assert.equal('trace' in UIRouter.prototype, false);
    // SAFETY: reads a key the class does not declare.
    assert.equal((UIRouter.prototype as { trace?: Trace }).trace, undefined);
  });

  it('is the trace of a router with no location once the router installs it', async () => {
    const router = homeRouter();
    const plugin = router.plugin(tracePlugin, { trace });

    assert.equal(router.trace, trace);
    trace.enable('TRANSITION');

    assert.deepEqual(await captureConsole(goHome(router)), HOME_LINES);
    assert.equal(router.getPlugin('runtime.trace'), plugin);
  });

  it('leaves a router the tracer its own tracePlugin install made, and says so', async () => {
    const router = homeRouter();
    const own = router.plugin(tracePlugin).trace;

    assert.deepEqual(
      await captureConsole(() => {
        router.plugin(memoryLocationPlugin);
      }),
      [TRACER_KEPT],
    );

    assert.notEqual(own, trace);
    assert.equal(router.trace, own);
    trace.enable();

    assert.deepEqual(await captureConsole(goHome(router)), []);
    assert.equal(own.enabled('TRANSITION'), false);
  });

  it('traces again when the plugin is installed after its dispose', async () => {
    const router = homeRouter();

    const location = router.plugin(memoryLocationPlugin);

    router.dispose(router.getPlugin('runtime.trace'));
    // As core's, the tracer stays on the router, with no hooks behind it.
    assert.equal(router.trace, trace);
    assert.equal(location.trace, trace);
    trace.enable('TRANSITION');

    assert.deepEqual(await captureConsole(goHome(router)), []);

    const plugin = router.plugin(tracePlugin, { trace });

    assert.equal(router.getPlugin('runtime.trace'), plugin);
    assert.equal(router.trace, trace);
    assert.deepEqual(
      await captureConsole(async () => {
        await router.stateService.go('home', {}, { reload: true });
      }),
      [
        `Transition #1-R: Started  -> "Transition#1( 'home'{} -> 'home'{} )"`,
        `Transition #1-R: <- Success  "Transition#1( 'home'{} -> 'home'{} )", final state: home`,
      ],
    );

    router.dispose(plugin);

    const own = router.plugin(tracePlugin).trace;

    // The location reads the router's tracer, so it follows a reinstall.
    assert.notEqual(own, trace);
    assert.equal(router.trace, own);
    assert.equal(location.trace, own);
  });

  it('logs nothing for a disposed router', async () => {
    const router = homeRouter();

    router.stateService.defaultErrorHandler(() => undefined);
    router.plugin(memoryLocationPlugin);
    router.dispose();
    trace.enable('TRANSITION');

    assert.equal(router.trace, trace);
    // A disposed router's transition rejects as it is created, with no hook left to log it.
    assert.deepEqual(
      await captureConsole(async () => {
        await router.stateService.go('home').catch(() => undefined);
      }),
      [],
    );
  });
});
