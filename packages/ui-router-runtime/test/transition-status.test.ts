import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { RejectType, UIRouter } from '../src/index.ts';
import { trackTransitionStatus } from '../src/transition-status.ts';

// @repo/transition-status specs the tracker against core; this holds it to the headless runtime's transitions.

const routerWithStates = () => {
  const router = new UIRouter();
  router.stateService.defaultErrorHandler(() => undefined);

  for (const name of ['a', 'b', 'fails'])
    router.stateRegistry.register({ name });

  router.transitionService.onEnter({ entering: 'fails' }, () =>
    Promise.reject(new Error('boom')),
  );

  return router;
};

/** Each write as `pending state / error type`. */
const track = (router: UIRouter) => {
  const writes: string[] = [];

  const stop = trackTransitionStatus(router, ({ pending, error }) =>
    writes.push(`${pending?.to().name ?? '-'} / ${error?.type ?? '-'}`),
  );

  return { writes, stop };
};

/** Holds every transition entering `state` until the returned function runs. */
const hold = (router: UIRouter, state: string): (() => void) => {
  let release!: () => void;

  const held = new Promise<void>((resolve) => {
    release = resolve;
  });

  router.transitionService.onEnter({ entering: state }, () => held);

  return release;
};

const settled = () => new Promise((resolve) => setImmediate(resolve));

describe('trackTransitionStatus on the runtime', () => {
  it('writes a transition as it starts and clears it on success', async () => {
    const router = routerWithStates();
    const { writes } = track(router);

    await router.stateService.go('a');
    await settled();

    assert.deepEqual(writes, ['a / -', '- / -']);
  });

  it('reports an ERROR rejection until the next transition starts', async () => {
    const router = routerWithStates();
    const { writes } = track(router);

    await assert.rejects(router.stateService.go('fails'));
    await settled();
    await router.stateService.go('a');
    await settled();

    assert.deepEqual(writes, [
      'fails / -',
      `- / ${RejectType.ERROR}`,
      'a / -',
      '- / -',
    ]);
  });

  it('never reports a transition an onBefore hook fails', async () => {
    const router = routerWithStates();
    router.transitionService.onBefore({ to: 'a' }, () => {
      throw new Error('boom');
    });
    const { writes } = track(router);

    await assert.rejects(router.stateService.go('a'), {
      type: RejectType.ERROR,
    });
    await settled();

    assert.deepEqual(writes, []);
  });

  it('reports no error for an abort', async () => {
    const router = routerWithStates();
    router.transitionService.onEnter({ entering: 'a' }, () => false);
    const { writes } = track(router);

    await assert.rejects(router.stateService.go('a'));
    await settled();

    assert.deepEqual(writes, ['a / -', '- / -']);
  });

  it('keeps the newer transition pending when a superseded one settles', async () => {
    const router = routerWithStates();
    const releaseA = hold(router, 'a');
    const releaseB = hold(router, 'b');
    const { writes } = track(router);

    const first = router.stateService.go('a');
    await settled();
    const second = router.stateService.go('b');
    await settled();

    releaseA();
    await assert.rejects(first);
    await settled();
    assert.deepEqual(writes, ['a / -', 'b / -']);

    releaseB();
    await second;
    await settled();
    assert.deepEqual(writes, ['a / -', 'b / -', '- / -']);
  });

  it('picks up a transition already running, and stops when told', async () => {
    const router = routerWithStates();
    const release = hold(router, 'a');
    const going = router.stateService.go('a');
    await settled();

    const { writes, stop } = track(router);
    assert.deepEqual(writes, ['a / -']);

    release();
    await going;
    await settled();
    stop();
    await router.stateService.go('b');
    await settled();

    assert.deepEqual(writes, ['a / -', '- / -']);
  });
});
