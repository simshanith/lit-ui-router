import { describe, expect, it } from 'vitest';
import {
  memoryLocationPlugin,
  Rejection,
  servicesPlugin,
  UIRouter,
} from '@uirouter/core';
import { Rejection as FloorRejection } from '@uirouter/core-floor';

import type { ResolveEvent, ResultEvent } from '../event-schema.ts';
import { observe } from '../router-events.ts';
import { errorNameOf, messageOf, rejectionOf } from '../thrown.ts';

// How each origin of a rejection is recognised without instanceof (#2667).

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

const observed = async (
  states: Parameters<UIRouter['stateRegistry']['register']>[0][],
  to: string,
  setup: (router: UIRouter) => void = () => {},
) => {
  const router = new UIRouter();
  router.plugin(servicesPlugin);
  router.plugin(memoryLocationPlugin);
  router.stateService.defaultErrorHandler(() => {});

  for (const state of states) router.stateRegistry.register(state);

  setup(router);

  const results: ResultEvent[] = [];
  const resolves: ResolveEvent[] = [];

  const stop = observe(
    router,
    (event) => {
      if (event.type === 'result') results.push(event);

      if (event.type === 'resolve') resolves.push(event);
    },
    { timeResolves: true },
  );

  await router.stateService.go(to).catch(() => {});
  await sleep(5);
  stop();
  router.dispose();

  return { results, resolves };
};

describe('a transition promise rejection', () => {
  it('reports a Rejection a hook threw as itself', async () => {
    const { results } = await observed(
      [
        {
          name: 'x',
          onEnter: () => {
            // oxlint-disable-next-line typescript/only-throw-error -- app code throwing core's Rejection is the case under test
            throw Rejection.errored(new TypeError('hook rejected'));
          },
        },
      ],
      'x',
    );

    expect(results).toMatchObject([
      { outcome: 'error', message: 'hook rejected', errorName: 'TypeError' },
    ]);
  });

  it('reports an aborted Rejection a hook threw as aborted', async () => {
    const { results } = await observed(
      [
        {
          name: 'x',
          onEnter: () => {
            // oxlint-disable-next-line typescript/only-throw-error -- app code throwing core's Rejection is the case under test
            throw Rejection.aborted('stopped');
          },
        },
      ],
      'x',
    );

    expect(results).toMatchObject([{ outcome: 'aborted', message: 'stopped' }]);
  });
});

describe('a transition promise rejection that is not a Rejection', () => {
  // Core normalises a hook's errors, not a match criterion's: these reach the promise as thrown.
  it.each([
    [
      'an Error',
      new TypeError('criterion'),
      { message: 'criterion', errorName: 'TypeError' },
    ],
    ['a string', 'criterion', { message: 'criterion', errorName: undefined }],
    ['undefined', undefined, { message: 'rejected', errorName: undefined }],
    ['null', null, { message: 'rejected', errorName: undefined }],
    [
      'an object with a type',
      { type: 3 },
      { message: '[object Object]', errorName: undefined },
    ],
  ])(
    'reports %s a criterion threw as an error',
    async (_, thrown, expected) => {
      const { results } = await observed([{ name: 'x' }], 'x', (router) => {
        router.transitionService.onStart(
          {
            to: () => {
              // oxlint-disable-next-line typescript/only-throw-error -- a criterion throwing any value is the case under test
              throw thrown;
            },
          },
          () => {},
        );
      });

      const [result] = results;

      expect(results).toHaveLength(1);
      expect(result?.outcome).toBe('error');
      expect(result?.message).toBe(expected.message);
      expect(result?.errorName).toBe(expected.errorName);
    },
  );
});

describe('a value a resolve threw', () => {
  it("unwraps a core Rejection's detail", async () => {
    const { resolves } = await observed(
      [
        {
          name: 'x',
          resolve: [
            {
              token: 'R',
              resolveFn: () =>
                // oxlint-disable-next-line typescript/prefer-promise-reject-errors -- a resolve rejecting with core's Rejection is the case under test
                Promise.reject(Rejection.errored(new RangeError('no data'))),
            },
          ],
        },
      ],
      'x',
    );

    expect(resolves).toMatchObject([
      { token: 'R', ok: false, message: 'no data', errorName: 'RangeError' },
    ]);
  });
});

describe('a thrown value', () => {
  it.each([
    ['6.1.x', Rejection],
    ['6.0.x', FloorRejection],
  ])("unwraps a @uirouter/core %s Rejection's detail", (_, Class) => {
    expect(messageOf(Class.errored(new TypeError('t')))).toBe('t');
    expect(errorNameOf(Class.errored(new TypeError('t')))).toBe('TypeError');
    expect(messageOf(Class.errored('s'))).toBe('s');
    expect(messageOf(Class.redirected({ to: 'x' }))).toBe(
      'The transition has been superseded by a different transition',
    );
    expect(errorNameOf(Class.aborted())).toBeUndefined();
  });

  it('unwraps a branded Rejection', () => {
    const branded = Object.assign(
      // SAFETY: Object.create returns an object; it types the result any.
      Object.create({ [Symbol.for('@uirouter/rejection')]: true }) as object,
      { detail: new SyntaxError('branded'), message: 'm', extra: true },
    );

    expect(messageOf(branded)).toBe('branded');
    expect(errorNameOf(branded)).toBe('SyntaxError');
  });

  // Mirrors ui-router-effect's CancellationRejection shape without adding a workspace dependency.
  it('recognises a CancellationRejection-shaped rejection with brand and toString on the prototype', () => {
    const brand = Symbol.for('@uirouter/rejection');

    class CancellationRejectionFixture {
      static {
        Reflect.set(CancellationRejectionFixture.prototype, brand, true);
      }

      readonly $id = 0;
      readonly type = 3;
      readonly message = 'The transition has been aborted';
      readonly detail = "State 'a' exited";
      readonly redirected: boolean | undefined = undefined;

      toString(): string {
        return `Transition Rejection($id: ${this.$id} type: ${this.type}, message: ${this.message}, detail: ${this.detail})`;
      }
    }

    const fixture = new CancellationRejectionFixture();

    expect(Object.hasOwn(fixture, brand)).toBe(false);
    expect(Object.hasOwn(fixture, 'toString')).toBe(false);
    expect(brand in fixture).toBe(true);
    expect(rejectionOf(fixture)).toBe(fixture);
    expect(messageOf(fixture)).toBe("State 'a' exited");
    expect(errorNameOf(fixture)).toBeUndefined();
  });

  it("leaves an object without exactly a core Rejection's fields alone", () => {
    const detail = new Error('inner');

    expect(
      messageOf({ $id: 1, type: 6, message: 'm', detail, extra: true }),
    ).toBe('[object Object]');
    expect(messageOf({ $id: '1', type: 6, message: 'm', detail })).toBe(
      '[object Object]',
    );
    expect(messageOf({ $id: 1, type: 7, message: 'm', detail })).toBe(
      '[object Object]',
    );
    expect(errorNameOf({ $id: 1, type: 6, detail })).toBeUndefined();
  });
});

// The fallback matches exactly core's own Rejection fields, so these report as their toString(), as instanceof did not.
describe('a core Rejection outside the narrow match', () => {
  class Coded extends Rejection {
    code = 'E_CODED';
  }

  const RANGE = new Rejection(7, 'out of range', new TypeError('t'));

  it.each([
    ['a subclass with its own field', new Coded(6, 'm', new TypeError('t'))],
    [
      'an app-added key',
      Object.assign(Rejection.errored(new TypeError('t')), { code: 1 }),
    ],
    ['a type outside 2..6', RANGE],
  ])('reports %s as its toString()', (_, rejection) => {
    expect(messageOf(rejection)).toBe(rejection.toString());
    expect(errorNameOf(rejection)).toBeUndefined();
  });

  it('reports a hook-thrown one as its toString()', async () => {
    const rejection = Object.assign(Rejection.errored(new TypeError('t')), {
      code: 1,
    });

    const { results } = await observed(
      [
        {
          name: 'x',
          onEnter: () => {
            // oxlint-disable-next-line typescript/only-throw-error -- app code throwing core's Rejection is the case under test
            throw rejection;
          },
        },
      ],
      'x',
    );

    expect(results).toEqual([
      expect.objectContaining({
        outcome: 'error',
        message: rejection.toString(),
      }),
    ]);
  });
});
