import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  memoryLocationPlugin,
  servicesPlugin,
  UIRouter as CoreRouter,
} from '@uirouter/core';
import {
  memoryLocationPlugin as floorMemoryLocation,
  servicesPlugin as floorServices,
  UIRouter as FloorRouter,
} from '@uirouter/core-floor';
import { UIRouter as RuntimeRouter } from 'ui-router-runtime';
import { memoryLocationPlugin as runtimeMemoryLocation } from 'ui-router-runtime/location/memory';
import { urlRulesPlugin } from 'ui-router-runtime/url-rules';

import type { RouterEvent } from '../event-schema.ts';
import { observe } from '../router-events.ts';

const DAY = new Date(2026, 11, 12);

const cores = [
  {
    name: '@uirouter/core',
    create: () => {
      const router = new CoreRouter();
      router.plugin(servicesPlugin);
      router.plugin(memoryLocationPlugin);

      return router;
    },
  },
  {
    name: 'the core peer floor',
    create: () => {
      const router = new FloorRouter();
      router.plugin(floorServices);
      router.plugin(floorMemoryLocation);

      // SAFETY: the specs use only members the floor shares with the current core.
      // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- the UIRouter classes are nominally distinct
      return router as unknown as CoreRouter;
    },
  },
  {
    name: 'ui-router-runtime',
    create: () => {
      const router = new RuntimeRouter();
      router.plugin(runtimeMemoryLocation);
      router.plugin(urlRulesPlugin);

      // SAFETY: the specs use only members the runtime shares with core.
      // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- the UIRouter classes are nominally distinct
      return router as unknown as CoreRouter;
    },
  },
];

const routers: CoreRouter[] = [];

afterEach(() => routers.splice(0).forEach((router) => router.dispose()));

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

const throwingType = {
  pattern: /.*/,
  is: () => true,
  encode: String,
  decode: String,
  equals: () => {
    throw new TypeError('not comparable');
  },
};

type Guard = 'redirect' | 'abort' | 'none';

const params = {
  'a null date': {
    day: { type: 'date', value: null, dynamic: true },
  },
  "a value its custom type's equals throws on": {
    day: { type: 'strict', value: 'none', dynamic: true },
  },
};

describe.each(cores)('observe on $name', ({ create }) => {
  /** At `p` with its default param, then to `p` with another value, past a guard. */
  const navigate = async (
    declared: (typeof params)[keyof typeof params],
    guard: Guard,
    observed: boolean,
  ) => {
    const router = create();
    routers.push(router);
    const errorHandler = vi.fn();
    router.stateService.defaultErrorHandler(errorHandler);
    router.urlService.config.type('strict', throwingType);
    router.stateRegistry.register({ name: 'login' });
    router.stateRegistry.register({ name: 'p', params: declared });
    await router.stateService.go('p');

    const hook = vi.fn(() => {
      if (guard === 'redirect') return router.stateService.target('login');

      return guard === 'abort' ? false : undefined;
    });

    router.transitionService.onBefore({ to: 'p' }, hook);

    const events: RouterEvent[] = [];

    if (observed) observe(router, (event) => events.push(event));

    const outcome = await router.stateService.go('p', { day: DAY }).then(
      () => 'resolves',
      // oxlint-disable-next-line anti-slop/no-unknown-parameters -- a transition's rejection reason, which core types any
      (error: unknown) => String(error).replace(/\$id: \d+/, '$id'),
    );

    await flush();

    return {
      seen: {
        outcome,
        at: router.globals.current.name,
        guardCalls: hook.mock.calls.length,
        errors: errorHandler.mock.calls.length,
      },
      events,
    };
  };

  const summary = (events: readonly RouterEvent[]) =>
    events.flatMap((event) => {
      if (event.type === 'transition') return [`to ${event.to}`];

      return event.type === 'result' ? [event.outcome] : [];
    });

  describe.each(Object.entries(params))('leaving %s', (_, declared) => {
    it('does not stop a guard from redirecting', async () => {
      const alone = await navigate(declared, 'redirect', false);
      const { seen, events } = await navigate(declared, 'redirect', true);

      expect(alone.seen).toMatchObject({ outcome: 'resolves', at: 'login' });
      expect(seen).toEqual(alone.seen);
      expect(summary(events)).toEqual([
        'to p',
        'redirected',
        'to login',
        'success',
      ]);
    });

    it('does not turn an abort into an error', async () => {
      const alone = await navigate(declared, 'abort', false);
      const { seen, events } = await navigate(declared, 'abort', true);

      expect(alone.seen.outcome).toMatch(/abort/i);
      expect(seen).toEqual(alone.seen);
      expect(summary(events)).toEqual(['to p', 'aborted']);
    });

    it('reports the navigation the router itself rejects', async () => {
      const alone = await navigate(declared, 'none', false);
      const { seen, events } = await navigate(declared, 'none', true);

      expect(alone.seen).toMatchObject({ at: 'p', guardCalls: 1, errors: 1 });
      expect(seen).toEqual(alone.seen);
      expect(summary(events)).toEqual(['to p', 'error']);
    });
  });

  it('calls a null date dynamic only when it changes', async () => {
    const dynamic = async (day: Date | null) => {
      const router = create();
      routers.push(router);
      router.stateService.defaultErrorHandler(() => {});
      router.stateRegistry.register({
        name: 'p',
        params: params['a null date'],
      });
      await router.stateService.go('p');

      const events: RouterEvent[] = [];
      observe(router, (event) => events.push(event));
      await router.stateService.go('p', { day }).catch(() => {});

      return events.flatMap((event) =>
        event.type === 'transition' ? [event.dynamic] : [],
      );
    };

    expect(await dynamic(DAY)).toEqual([true]);
    expect(await dynamic(null)).toEqual([false]);
  });
});
