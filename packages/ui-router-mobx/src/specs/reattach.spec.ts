import { describe, expect, it } from 'vitest';

import { RouterStore } from '../router-store.js';
import { createTestRouter, hold, testStates, tick } from './test-utils.js';

describe('RouterStore attached again', () => {
  it('ignores a second call of an earlier deregistration function', async () => {
    const router = createTestRouter(testStates);
    const mirror = new RouterStore();
    const first = mirror.attach(router);
    first();
    const second = mirror.attach(router);

    first();
    expect(mirror.attach(router)).toBe(second);

    await router.stateService.go('a');
    expect(mirror.current?.name).toBe('a');

    second();
    await router.stateService.go('b', { id: '1' });
    expect(mirror.current?.name).toBe('a');
  });

  it('keeps pending on the newest transition when one from the last attachment settles', async () => {
    const router = createTestRouter(testStates);
    const mirror = new RouterStore();
    const detach = mirror.attach(router);
    const releaseA = hold(router, 'a');
    const releaseB = hold(router, 'b');
    router.stateService.go('a').catch(() => {});
    await tick();

    detach();
    mirror.attach(router);
    const newest = router.stateService.go('b', { id: '1' });
    await tick();
    releaseA();
    await tick();
    expect(mirror.pending?.to().name).toBe('b');

    releaseB();
    await newest;
    await tick();
    expect(mirror.pending).toBeUndefined();
  });

  it('clears pending when the transition it held ended up superseded while detached', async () => {
    const router = createTestRouter(testStates);
    const mirror = new RouterStore();
    const detach = mirror.attach(router);
    hold(router, 'a');
    router.stateService.go('a').catch(() => {});
    await tick();

    detach();
    await router.stateService.go('b', { id: '1' });
    await tick();
    mirror.attach(router);

    expect(mirror.pending).toBeUndefined();
  });

  it('clears pending once its transition settles, although detached', async () => {
    const router = createTestRouter(testStates);
    const mirror = new RouterStore();
    const detach = mirror.attach(router);
    const release = hold(router, 'a');
    const navigation = router.stateService.go('a');
    await tick();

    detach();
    expect(mirror.pending?.to().name).toBe('a');
    release();
    await navigation;
    await tick();
    expect(mirror.pending).toBeUndefined();
  });

  it('keeps the last failure when attached again', async () => {
    const router = createTestRouter(testStates);
    router.stateService.defaultErrorHandler(() => {});
    const mirror = new RouterStore();
    const detach = mirror.attach(router);
    router.transitionService.onEnter({ entering: 'a' }, () => {
      throw new Error('refused');
    });
    await router.stateService.go('a').catch(() => {});
    await tick();
    const failure = mirror.error;
    expect(failure).toBeDefined();

    detach();
    mirror.attach(router);

    expect(mirror.error).toBe(failure);
  });

  it.each([
    { outcome: 'failure', result: 'throw', detail: new Error('refused') },
    { outcome: 'no failure', result: 'abort', detail: undefined },
  ])(
    'reports $outcome when attached again from the onError hook of a transition that ended in $result',
    async ({ result, detail }) => {
      const router = createTestRouter(testStates);
      router.stateService.defaultErrorHandler(() => {});
      const mirror = new RouterStore();
      const detach = mirror.attach(router);
      router.transitionService.onEnter({ entering: 'a' }, () => {
        if (result === 'throw') throw new Error('refused');

        return false;
      });

      let attached = 0;
      router.transitionService.onError({}, () => {
        detach();
        mirror.attach(router);
        attached += 1;
      });
      await router.stateService.go('a').catch(() => {});
      await tick();

      expect(attached).toBe(1);
      expect(mirror.pending).toBeUndefined();
      expect(mirror.error?.detail).toEqual(detail);
    },
  );
});
