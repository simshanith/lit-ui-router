import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { createCoreRouter } from '../src/core-router.ts';
import { createServerRouter } from '../src/index.ts';
import type {
  SimulateLoader,
  SimulateRouter,
  SimulateTargetState,
  SimulateTransition,
  SimulateTransitionService,
} from '../src/index.ts';
import { createSimulateStrategy } from '../src/strategies-simulate-router.ts';
import { createRuntimeServerRouter } from './router-kind.ts';

// A hook criterion that is no string, function or boolean: core reads it as a list of globs by its `length`, so one without a length matches nothing.

const core: SimulateLoader = () => import('../src/strategies-simulate.ts');

const on =
  (createRouter: () => SimulateRouter): SimulateLoader =>
  () =>
    Promise.resolve({ simulateStrategy: createSimulateStrategy(createRouter) });

const RUNTIMES = {
  'simulate-router': on(createRuntimeServerRouter),
  'simulate-runtime': () => import('../src/strategies-simulate-runtime.ts'),
} satisfies Record<string, SimulateLoader>;

/** What core makes of a criterion on a request for `x`, its redirect to `login` included. */
type Reading = 'nothing' | 'matches' | 'throws';

const EVERY_STATE = { length: 1, 0: '**' };

// SAFETY: it is an object, which Object.create types as any.
const NO_PROTOTYPE = Object.create(null) as object;

// oxlint-disable no-sparse-arrays, no-new-wrappers -- the values under test
const VALUES = {
  'the number 0': [0, 'nothing'],
  'the number 1': [1, 'nothing'],
  'a symbol': [Symbol('x'), 'nothing'],
  'a bigint': [1n, 'nothing'],
  false: [false, 'nothing'],
  true: [true, 'matches'],
  'a boxed true': [new Boolean(true), 'nothing'],
  'a boxed number': [new Number(1), 'nothing'],
  '{}': [{}, 'nothing'],
  'an object with its own some': [{ some: () => true }, 'nothing'],
  'an object without a prototype': [NO_PROTOTYPE, 'nothing'],
  'a Set': [new Set(['x']), 'nothing'],
  'a Map': [new Map([['x', 'x']]), 'nothing'],
  'a RegExp': [/x/, 'nothing'],
  'a Date': [new Date(0), 'nothing'],
  'a boxed string': [new String('x'), 'matches'],
  'a boxed glob': [new String('*'), 'matches'],
  'a boxed string of other characters': [new String('home'), 'nothing'],
  'an array-like': [{ length: 2, 0: 'login', 1: 'x' }, 'matches'],
  'an array-like of every state': [EVERY_STATE, 'matches'],
  'an array-like with its own some': [
    { length: 1, 0: 'x', some: () => false },
    'matches',
  ],
  'an array-like of a fractional length': [
    { length: 1.5, 0: 'none', 1: 'x' },
    'matches',
  ],
  'an array-like with no length': [{ 0: 'x' }, 'nothing'],
  'an array-like with an entry missing': [{ length: 2, 1: 'x' }, 'throws'],
  'an empty typed array': [new Uint8Array(0), 'nothing'],
  'a typed array': [new Uint8Array(1), 'throws'],
  'an empty array': [[], 'nothing'],
  'an array of names': [['login', 'x'], 'matches'],
  'an array of a boxed name': [[new String('x')], 'matches'],
  'an array with a hole first': [[, 'x'], 'throws'],
  'an array with a hole last': [['x', ,], 'throws'],
  'an array in an array': [[['x']], 'throws'],
  'an array of a number': [[0], 'throws'],
  null: [null, 'throws'],
} satisfies Record<string, readonly [unknown, Reading]>;
// oxlint-enable no-sparse-arrays, no-new-wrappers

const KEYS = ['to', 'from', 'entering', 'exiting', 'retained'] as const;

const HOOKS = [
  'onCreate',
  'onBefore',
  'onStart',
  'onExit',
  'onRetain',
  'onEnter',
  'onFinish',
  'onSuccess',
  'onError',
] as const;

// In setup; on the service from inside a hook; on each transition.
const WHEN = ['in setup', 'inside a hook', 'on a transition'] as const;

/** Criteria past the types, as a JS caller can write them. */
interface AnyCriteria {
  readonly [key: string]:
    | (typeof VALUES)[keyof typeof VALUES][0]
    | ArrayLike<string>
    | undefined;
}

type AnyHook = (typeof HOOKS)[number];

// What an untyped setup can register.
type Register = Record<
  AnyHook,
  (
    criteria: AnyCriteria,
    callback: (transition: SimulateTransition) => SimulateTargetState | void,
  ) => void
>;

const registerOf = (
  registry: SimulateTransition | SimulateTransitionService,
): Register =>
  // SAFETY: a transition service and a transition both register these.
  // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- the public surface leaves a transition's own hooks out
  registry as unknown as Register;

const turn = () =>
  new Promise((resolve) => {
    setImmediate(resolve);
  });

// What goes unhandled while it runs, which node:test would fail the test for.
const unhandledDuring = async (run: () => Promise<void>): Promise<string[]> => {
  const listeners = process.listeners('unhandledRejection');
  process.removeAllListeners('unhandledRejection');
  const unhandled: string[] = [];
  process.on('unhandledRejection', (reason) => unhandled.push(String(reason)));

  try {
    await run();
    await turn();
  } finally {
    process.removeAllListeners('unhandledRejection');

    for (const listener of listeners)
      process.on('unhandledRejection', listener);
  }

  return unhandled.sort();
};

const routes = [
  { name: 'home', url: '' },
  { name: 'x', url: '/x' },
  { name: 'login', url: '/login' },
  { name: 'q', url: '/q' },
  { name: 'q.a', url: '/a' },
  { name: 'q.x', url: '/b' },
];

interface Ran {
  answer: string;
  /** Each transition the hook itself ran for. */
  ran: string[];
}

// /x has a guard of its own, or the hook is its guard. /q/a goes on to /q/b and to x once it is entered, which exits and retains.
const request = async (
  simulate: SimulateLoader,
  url: string,
  hook: AnyHook,
  criteria: AnyCriteria,
  when: (typeof WHEN)[number],
  guarded: boolean,
): Promise<Ran> => {
  const ran: string[] = [];

  const { resolve } = createServerRouter({
    mounts: {
      '/app': {
        routes,
        strategy: 'simulate',
        setup({ transitionService, stateService }) {
          const register = (
            registry: SimulateTransition | SimulateTransitionService,
          ) =>
            registerOf(registry)[hook](criteria, (transition) => {
              const to = transition.to().name;
              ran.push(`${transition.from().name}>${to}`);

              return to === 'x' ? stateService.target('login') : undefined;
            });

          if (when === 'in setup') register(transitionService);
          else if (when === 'on a transition')
            transitionService.onCreate({}, register);
          else {
            let registered = false;

            transitionService.onCreate({}, () => {
              if (registered) return;
              registered = true;
              register(transitionService);
            });
          }

          if (guarded)
            transitionService.onBefore({ to: 'x' }, () =>
              stateService.target('login'),
            );

          for (const [from, to] of [
            ['q.a', 'q.x'],
            ['q.x', 'x'],
          ])
            transitionService.onSuccess({ to: from }, () => {
              // SAFETY: both routers' state service has go().
              const { go } = stateService as SimulateRouter['stateService'] & {
                go(name: string): Promise<object>;
              };

              go.call(stateService, to).catch(() => undefined);
            });
        },
      },
    },
    simulate,
  });

  const answer = await resolve(`/app${url}`).then(
    (verdict) => JSON.stringify(verdict),
    // oxlint-disable-next-line anti-slop/no-unknown-parameters -- a rejection's reason is untyped
    (error: unknown) => `rejects: ${String(error)}`,
  );

  return { answer, ran };
};

const STRATEGIES = [['core', core] as const, ...Object.entries(RUNTIMES)];

// Each strategy with the answer that core's gets, or the runtime's.
const withAnswers = (onCore: string, onRuntime: string) =>
  STRATEGIES.map(
    ([name, simulate]) =>
      [name, simulate, simulate === core ? onCore : onRuntime] as const,
  );

const SHELL = '{"kind":"shell","mount":"/app"}';

const LOGIN =
  '{"kind":"redirect","mount":"/app","location":"/app/login","status":302}';

// The core side is strategies/simulate, which registers each criterion as written: no view is between it and core.
describe('a hook criterion of another type', () => {
  for (const [name, [value, reading]] of Object.entries(VALUES)) {
    for (const hook of HOOKS)
      it(`answers as on core: ${name}, on ${hook}`, async () => {
        const all = async (simulate: SimulateLoader) => {
          const cases = new Map<string, Ran>();

          const unhandled = await unhandledDuring(async () => {
            await Promise.all(
              KEYS.flatMap((key) =>
                WHEN.flatMap((when) =>
                  // A transition has no onCreate: it exists by then.
                  hook === 'onCreate' && when === 'on a transition'
                    ? []
                    : ['/x', '/q/a'].flatMap((url) =>
                        [true, false].map(async (guarded) => {
                          const ran = await request(
                            simulate,
                            url,
                            hook,
                            { [key]: value },
                            when,
                            guarded,
                          );

                          cases.set(
                            `${key}, ${when}, ${url}${guarded ? ', guarded' : ''}`,
                            ran,
                          );
                        }),
                      ),
                ),
              ),
            );
          });

          return { cases, unhandled };
        };

        const expected = await all(core);

        for (const [name, simulate] of Object.entries(RUNTIMES))
          assert.deepEqual(await all(simulate), expected, name);

        // Every key and hook is reached, so none of the above agrees by never being read.
        if (value === EVERY_STATE)
          for (const [name, { ran }] of expected.cases)
            if (name.endsWith('/q/a, guarded')) assert.ok(ran.length > 0, name);

        if (hook !== 'onBefore') return;

        assert.equal(
          expected.cases.get('to, in setup, /x')?.answer,
          reading === 'matches' ? LOGIN : SHELL,
        );
        assert.equal(
          expected.cases.get('to, in setup, /x, guarded')?.answer,
          reading === 'throws' ? SHELL : LOGIN,
        );
      });
  }
});

describe('a list a hook was registered with', () => {
  const lists = {
    'an array': (): string[] => [],
    'an array-like': (): ArrayLike<string> => ({ length: 0 }),
  };

  for (const [name, create] of Object.entries(lists))
    for (const [router, simulate] of STRATEGIES)
      it(`is read live: ${name} filled after the hook registered (${router})`, async () => {
        const { resolve } = createServerRouter({
          mounts: {
            '/app': {
              routes,
              strategy: 'simulate',
              setup({ transitionService, stateService }) {
                const names = create();

                registerOf(transitionService).onBefore({ to: names }, () =>
                  stateService.target('login'),
                );
                Array.prototype.push.call(names, 'x');
              },
            },
          },
          simulate,
        });

        assert.equal(JSON.stringify(await resolve('/app/x')), LOGIN);
      });
});

/** A mount's router, as both strategies hand it to setup, with the registered hooks a plugin can read. */
type WithHooks = SimulateRouter & {
  readonly transitionService: {
    getHooks(name: AnyHook): readonly { matchCriteria: AnyCriteria }[];
  };
};

// What GET /app/x answers beside a guard of this criterion, once setup has done something with the one its hook holds.
const answerAfter = async (
  simulate: SimulateLoader,
  criterion: AnyCriteria[string],
  use: (held: AnyCriteria[string]) => void,
): Promise<string> => {
  const { resolve } = createServerRouter({
    mounts: {
      '/app': {
        routes,
        strategy: 'simulate',
        setup(router) {
          registerOf(router.transitionService).onBefore({ to: criterion }, () =>
            router.stateService.target('login'),
          );

          // SAFETY: both routers' transition service has getHooks().
          const { transitionService } = router as WithHooks;
          use(transitionService.getHooks('onBefore').at(-1)?.matchCriteria.to);
        },
      },
    },
    simulate,
  });

  return JSON.stringify(await resolve('/app/x'));
};

describe('the criterion getHooks() gives for a hook of setup', () => {
  // SAFETY: each case below registers an array of names.
  const names = (held: AnyCriteria[string]) => held as string[];

  const writes = {
    push: (held) => held.push('x'),
    'an index write': (held) => {
      held[0] = 'x';
    },
    unshift: (held) => held.unshift('x'),
    splice: (held) => held.splice(0, 2, 'x'),
  } satisfies Record<string, (held: string[]) => number | string[] | void>;

  for (const [router, simulate] of STRATEGIES) {
    for (const [name, write] of Object.entries(writes))
      it(`takes a write: ${name} (${router})`, async () => {
        const list = ['a', 'b'];

        assert.equal(
          await answerAfter(simulate, list, (held) => {
            write(names(held));
          }),
          LOGIN,
        );
        assert.ok(list.includes('x'));
      });

    it(`takes a name away (${router})`, async () => {
      assert.equal(
        await answerAfter(simulate, ['a', 'x'], (held) => {
          names(held).length = 1;
        }),
        SHELL,
      );
    });

    it(`reads as the array it was registered as (${router})`, async () => {
      let reads = 0;

      await answerAfter(simulate, ['a', 'b'], (given) => {
        const held = names(given);
        const seen: string[] = [];
        held.forEach((name) => seen.push(name));
        reads++;

        assert.deepEqual(
          [
            seen,
            [...held],
            held.length,
            held.indexOf('b'),
            held.includes('a'),
            held.map((name) => `${name}!`),
            held.filter((name) => name === 'b'),
            held.every((name) => name === 'a'),
            held.some((name, index, all) => all[index] === name && index === 1),
            Object.keys(held),
            1 in held,
            Array.isArray(held),
            JSON.stringify(held),
          ],
          [
            ['a', 'b'],
            ['a', 'b'],
            2,
            1,
            true,
            ['a!', 'b!'],
            ['b'],
            false,
            true,
            ['0', '1'],
            true,
            true,
            '["a","b"]',
          ],
        );
      });
      assert.ok(reads > 0);
    });
  }

  it('is the very value registered, of every type, on core', async () => {
    const values = [
      ...Object.values(VALUES).map(([value]) => value),
      undefined,
      'x',
    ];

    let same = 0;

    for (const value of values)
      await answerAfter(core, value, (held) => {
        assert.ok(Object.is(held, value));
        same++;
      });

    assert.equal(same, values.length);
  });

  // Known: the runtime's strategy hands its router a view, which structuredClone refuses, and a Set's own methods too.
  for (const [name, runtime] of Object.entries(RUNTIMES))
    it(`is a view of it on ${name}`, async () => {
      const list = ['x'];
      const set = new Set(['x']);
      let views = 0;

      await answerAfter(runtime, list, (held) => {
        assert.notEqual(held, list);
        assert.throws(() => structuredClone(held), { name: 'DataCloneError' });
        views++;
      });
      // oxlint-disable-next-line no-sparse-arrays -- the case
      await answerAfter(runtime, [, 'x'], (given) => {
        const entries: string[] = [];
        const receivers: (readonly string[] | undefined)[] = [];

        names(given).some(function (this: readonly string[] | undefined, name) {
          entries.push(name);
          receivers.push(this);

          return false;
        }, list);

        // An array's own some skips the hole, and gives the callback its thisArg.
        assert.deepEqual(entries, [undefined, 'x']);
        assert.ok(!receivers.includes(list));
        views++;
      });
      await answerAfter(runtime, set, (held) => {
        // SAFETY: a view of the Set above.
        assert.throws(() => (held as Set<string>).has('x'), TypeError);
        views++;
      });
      assert.ok(views >= 3);
    });
});

describe('a list that grows while it is matched', () => {
  // Reading its first entry adds the second.
  const growing = (): string[] => {
    const list: string[] = [];

    return Object.defineProperty(list, 0, {
      configurable: true,
      enumerable: true,
      get: () => {
        if (list.length === 1) list.push('x');

        return 'none';
      },
    });
  };

  for (const [router, simulate] of STRATEGIES)
    it(`is matched to its new end (${router})`, async () => {
      assert.equal(
        await answerAfter(simulate, growing(), () => undefined),
        LOGIN,
      );
    });
});

// Known: core reads a matching hook's criteria twice per event, the runtime once.
describe('a list whose length changes between reads', () => {
  for (const [name, simulate, answer] of withAnswers(SHELL, LOGIN))
    it(`${answer === SHELL ? 'throws, and answers the shell' : 'runs the guard'} on ${name}`, async () => {
      let reads = 0;

      const list = {
        0: 'x',
        get length() {
          return reads++ % 2 ? 0 : 1;
        },
      };

      assert.equal(await answerAfter(simulate, list, () => undefined), answer);
    });
});

describe('a criterion set to undefined beside another guard', () => {
  // Known: core throws for it; the runtime reads it as one that matches nothing.
  for (const [name, simulate, answer] of withAnswers(SHELL, LOGIN))
    it(`${answer === SHELL ? 'answers the shell' : 'runs the other guard'} on ${name}`, async () => {
      const { answer: given } = await request(
        simulate,
        '/x',
        'onBefore',
        { to: undefined },
        'in setup',
        true,
      );

      assert.equal(given, answer);
    });
});

// Without a listener an unhandled rejection ends the process, so each runs in one of its own.
describe('a process that serves hooks with criteria of other types', () => {
  for (const hook of ['onSuccess', 'onError'])
    it(`lives on and answers as on core: ${hook}`, () => {
      const [onCore, ...onRuntimes] = ['core', ...Object.keys(RUNTIMES)].map(
        (router) => {
          const { stdout, stderr, status } = spawnSync(
            process.execPath,
            [
              ...process.execArgv.filter((arg) => !arg.startsWith('--test')),
              fileURLToPath(
                new URL('fixtures/criteria-types.ts', import.meta.url),
              ),
              router,
              hook,
            ],
            {
              encoding: 'utf8',
              env: { ...process.env, NODE_TEST_CONTEXT: undefined },
            },
          );

          assert.equal(status, 0, stderr);

          return stdout;
        },
      );

      assert.equal(onCore, `${LOGIN}\n`.repeat(8));

      for (const onRuntime of onRuntimes) assert.equal(onRuntime, onCore);
    });
});

// Whether this runtime's own matcher throws for a criterion of another type, as up to 0.10.2, or reads it as core does.
const matcherThrows = (): boolean => {
  const { transitionService } = createRuntimeServerRouter();
  // SAFETY: what a JS caller can write.
  transitionService.onBefore({ to: 0 } as never, () => undefined);

  // SAFETY: a criterion reads only the name of the state on its path.
  const path = [{ state: { name: 'x' } }] as never;

  const treeChanges = {
    to: path,
    from: path,
    entering: path,
    exiting: path,
    retained: path,
  };

  try {
    transitionService.getHooks('onBefore').at(-1)?.matches(treeChanges);

    return false;
  } catch {
    return true;
  }
};

// Known: the strategy gives a view to the hooks that setup registers, not to the factory's, which get the runtime's own matcher.
describe('a hook the factory registered with a criterion of another type', () => {
  const serve = async (
    createRouter: () => SimulateRouter,
    hook: 'onBefore' | 'onSuccess',
    setup?: () => void,
  ) => {
    let answer = '';

    const unhandled = await unhandledDuring(async () => {
      const factory = () => {
        const router = createRouter();
        const { stateService, transitionService } = router;
        // SAFETY: what a JS caller can write.
        transitionService[hook]({ to: 0 } as never, () => undefined);
        transitionService.onBefore({ to: 'x' }, () =>
          stateService.target('login'),
        );

        return router;
      };

      const { resolve } = createServerRouter({
        mounts: { '/app': { routes, strategy: 'simulate', setup } },
        simulate: on(factory),
      });

      answer = JSON.stringify(await resolve('/app/x'));
    });

    return { answer, unhandled };
  };

  const AS_ON_CORE = { answer: LOGIN, unhandled: [] };

  const throwing = matcherThrows();

  for (const setup of [undefined, () => undefined])
    it(`${throwing ? "meets the runtime's own throw" : 'matches as on core'}, on a mount with${setup ? '' : 'out'} setup`, async () => {
      for (const hook of ['onBefore', 'onSuccess'] as const)
        assert.deepEqual(
          await serve(createCoreRouter, hook, setup),
          AS_ON_CORE,
        );

      assert.deepEqual(
        await serve(createRuntimeServerRouter, 'onBefore', setup),
        throwing ? { answer: SHELL, unhandled: [] } : AS_ON_CORE,
      );
      assert.deepEqual(
        await serve(createRuntimeServerRouter, 'onSuccess', setup),
        throwing
          ? {
              answer: SHELL,
              unhandled: ['TypeError: criterion.some is not a function'],
            }
          : AS_ON_CORE,
      );
    });
});

/** What a request for `x`, whose own guard redirects it, gets beside a hook of this criterion. */
const besideGuard = async (
  simulate: SimulateLoader,
  hook: AnyHook,
  criterion: AnyCriteria[string],
) => {
  let answer = '';

  const unhandled = await unhandledDuring(async () => {
    ({ answer } = await request(
      simulate,
      '/x',
      hook,
      { to: criterion },
      'in setup',
      true,
    ));
  });

  return { answer, unhandled };
};

const SETTLING = ['onBefore', 'onSuccess', 'onError'] as const;

// Known: a proxy must report a locked property of its target as it is, so the view can't give a matcher that calls `some` its own.
describe('a criterion with a locked some of its own', () => {
  class Names extends Array<string> {
    override some = () => false;
  }

  const LOCKED = {
    'a frozen array-like': Object.freeze({
      length: 1,
      0: 'none',
      some: () => false,
    }),
    'a frozen array with some assigned': Object.freeze(
      Object.assign(['none'], { some: () => false }),
    ),
    'a frozen array of a subclass with a some field': Object.freeze(
      Names.of('none'),
    ),
    'an accessor without a getter': Object.defineProperty(
      { length: 1, 0: 'none' },
      'some',
      { set: () => undefined },
    ),
  } satisfies Record<string, AnyCriteria[string]>;

  const PROXY_ERROR = "TypeError: 'get' on proxy: property 'some'";
  const throwing = matcherThrows();

  for (const [name, locked] of Object.entries(LOCKED))
    for (const [hook, entry, runtime] of SETTLING.flatMap((event) =>
      Object.entries(RUNTIMES).map((named) => [event, ...named] as const),
    ))
      it(`${throwing ? 'fails where core runs the other guard' : 'matches as on core'}: ${name}, on ${hook} (${entry})`, async () => {
        const asOnCore = { answer: LOGIN, unhandled: [] };
        assert.deepEqual(await besideGuard(core, hook, locked), asOnCore);

        const { answer, unhandled } = await besideGuard(runtime, hook, locked);

        assert.deepEqual(
          {
            answer,
            unhandled: unhandled.map((text) =>
              text.slice(0, PROXY_ERROR.length),
            ),
          },
          throwing
            ? {
                answer: hook === 'onError' ? LOGIN : SHELL,
                unhandled: hook === 'onBefore' ? [] : [PROXY_ERROR],
              }
            : asOnCore,
        );
      });
});

// Known, on any runtime: the view's proxy asks its target for a descriptor at every read.
describe('a proxy criterion whose getOwnPropertyDescriptor trap throws', () => {
  for (const [name, simulate, answer] of withAnswers(LOGIN, SHELL))
    it(`${answer === SHELL ? 'answers the shell' : 'runs the other guard'} on ${name}`, async () => {
      const criterion = new Proxy(['none'], {
        getOwnPropertyDescriptor: () => {
          throw new Error('no descriptors');
        },
      });

      assert.deepEqual(await besideGuard(simulate, 'onBefore', criterion), {
        answer,
        unhandled: [],
      });
    });
});
