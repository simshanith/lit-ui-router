import type { HookResult } from '../src/hook-registry.ts';
import type { ResolvePolicy } from '../src/resolve-types.ts';
import type { TransitionPromise } from '../src/router.ts';

import { settle } from './engine-router.ts';
import { captureConsole } from './trace-cases.ts';
import type { TraceEngine, TraceKit } from './trace-cases.ts';

// How a transition can end while a resolve or a hook of it is pending, and
// what trace writes then. The specs run each case on core and on the runtime,
// in both builds and with ./compat, and compare the lines.

type Router = TraceKit['router'];

interface Pending {
  readonly promise: Promise<string>;
  resolve(value: string): void;
  reject(reason: Error): void;
}

const pending = (): Pending => {
  let resolve!: Pending['resolve'];
  let reject!: Pending['reject'];

  const promise = new Promise<string>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });

  return { promise, resolve, reject };
};

export interface EndCase {
  readonly label: string;
  /** The `slow` state's resolve policy; without one it has no resolve. */
  readonly policy?: ResolvePolicy;
  /** Registers the hook that holds or ends the transition to `slow`. */
  hook?(router: Router, held: Promise<unknown>): void;
  /** What happens while the transition is held. */
  act?(router: Router, going: TransitionPromise): TransitionPromise | undefined;
  /** Settles the held promise; it resolves without this. */
  settle?(held: Pending): void;
  /** What transition #1, `home` to `slow`, logs of its values and its end. */
  readonly ends: readonly string[];
}

const ABORTED = 'Rejected 3';

const SUPERSEDED = 'Rejected 2';

const ACTS = {
  'a go to the current state': (router) => router.stateService.go('home'),
  'abort()': (_router, going) => {
    going.transition!.abort();

    return undefined;
  },
  'a go to another state': (router) => router.stateService.go('other'),
  'the router disposed': (router) => {
    router.dispose();

    return undefined;
  },
} satisfies Record<string, NonNullable<EndCase['act']>>;

// SAFETY: ACTS has no keys but the ones it is written with.
const actEntries = Object.entries(ACTS) as [
  keyof typeof ACTS,
  NonNullable<EndCase['act']>,
][];

const endOf = (by: keyof typeof ACTS): string =>
  by === 'a go to another state' ? SUPERSEDED : ABORTED;

const nope = ({ reject }: Pending): void => reject(new Error('nope'));

const startsSlow =
  (result: (router: Router) => HookResult) =>
  (router: Router): void => {
    router.transitionService.onStart({ to: 'slow' }, () => result(router));
  };

export const END_CASES: readonly EndCase[] = [
  ...(
    [
      ['lazy', {}],
      ['eager', { when: 'EAGER' }],
    ] as const
  ).flatMap(([when, policy]) =>
    actEntries.map(([by, act]) => ({
      label: `${by}, resolve pending (${when})`,
      policy,
      act,
      ends: ['Resolved "V"', endOf(by)],
    })),
  ),
  ...(['onBefore', 'onStart', 'onEnter', 'onFinish'] as const).flatMap(
    (event) =>
      actEntries.map(([by, act]) => ({
        label: `${by}, ${event} hook pending`,
        hook(router: Router, held: Promise<unknown>) {
          router.transitionService[event](
            event === 'onEnter' ? { entering: 'slow' } : { to: 'slow' },
            // SAFETY: a hook's promise may resolve to any value; core ignores a string.
            () => held as Promise<undefined>,
          );
        },
        act,
        // Held in BEFORE, the transition starts only after the go to the current state is done.
        ends:
          event === 'onBefore' && !/abort|disposed/.test(by)
            ? ['Success slow']
            : [endOf(by)],
      })),
  ),
  {
    label: 'no act, a resolve that rejects',
    policy: {},
    settle: nope,
    ends: ['Rejected 6'],
  },
  {
    label: 'a go to the current state, a resolve pending that rejects',
    policy: {},
    act: ACTS['a go to the current state'],
    settle: nope,
    ends: ['Rejected 6'],
  },
  {
    label: 'abort(), a resolve pending that never settles',
    policy: {},
    act: ACTS['abort()'],
    settle: () => undefined,
    ends: [],
  },
  {
    label: 'a go to another state, a NOWAIT resolve pending',
    policy: { async: 'NOWAIT' },
    act: ACTS['a go to another state'],
    ends: ['Success slow', 'Resolved "V"'],
  },
  {
    label: 'a go to the same state, a resolve pending',
    policy: {},
    act: (router) => router.stateService.go('slow'),
    ends: ['Resolved "V"', 'Success slow'],
  },
  {
    label: 'a hook that redirects',
    hook: startsSlow((router) => router.stateService.target('other')),
    ends: [SUPERSEDED],
  },
  {
    label: 'a hook that returns false',
    hook: startsSlow(() => false),
    ends: [ABORTED],
  },
  // One that runs before core's own onCreate hooks leaves core an unhandled rejection: trace.test.ts has it.
  ...[0, -1].map((priority) => ({
    label: `an onCreate hook that aborts, at priority ${priority}`,
    hook(router: Router) {
      router.transitionService.onCreate(
        { to: 'slow' },
        (transition) => transition.abort(),
        { priority },
      );
    },
    ends: [ABORTED],
  })),
  ...(['onExit', 'onRetain'] as const).flatMap((event) =>
    actEntries
      // trace.differential.test.ts has a go to another state, whose lines interleave differently.
      .filter(([by]) => by !== 'a go to another state')
      .map(([by, act]) => ({
        label: `${by}, ${event} hook pending`,
        hook(router: Router, held: Promise<unknown>) {
          router.transitionService[event](
            event === 'onExit' ? { exiting: 'home' } : { retained: '' },
            (transition) =>
              // SAFETY: as above, the string is ignored.
              (transition.to().name === 'slow'
                ? held
                : undefined) as Promise<undefined>,
          );
        },
        act,
        ends: [endOf(by)],
      })),
  ),
  {
    // After its last hook, an abort() no longer stops the transition, but its SUCCESS hooks are skipped.
    label: 'abort() between the last hook and the success',
    hook(router, held) {
      router.transitionService.onFinish({ to: 'slow' }, (transition) => {
        void held
          .then(() => undefined)
          .then(() => undefined)
          .then(() => undefined)
          .then(() => transition.abort());

        // SAFETY: as above, the string is ignored.
        return held as Promise<undefined>;
      });
    },
    ends: ['Success slow'],
  },
];

// The path of a fetch, and a rejection past its type: trace.differential.test.ts holds where those differ.
const comparable = (line: string): string =>
  line
    .replace(/Resolving .* \(/, 'Resolving (')
    .replace(/, reason: .*?type: (\d).*/, ', type $1');

/** Runs a case on a fresh router, and returns its comparable lines. */
export const runEndCase = async (
  engine: TraceEngine,
  testCase: EndCase,
): Promise<string[]> => {
  const { act, hook, policy } = testCase;
  const { router, trace } = engine.create();
  const held = pending();

  held.promise.catch(() => undefined);
  router.stateService.defaultErrorHandler(() => undefined);
  router.stateRegistry.register({ name: 'home' });
  router.stateRegistry.register({ name: 'other' });
  router.stateRegistry.register({
    name: 'slow',
    ...(policy && {
      resolve: [
        { token: 'late', deps: [], policy, resolveFn: () => held.promise },
      ],
    }),
  });
  hook?.(router, held.promise);
  await router.stateService.go('home');

  try {
    const lines = await captureConsole(async () => {
      trace.enable('TRANSITION', 'RESOLVE');
      const going = router.stateService.go('slow');

      going.catch(() => undefined);
      await settle();
      act?.(router, going)?.catch(() => undefined);
      await settle();
      console.log('settle');

      if (testCase.settle) testCase.settle(held);
      else held.resolve('V');
    });

    return lines.map(comparable);
  } finally {
    // Core's tracer, and ./compat's, is one per process.
    trace.disable();
    router.dispose();
  }
};

/** What transition #1 logged of its values and its end. */
export const endsOf = (lines: readonly string[]): string[] =>
  lines.flatMap((line) => {
    const match =
      /^Transition #1-R: +<- (Resolved|Rejected|Success) .*?(?:type |to: |final state: )(.*)$/.exec(
        line,
      );

    return match ? [`${match[1]} ${match[2]}`] : [];
  });
