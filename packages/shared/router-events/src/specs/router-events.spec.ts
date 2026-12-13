import { describe, expect, it } from 'vitest';
import {
  memoryLocationPlugin,
  Rejection,
  servicesPlugin,
  UIRouter,
  type RawParams,
  type StateDeclaration,
} from '@uirouter/core';

import type { RouterEvent } from '../event-schema.ts';
import { observe } from '../router-events.ts';

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

const makeRouter = (states: StateDeclaration[]): UIRouter => {
  const router = new UIRouter();
  router.plugin(servicesPlugin);
  router.plugin(memoryLocationPlugin);
  router.stateService.defaultErrorHandler(() => {});

  for (const state of states) router.stateRegistry.register(state);

  return router;
};

describe('onInvalid', () => {
  type Placement = 'none' | 'first' | 'last';

  const run = async (placement: Placement) => {
    const router = makeRouter([{ name: 'a', url: '/a' }]);
    const seen: string[] = [];
    const events: RouterEvent[] = [];
    const install = () => observe(router, (event) => events.push(event));

    if (placement === 'first') install();
    router.stateService.onInvalid((to) => {
      seen.push(`app1 ${to?.name()}`);

      return to?.name() === 'old' ? router.stateService.target('a') : undefined;
    });
    router.stateService.onInvalid((to) => {
      seen.push(`app2 ${to?.name()}`);
    });

    if (placement === 'last') install();

    const outcome = async (name: string) => {
      try {
        await router.stateService.go(name);

        return `ok ${router.globals.current.name}`;
      } catch (error) {
        return error instanceof Rejection
          ? `rejected ${error.type}`
          : 'rejected';
      }
    };

    const results = [await outcome('old'), await outcome('typo')];
    router.dispose();

    return {
      results,
      seen,
      invalid: events.flatMap((event) =>
        event.type === 'invalid' ? [event.to] : [],
      ),
    };
  };

  it('leaves the app handlers and the outcomes unchanged', async () => {
    const without = await run('none');
    const first = await run('first');
    const last = await run('last');
    expect(without.results).toEqual(['ok a', 'rejected 4']);
    expect(first.results).toEqual(without.results);
    expect(last.results).toEqual(without.results);
    expect(first.seen).toEqual(without.seen);
    expect(last.seen).toEqual(without.seen);
  });

  it('records a row for each invalid target it sees', async () => {
    // Callbacks run in registration order, so a later rescue still leaves a row.
    expect((await run('first')).invalid).toEqual(['old', 'typo']);
    expect((await run('last')).invalid).toEqual(['typo']);
  });
});

describe('an invalid target from the root state', () => {
  it('emits a JSON-safe event with an empty from', async () => {
    const router = makeRouter([{ name: 'a', url: '/a' }]);
    const events: RouterEvent[] = [];
    observe(router, (event) => events.push(event));
    await router.stateService.go('typo').catch(() => {});
    router.dispose();

    const invalid = events.find((event) => event.type === 'invalid');
    expect(invalid).toMatchObject({ from: '', to: 'typo' });
    expect(() => JSON.stringify(invalid)).not.toThrow();
  });
});

describe('state declarations', () => {
  const describeStates = (states: PluginState[]) => {
    const router = makeRouter(states);
    const events: RouterEvent[] = [];
    observe(router, (event) => events.push(event))();
    router.dispose();

    return events
      .flatMap((event) => (event.type === 'states' ? event.states : []))
      .map(({ name, abstract, redirects, redirectTo, dsr, sticky }) => ({
        name,
        abstract,
        redirects,
        redirectTo,
        dsr,
        sticky,
      }));
  };

  type Dsr =
    | boolean
    | string
    | (() => boolean)
    | {
        default?: string | { state: string | StateDeclaration };
        fn?: () => boolean;
      };

  // The @uirouter/dsr and @uirouter/sticky-states properties, which core's StateDeclaration does not declare.
  interface PluginState extends StateDeclaration {
    dsr?: Dsr;
    deepStateRedirect?: Dsr;
    sticky?: boolean;
  }

  it('leaves a plain state without the optional fields', () => {
    expect(describeStates([{ name: 'a' }])).toEqual([
      { name: 'a', abstract: false, redirects: false },
    ]);
  });

  it('names a redirectTo target only when it is declared as data', () => {
    const router = new UIRouter();

    expect(
      describeStates([
        { name: 'a', abstract: true, redirectTo: 'a.b' },
        { name: 'a.b', redirectTo: { state: 'a.c', params: {} } },
        { name: 'a.c', redirectTo: router.stateService.target('a') },
        { name: 'a.d', redirectTo: () => 'a.b' },
      ]),
    ).toEqual([
      { name: 'a', abstract: true, redirects: true, redirectTo: 'a.b' },
      { name: 'a.b', abstract: false, redirects: true, redirectTo: 'a.c' },
      { name: 'a.c', abstract: false, redirects: true, redirectTo: 'a' },
      { name: 'a.d', abstract: false, redirects: true },
    ]);
    router.dispose();
  });

  it('names no target for a redirectTo literal with a name in place of a state', () => {
    expect(
      describeStates([
        // @ts-expect-error -- an untyped app may write `name` for `state`, which core ignores
        { name: 'b', redirectTo: { name: 'a' } },
      ]),
    ).toEqual([{ name: 'b', abstract: false, redirects: true }]);
  });

  it('names no target for a target literal without a state name', () => {
    expect(
      describeStates([
        { name: 'a', redirectTo: { params: {} } },
        { name: 'b', dsr: { default: { state: {} } } },
      ]),
    ).toEqual([
      { name: 'a', abstract: false, redirects: true },
      { name: 'b', abstract: false, redirects: false, dsr: { default: null } },
    ]);
  });

  it('names the state of a target literal that also carries a name', () => {
    expect(
      describeStates([
        // @ts-expect-error -- an untyped app may add a label to a target literal
        { name: 'a', redirectTo: { state: 'b', name: 'label' } },
        // @ts-expect-error -- as above, on the dsr default
        { name: 'b', dsr: { default: { state: 'a', name: 'label' } } },
      ]),
    ).toEqual([
      { name: 'a', abstract: false, redirects: true, redirectTo: 'b' },
      { name: 'b', abstract: false, redirects: false, dsr: { default: 'a' } },
    ]);
  });

  it('reads the dsr and sticky declaration properties', () => {
    const plain = { abstract: false, redirects: false };

    expect(
      describeStates([
        { name: 'a', dsr: true, sticky: true },
        { name: 'b', dsr: 'b.c' },
        { name: 'b.c', deepStateRedirect: { default: 'b' } },
        { name: 'd', dsr: { default: { state: 'b' }, fn: () => true } },
        { name: 'e', dsr: () => true },
        { name: 'f', dsr: false, sticky: false },
      ]),
    ).toEqual([
      { name: 'a', ...plain, dsr: { default: null }, sticky: true },
      { name: 'b', ...plain, dsr: { default: 'b.c' } },
      { name: 'b.c', ...plain, dsr: { default: 'b' } },
      { name: 'd', ...plain, dsr: { default: 'b' } },
      { name: 'e', ...plain, dsr: { default: null } },
      { name: 'f', ...plain },
    ]);
  });

  it('keeps every state JSON-safe', () => {
    const states = describeStates([
      { name: 'a', redirectTo: () => 'a', dsr: () => true },
    ]);

    expect(JSON.parse(JSON.stringify(states))).toEqual(states);
  });
});

describe('phase brackets', () => {
  it('open before and close after the hooks core runs at the default priority', async () => {
    const log: string[] = [];

    const router = makeRouter([
      {
        name: 'a',
        url: '/a',
        onEnter: () => {
          log.push('core enter a');
        },
      },
    ]);

    router.transitionService.onStart({}, () => {
      log.push('core start');
    });
    router.transitionService.onSuccess({}, () => {
      log.push('core success');
    });

    const stop = observe(router, (event) => {
      if (event.type === 'phase' && event.phase !== 'finish')
        log.push(
          `${event.phase}:${event.edge}${event.state ? ` ${event.state}` : ''}`,
        );
    });

    await router.stateService.go('a');
    stop();
    router.dispose();
    expect(log).toEqual([
      'before:start',
      'before:end',
      'start:start',
      'core start',
      'start:end',
      'enter:start a',
      'core enter a',
      'enter:end a',
      'success:start',
      'core success',
      'success:end',
    ]);
  });
});

describe('resolve timing', () => {
  const states = (calls: string[]): StateDeclaration[] => [
    {
      name: 'a',
      url: '/a',
      resolve: [
        {
          token: 'A',
          resolveFn: async () => {
            calls.push('A');
            await sleep(5);

            return 'A';
          },
        },
      ],
    },
    {
      name: 'a.b',
      url: '/b',
      resolve: [
        {
          token: 'B',
          deps: ['A'],
          resolveFn: (a: string) => {
            calls.push(`B after ${a}`);

            return Promise.resolve('B');
          },
        },
      ],
    },
  ];

  const run = async (timeResolves: boolean | undefined) => {
    const calls: string[] = [];
    const router = makeRouter(states(calls));
    const events: RouterEvent[] = [];

    const stop = observe(router, (event) => events.push(event), {
      timeResolves,
    });

    await router.stateService.go('a.b');
    stop();
    router.dispose();

    return {
      calls,
      resolves: events.flatMap((event) =>
        event.type === 'resolve' ? [event] : [],
      ),
    };
  };

  it('is off by default', async () => {
    const { calls, resolves } = await run(undefined);
    expect(calls).toEqual(['A', 'B after A']);
    expect(resolves).toEqual([]);
  });

  it('times each resolve without changing when it runs', async () => {
    const { calls, resolves } = await run(true);
    expect(calls).toEqual(['A', 'B after A']);
    expect(
      resolves.map(({ token, state, ok, cached }) => ({
        token,
        state,
        ok,
        cached,
      })),
    ).toEqual([
      { token: 'A', state: 'a', ok: true, cached: false },
      { token: 'B', state: 'a.b', ok: true, cached: false },
    ]);

    for (const resolve of resolves)
      expect(resolve.end).toBeGreaterThanOrEqual(resolve.start);
  });
});

describe('param values', () => {
  const recorded = async (params: RawParams) => {
    const router = makeRouter([
      {
        name: 'a',
        url: '/a',
        params: Object.fromEntries(
          Object.keys(params).map((key) => [key, { value: null }]),
        ),
      },
    ]);

    const events: RouterEvent[] = [];
    observe(router, (event) => events.push(event));
    await router.stateService.go('a', params);
    router.dispose();

    const transition = events.find((event) => event.type === 'transition');

    return transition?.type === 'transition' ? transition.toParams : {};
  };

  it('keep scalars and arrays, and tag what JSON cannot hold', async () => {
    interface Cycle {
      self?: Cycle;
    }

    const cycle: Cycle = {};
    cycle.self = cycle;

    const params = await recorded({
      text: 'x',
      count: 2,
      flag: false,
      none: null,
      list: ['a', 1, Number.NaN],
      when: new Date(Date.UTC(2026, 10, 12)),
      bad: Number.POSITIVE_INFINITY,
      fn: () => {},
      big: 1n,
      sym: Symbol('s'),
      cycle,
      object: { id: 1 },
    });

    expect(params).toEqual({
      text: 'x',
      count: 2,
      flag: false,
      none: null,
      list: ['a', 1, 'NaN'],
      when: '2026-11-12T00:00:00.000Z',
      bad: 'Infinity',
      fn: '[function]',
      big: '[bigint 1n]',
      sym: '[symbol]',
      cycle: '[unserializable]',
      object: '{"id":1}',
    });
    expect(JSON.parse(JSON.stringify(params))).toEqual(params);
  });
});

describe('resolve tokens', () => {
  it('name a class or function token by its name, not its source', () => {
    class Session {}

    function loadUser() {}

    const router = makeRouter([
      {
        name: 'a',
        resolve: [
          { token: Session, resolveFn: () => new Session() },
          { token: loadUser, resolveFn: () => 1 },
          { token: 'plain', resolveFn: () => 2 },
        ],
      },
    ]);

    const events: RouterEvent[] = [];
    observe(router, (event) => events.push(event))();
    router.dispose();

    const states = events.flatMap((event) =>
      event.type === 'states' ? event.states : [],
    );

    expect(states[0]?.resolves).toEqual(['Session', 'loadUser', 'plain']);
  });
});
