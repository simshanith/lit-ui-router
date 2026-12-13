import { afterEach, describe, expect, it } from 'vitest';
import type { UIRouter as CoreUIRouter } from '@uirouter/core';
import { UIRouter } from 'ui-router-runtime';
import { onInvalidPlugin } from 'ui-router-runtime/on-invalid';

import { record } from '../index.ts';
import { readSession } from '../session-schema.ts';
import { settled } from '../testing.ts';

const routers: UIRouter[] = [];

afterEach(() => routers.splice(0).forEach((router) => router.dispose()));

const headless = () => {
  const router = new UIRouter();
  routers.push(router);
  router.stateService.defaultErrorHandler(() => {});

  // SAFETY: the runtime mirrors core's object model; the recorder reads only that surface.
  // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- the runtime's router and core's share no declared type
  return { router, core: router as unknown as CoreUIRouter };
};

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

describe('record on headless ui-router-runtime', () => {
  it('records transitions and rejections without { views: false } or memoryLocationPlugin', async () => {
    const { router, core } = headless();

    router.stateRegistry.register({ name: 'home' });
    router.stateRegistry.register({ name: 'item', params: { id: null } });
    router.stateRegistry.register({ name: 'held' });
    router.stateRegistry.register({ name: 'abort' });
    router.stateRegistry.register({ name: 'boom' });

    let release = () => {};

    router.transitionService.onStart(
      { to: 'held' },
      () => new Promise<void>((resolve) => (release = resolve)),
    );
    router.transitionService.onBefore({ to: 'abort' }, () => false);
    router.transitionService.onStart({ to: 'boom' }, () => {
      throw new TypeError('failed hook');
    });

    // Default options keep views: true; attaches cleanly without viewService or urlService.
    const recorder = record(core, { timeResolves: true });

    await router.stateService.go('home');
    await router.stateService.go('home');
    await router.stateService.go('item', { id: '7' });
    await router.stateService.go('abort').catch(() => {});

    const pending = router.stateService.go('held').catch(() => {});
    await flush();
    await router.stateService.go('home');
    release();
    await pending;

    await router.stateService.go('boom').catch(() => {});
    await router.stateService.go('nowhere').catch(() => {});
    await settled(recorder);

    const outcomes = recorder.events.flatMap((event) =>
      event.type === 'result' ? [event.outcome] : [],
    );

    expect(outcomes).toEqual([
      'success',
      'ignored',
      'success',
      'aborted',
      'success',
      'superseded',
      'error',
    ]);
    // Without onInvalidPlugin the runtime's state service has no onInvalid to observe.
    expect(recorder.events.some((event) => event.type === 'invalid')).toBe(
      false,
    );

    const session = recorder.session();
    const parsed = readSession(session);
    expect(parsed.ok).toBe(true);

    if (parsed.ok) {
      expect(parsed.skipped).toBe(0);
      expect(parsed.skippedSpans).toBe(0);
      expect(
        parsed.session.events.find((event) => event.type === 'config'),
      ).toMatchObject({
        location: {
          kind: 'other',
          plugin: null,
          baseHref: '',
          hashPrefix: '',
          html5Mode: false,
        },
        strictMode: true,
        caseInsensitive: false,
        plugins: [],
      });
    }

    recorder.stop();
  });

  it('records an invalid target when onInvalidPlugin is installed first', async () => {
    const { router, core } = headless();
    router.plugin(onInvalidPlugin);
    router.stateRegistry.register({ name: 'home' });

    const recorder = record(core);

    await router.stateService.go('home');
    await router.stateService.go('nowhere').catch(() => {});
    await settled(recorder);

    expect(recorder.events.filter((event) => event.type === 'invalid')).toEqual(
      [expect.objectContaining({ from: 'home', to: 'nowhere' })],
    );

    recorder.stop();
  });
});
