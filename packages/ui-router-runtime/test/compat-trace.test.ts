import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';

import {
  Category,
  memoryLocationPlugin,
  Trace,
  trace,
  tracePlugin,
  UIRouter,
} from '../src/compat.ts';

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

  it('leaves a router with no compat plugin as the root entry makes it', async () => {
    const router = homeRouter();

    trace.enable('TRANSITION');

    assert.deepEqual(await captureConsole(goHome(router)), []);
    assert.equal(router.getPlugin('runtime.trace'), undefined);
    assert.equal(router.trace, undefined);
    assert.equal('trace' in router, false);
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

    router.plugin(memoryLocationPlugin);
    router.dispose(router.getPlugin('runtime.trace'));
    assert.equal(router.trace, undefined);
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
  });

  it('logs nothing for a disposed router', async () => {
    const router = homeRouter();

    router.stateService.defaultErrorHandler(() => undefined);
    router.plugin(memoryLocationPlugin);
    router.dispose();
    trace.enable('TRANSITION');

    assert.equal(router.trace, undefined);
    assert.equal(Object.hasOwn(router, 'trace'), false);
    // A disposed router's transition rejects as it is created, with no hook left to log it.
    assert.deepEqual(
      await captureConsole(async () => {
        await router.stateService.go('home').catch(() => undefined);
      }),
      [],
    );
  });
});
