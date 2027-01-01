import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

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

const runtime = on(createRuntimeServerRouter);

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
    | ArrayLike<string>;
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

const SHELL = '{"kind":"shell","mount":"/app"}';

const LOGIN =
  '{"kind":"redirect","mount":"/app","location":"/app/login","status":302}';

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
        assert.deepEqual(await all(runtime), expected);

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
    for (const [router, simulate] of [
      ['core', core],
      ['the runtime', runtime],
    ] as const)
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

// Without a listener an unhandled rejection ends the process, so each runs in one of its own.
describe('a process that serves hooks with criteria of other types', () => {
  for (const hook of ['onSuccess', 'onError'])
    it(`lives on and answers as on core: ${hook}`, () => {
      const [onCore, onRuntime] = ['core', 'runtime'].map((router) => {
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
      });

      assert.equal(onCore, `${LOGIN}\n`.repeat(8));
      assert.equal(onRuntime, onCore);
    });
});

// Known: the strategy wraps the hooks that setup registers, not the factory's.
describe('a hook the factory registered with a criterion of another type', () => {
  const serve = async (hook: 'onBefore' | 'onSuccess', setup?: () => void) => {
    let answer = '';

    const unhandled = await unhandledDuring(async () => {
      const factory = () => {
        const router = createRuntimeServerRouter();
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

  for (const setup of [undefined, () => undefined])
    it(`answers the shell, or leaves an unhandled rejection, on a mount with${setup ? '' : 'out'} setup`, async () => {
      assert.deepEqual(await serve('onBefore', setup), {
        answer: SHELL,
        unhandled: [],
      });
      assert.deepEqual((await serve('onSuccess', setup)).unhandled, [
        'TypeError: criterion.some is not a function',
      ]);
    });
});
