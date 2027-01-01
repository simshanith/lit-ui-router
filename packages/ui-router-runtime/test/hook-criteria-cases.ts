// What a hook with each kind of criterion leads to, on core and on the runtime. Run alone it prints every criterion, path and event; given a router, an event and a criterion, it makes that one navigation and leaves rejections to Node. Processes of their own, because onSuccess and onError criteria throw into unhandled rejections.
import { coreRouter } from '@tools/router-oracle/core-router';

import { UIRouter } from '../src/index.ts';
import type { HookMatchCriteria, StateDeclaration } from '../src/index.ts';
import type { HookEventName } from '../src/hook-registry.ts';

export const EVENTS = [
  'onCreate',
  'onBefore',
  'onStart',
  'onExit',
  'onRetain',
  'onEnter',
  'onFinish',
  'onSuccess',
  'onError',
] as const satisfies readonly HookEventName[];

/** What core makes of a criterion for the state each path ends at. */
export type Verdict = 'none' | 'runs' | 'throws';

/** What an untyped caller may pass. */
type Value = object | string | number | bigint | boolean | symbol | null;

interface Criterion {
  readonly label: string;
  readonly core: Verdict;
  /** Where the retained path differs: its root state, which comes first, matches no name. */
  readonly retained?: Verdict;
  /** The criterion, given the name of a state on its path. */
  readonly of: (name: string) => Value;
}

// SAFETY: Object() of a primitive is its wrapper.
const boxed = (value: string | number | boolean) => Object(value) as object;

// A list that gains its match while it is read.
const growing = (name: string) => {
  const list = ['none'];

  return Object.defineProperty(list, 0, {
    get: () => {
      list[1] = name;

      return 'none';
    },
  });
};

/** `core` is @uirouter/core 6's own answer, which the spec checks on every run. */
export const CRITERIA: readonly Criterion[] = [
  { label: 'true', core: 'runs', of: () => true },
  { label: 'a name', core: 'runs', of: (name) => name },
  { label: 'a glob', core: 'runs', of: () => '**' },
  { label: 'another name', core: 'none', of: () => 'none' },
  {
    label: 'a function',
    core: 'runs',
    of: (name) => (state: { name: string }) => state.name === name,
  },
  { label: 'a list of names', core: 'runs', of: (name) => ['none', name] },
  { label: 'a list of other names', core: 'none', of: () => ['none', 'nil'] },
  { label: 'a list that grows', core: 'runs', of: growing },

  { label: 'false', core: 'none', of: () => false },
  { label: '0', core: 'none', of: () => 0 },
  { label: '1', core: 'none', of: () => 1 },
  { label: 'a symbol', core: 'none', of: () => Symbol('**') },
  { label: 'a bigint', core: 'none', of: () => 1n },
  { label: '{}', core: 'none', of: () => ({}) },
  { label: 'no length', core: 'none', of: (name) => ({ 0: name }) },
  { label: 'a Set', core: 'none', of: (name) => new Set([name]) },
  { label: 'a Map', core: 'none', of: (name) => new Map([[0, name]]) },
  { label: 'a RegExp', core: 'none', of: () => /./ },
  { label: 'a Date', core: 'none', of: () => new Date(0) },
  { label: 'a boxed number', core: 'none', of: () => boxed(1) },
  { label: 'a boxed boolean', core: 'none', of: () => boxed(true) },
  { label: 'an empty list', core: 'none', of: () => [] },
  { label: 'an empty typed array', core: 'none', of: () => new Uint8Array() },

  { label: 'a boxed *', core: 'runs', of: () => boxed('*') },
  { label: 'a boxed letter', core: 'runs', of: (name) => boxed(name) },
  { label: 'a boxed word', core: 'runs', of: (name) => boxed(`z${name}`) },
  { label: 'a boxed other letter', core: 'none', of: () => boxed('z') },
  {
    label: 'an array-like',
    core: 'runs',
    of: (name) => ({ length: 1, 0: name }),
  },
  {
    label: 'an array-like of another name',
    core: 'none',
    of: () => ({ length: 1, 0: 'none' }),
  },
  {
    label: 'a fractional length',
    core: 'runs',
    of: (name) => ({ length: 1.5, 0: 'none', 1: name }),
  },
  {
    label: 'a bigint length',
    core: 'runs',
    of: (name) => ({ length: 1n, 0: name }),
  },

  {
    label: 'a hole first',
    core: 'throws',
    of: (name) => Object.assign([], { 1: name }),
  },
  { label: 'a nested list first', core: 'throws', of: (name) => [[name]] },
  { label: 'a number first', core: 'throws', of: (name) => [0, name] },
  {
    label: 'a hole after a match',
    core: 'runs',
    retained: 'throws',
    of: (name) => Object.assign([name], { length: 2 }),
  },
  {
    label: 'a number after a match',
    core: 'runs',
    retained: 'throws',
    of: (name) => [name, 0],
  },
  { label: 'a typed array', core: 'throws', of: () => new Uint8Array(1) },
  { label: 'a missing entry', core: 'throws', of: () => ({ length: 1 }) },
  { label: 'null', core: 'throws', of: () => null },
];

// One letter each, so that a boxed name is a list of it. y to x exits, retains and enters one of each.
export const NAMES = {
  to: 'x',
  from: 'y',
  exiting: 'y',
  retained: 'p',
  entering: 'x',
} satisfies HookMatchCriteria;

const states = (): StateDeclaration[] => [
  { name: 'p' },
  { name: 'x', parent: 'p' },
  { name: 'y', parent: 'p' },
];

export const ROUTERS = {
  // SAFETY: the cases read only members both routers have; the calls are the same.
  // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- core's router type and the runtime's share no declared type
  core: coreRouter as unknown as () => UIRouter,
  runtime: () => new UIRouter(),
};

type RouterName = keyof typeof ROUTERS;

type Event = (typeof EVENTS)[number];

/** A router on y. */
export const onY = async (name: RouterName): Promise<UIRouter> => {
  const router = ROUTERS[name]();

  for (const state of states()) router.stateRegistry.register(state);

  router.stateService.defaultErrorHandler(() => undefined);
  await router.stateService.go('y');

  return router;
};

export interface Outcome {
  /** How `go()` ended: `done`, or the message it threw or rejected with. */
  ended: string;
  current: string;
  /** How often the hook ran, and one registered after it for every transition. */
  ran: number;
  next: number;
  /** What reached the process as an unhandled rejection. */
  unhandled: string[];
}

// oxlint-disable-next-line anti-slop/no-unknown-parameters -- a hook can throw any value
const messageOf = (error: unknown): string => {
  // SAFETY: a rejection's detail is the error a hook threw.
  const cause = (error as { detail?: unknown } | undefined)?.detail ?? error;

  return cause instanceof Error ? cause.message : String(cause);
};

const navigate = async (
  name: RouterName,
  event: Event,
  criteria: HookMatchCriteria,
): Promise<Omit<Outcome, 'unhandled'>> => {
  const router = await onY(name);
  const { transitionService, stateService, globals } = router;
  const counts = { ran: 0, next: 0 };

  transitionService[event](criteria, () => {
    counts.ran++;
  });
  transitionService[event]({}, () => {
    counts.next++;
  });

  if (event === 'onError') transitionService.onFinish({}, () => false);

  let ended = 'done';

  try {
    await stateService.go('x');
  } catch (error) {
    ended = messageOf(error);
  }

  // A navigation runs on promises alone, so it and its rejections have ended by then.
  await new Promise((resolve) => setImmediate(resolve));

  return { ended, current: globals.current.name ?? '', ...counts };
};

export interface Case {
  label: string;
  path: keyof typeof NAMES;
  event: Event;
  verdict: Verdict;
  core: Outcome;
  runtime: Outcome;
}

const table = async (): Promise<Case[]> => {
  let unhandled: string[] = [];

  // oxlint-disable-next-line anti-slop/no-unknown-parameters -- what Node passes
  process.on('unhandledRejection', (reason: unknown) => {
    unhandled.push(messageOf(reason));
  });

  const run = async (
    name: RouterName,
    event: Event,
    criteria: HookMatchCriteria,
  ): Promise<Outcome> => {
    unhandled = [];

    return { ...(await navigate(name, event, criteria)), unhandled };
  };

  const cases: Case[] = [];

  for (const { label, core, retained = core, of } of CRITERIA)
    // SAFETY: NAMES has exactly these keys.
    for (const [path, state] of Object.entries(NAMES) as [
      keyof typeof NAMES,
      string,
    ][])
      for (const event of EVENTS)
        cases.push({
          label,
          path,
          event,
          verdict: path === 'retained' ? retained : core,
          core: await run('core', event, { [path]: of(state) }),
          runtime: await run('runtime', event, { [path]: of(state) }),
        });

  return cases;
};

if (import.meta.main) {
  const [name, event, label] = process.argv.slice(2);

  if (name) {
    const { of } = CRITERIA.find((criterion) => criterion.label === label)!;

    // SAFETY: the spec passes a router's name and an event's.
    await navigate(
      name as RouterName,
      event as Event,
      {
        to: of('x'),
      } as HookMatchCriteria,
    );
    process.stdout.write('done');
  } else process.stdout.write(JSON.stringify(await table()));
}
