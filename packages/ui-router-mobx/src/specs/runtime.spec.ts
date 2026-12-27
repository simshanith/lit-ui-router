import { afterEach, describe, expect, it } from 'vitest';
import { reaction } from 'mobx';
import { RejectType, UIRouter } from 'ui-router-runtime';
import { memoryLocationPlugin } from 'ui-router-runtime/location/memory';
import { urlRulesPlugin } from 'ui-router-runtime/url-rules';

import { RouterStore } from '../router-store.js';
import { testStates, tick } from './test-utils.js';

const routers: UIRouter[] = [];

afterEach(() => routers.splice(0).forEach((router) => router.dispose()));

const runtimeRouter = (): UIRouter => {
  const router = new UIRouter();
  routers.push(router);
  router.plugin(memoryLocationPlugin);
  router.plugin(urlRulesPlugin);
  router.stateService.defaultErrorHandler(() => {});
  testStates.forEach((state) => router.stateRegistry.register({ ...state }));

  return router;
};

const holdRuntime = (router: UIRouter, state: string): (() => void) => {
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  router.transitionService.onEnter({ entering: state }, () => held);

  return release;
};

describe('RouterStore on ui-router-runtime', () => {
  it('mirrors transitions, params, includes() and reactions without type casts', async () => {
    const router = runtimeRouter();
    const store = RouterStore.for(router);
    const seen: (string | undefined)[] = [];

    const stopReaction = reaction(
      () => store.current?.name,
      (name) => seen.push(name),
    );

    await router.stateService.go('b', { id: '42' });
    expect(store.current?.name).toBe('b');
    expect(store.params.id).toBe('42');
    expect(store.transition?.to().name).toBe('b');
    expect(store.includes('b')).toBe(true);
    expect(store.includes('b', { id: '42' })).toBe(true);
    expect(store.includes('b', { id: '99' })).toBe(false);
    expect(store.includes('a')).toBe(false);

    await router.stateService.go('b.child');
    expect(store.current?.name).toBe('b.child');
    expect(store.includes('b.**')).toBe(true);
    expect(store.includes('b', { id: '42' })).toBe(true);
    expect(seen).toEqual(['b', 'b.child']);

    stopReaction();
  });

  it('tracks pending transitions and ERROR rejections on ui-router-runtime', async () => {
    const router = runtimeRouter();
    router.stateRegistry.register({ name: 'boom', url: '/boom' });
    router.transitionService.onEnter({ entering: 'boom' }, () => {
      throw new Error('runtime boom');
    });

    const store = RouterStore.for(router);
    const release = holdRuntime(router, 'a');

    const going = router.stateService.go('a');
    await tick();
    expect(store.pending?.to().name).toBe('a');
    expect(store.error).toBeUndefined();

    release();
    await going;
    await tick();
    expect(store.pending).toBeUndefined();
    expect(store.current?.name).toBe('a');

    await expect(router.stateService.go('boom')).rejects.toBeDefined();
    await tick();
    expect(store.pending).toBeUndefined();
    expect(store.error?.type).toBe(RejectType.ERROR);
    expect(store.error?.detail).toEqual(new Error('runtime boom'));
  });

  it('detaches cleanly and tolerates router.dispose()', async () => {
    const router = runtimeRouter();
    const store = new RouterStore();
    const detach = store.attach(router);

    await router.stateService.go('a');
    expect(store.current?.name).toBe('a');

    detach();
    await router.stateService.go('b', { id: '7' });
    expect(store.current?.name).toBe('a');

    router.dispose();
  });
});
