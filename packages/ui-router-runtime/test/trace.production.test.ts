import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { UIRouter } from '../src/router.ts';
import { Trace, tracePlugin } from '../src/trace.ts';

import { captureConsole } from './trace-cases.ts';

// src under production's DEV (test/production-env.ts): trace still logs, as an app turns it on in a deployed build.

describe('trace (production DEV)', () => {
  it('logs transitions, with the rejection as the production build prints it, and no HOOK warning', async () => {
    const router = new UIRouter();
    const { trace } = router.plugin(tracePlugin);

    router.stateService.defaultErrorHandler(() => undefined);
    router.stateRegistry.register({ name: 'home' });
    router.transitionService.onStart({}, () => false);

    assert.deepEqual(
      await captureConsole(async () => {
        trace.enable('HOOK', 'TRANSITION');
        await router.stateService.go('home').catch(() => undefined);
      }),
      [
        `Transition #0-R: Started  -> "Transition#0( ''{} -> 'home'{} )"`,
        `Transition #0-R: <- Rejected "Transition#0( ''{} -> 'home'{} )", reason: Transition Rejection($id: N type: 3, message: ABORTED)`,
      ],
    );
  });

  it('keeps the first tracer without a warning when a later install names another', async () => {
    const router = new UIRouter();
    const plugin = router.plugin(tracePlugin);

    assert.deepEqual(
      await captureConsole(() => {
        assert.equal(
          router.plugin(tracePlugin, { trace: new Trace() }),
          plugin,
        );
      }),
      [],
    );
  });
});
