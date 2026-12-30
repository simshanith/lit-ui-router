import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  memoryLocationPlugin,
  servicesPlugin,
  UIRouter as CoreRouter,
  type ParamTypeDefinition,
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
  encode: () => 'value',
  decode: String,
  equals: () => {
    throw new TypeError('not comparable');
  },
};

const { equals: _equals, ...rest } = throwingType;

const typeWithoutEquals: Partial<ParamTypeDefinition> = rest;

type Guard = 'redirect' | 'abort' | 'none';

const nullDate = { type: 'date', value: null, dynamic: true };

const strict = { type: 'strict', value: 'none', dynamic: true };

/** A param with its default, and the value a navigation gives it; the router can't compare the two. */
const cases = {
  'a null date to a date': { day: nullDate, to: DAY },
  "a value its type's equals throws on": { day: strict, to: 'some' },
  'a value whose valueOf throws': {
    day: strict,
    to: {
      valueOf: () => {
        throw new TypeError('no valueOf');
      },
    },
  },
  'an object without a prototype': { day: strict, to: Object.create(null) },
  'an object without a prototype, by a type without equals': {
    day: { type: 'loose', value: 'none', dynamic: true },
    to: Object.create(null),
  },
};

describe.each(cores)('observe on $name', ({ create }) => {
  /** At `p` with its default param, then to `p` with another value, past a guard. */
  const navigate = async (
    { day, to }: (typeof cases)[keyof typeof cases],
    guard: Guard,
    observed: boolean,
  ) => {
    const router = create();
    routers.push(router);
    const errorHandler = vi.fn();
    router.stateService.defaultErrorHandler(errorHandler);
    router.urlService.config.type('strict', throwingType);
    router.urlService.config.type(
      'loose',
      // SAFETY: core's types require `equals`, but its default stands in for a missing one.
      typeWithoutEquals as ParamTypeDefinition,
    );
    router.stateRegistry.register({ name: 'login' });
    router.stateRegistry.register({ name: 'p', params: { day } });
    await router.stateService.go('p');

    const hook = vi.fn(() => {
      if (guard === 'redirect') return router.stateService.target('login');

      return guard === 'abort' ? false : undefined;
    });

    router.transitionService.onBefore({ to: 'p' }, hook);

    const events: RouterEvent[] = [];

    if (observed) observe(router, (event) => events.push(event));

    const outcome = await router.stateService.go('p', { day: to }).then(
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

  describe.each(Object.entries(cases))('changing %s', (_, change) => {
    it('does not stop a guard from redirecting', async () => {
      const alone = await navigate(change, 'redirect', false);
      const { seen, events } = await navigate(change, 'redirect', true);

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
      const alone = await navigate(change, 'abort', false);
      const { seen, events } = await navigate(change, 'abort', true);

      expect(alone.seen.outcome).toMatch(/abort/i);
      expect(seen).toEqual(alone.seen);
      expect(summary(events)).toEqual(['to p', 'aborted']);
    });

    it('reports the navigation the router itself rejects', async () => {
      const alone = await navigate(change, 'none', false);
      const { seen, events } = await navigate(change, 'none', true);

      expect(alone.seen).toMatchObject({ at: 'p', guardCalls: 1, errors: 1 });
      expect(seen).toEqual(alone.seen);
      expect(summary(events)).toEqual(['to p', 'error']);
    });
  });

  it('does not reject a swap of kept states where only one has a date param', async () => {
    const swap = async (observed: boolean) => {
      const router = create();
      routers.push(router);
      router.stateService.defaultErrorHandler(() => {});
      router.stateRegistry.register({ name: 'list' });
      router.stateRegistry.register({
        name: 'report',
        params: { day: nullDate },
      });
      await router.stateService.go('list');

      // As @uirouter/sticky-states leaves the paths when both states are kept.
      router.transitionService.onCreate({}, (trans) => {
        Object.assign(trans.treeChanges(), { entering: [], exiting: [] });
      });

      const events: RouterEvent[] = [];

      if (observed) observe(router, (event) => events.push(event));

      await router.stateService.go('report', { day: DAY });
      await flush();

      return { at: router.globals.current.name, events };
    };

    expect((await swap(false)).at).toBe('report');

    const { at, events } = await swap(true);
    expect(at).toBe('report');
    expect(events.filter((event) => event.type === 'transition')).toMatchObject(
      [{ to: 'report', entering: [], exiting: [] }],
    );
    expect(summary(events)).toEqual(['to report', 'success']);
  });

  it('calls a null date dynamic only when it changes', async () => {
    const dynamic = async (day: Date | null) => {
      const router = create();
      routers.push(router);
      router.stateService.defaultErrorHandler(() => {});
      router.stateRegistry.register({
        name: 'p',
        params: { day: nullDate },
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
