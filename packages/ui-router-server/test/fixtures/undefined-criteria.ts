// Prints, for each case and router, what a hook with a criterion set to undefined leads to. A process of its own, because onSuccess and onError criteria throw into unhandled rejections.
import type { HookMatchCriteria, StateDeclaration } from '@uirouter/core';

import {
  createHeadlessRouter as createOnCore,
  onceSettled,
} from '../../src/headless.ts';
import {
  createHeadlessRouter,
  onceSettled as onceRuntimeSettled,
} from '../../src/headless-runtime.ts';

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

const CRITERIA = {
  to: { to: undefined },
  from: { from: undefined },
  exiting: { exiting: undefined },
  retained: { retained: undefined },
  entering: { entering: undefined },
  'to, beside one that matches nothing': { to: undefined, from: 'none' },
  'entering, beside one that matches nothing': {
    to: 'none',
    entering: undefined,
  },
} satisfies Record<string, HookMatchCriteria>;

// On the service before or after the first navigation, or on each transition.
const WHEN = ['first', 'later', 'on a transition'] as const;

const routers = {
  core: { create: createOnCore, once: onceSettled },
  runtime: {
    // SAFETY: the cases read only members both routers have; the calls are the same.
    // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- core's router type and the runtime's share no declared type
    create: createHeadlessRouter as unknown as typeof createOnCore,
    // SAFETY: as above.
    // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- core's router type and the runtime's share no declared type
    once: onceRuntimeSettled as unknown as typeof onceSettled,
  },
};

const states = (): StateDeclaration[] => [
  { name: 'p', url: '/p' },
  { name: 'p.a', url: '/a' },
  { name: 'p.b', url: '/b' },
  {
    name: 'bad',
    url: '/bad',
    resolve: { broken: () => Promise.reject(new Error('broken')) },
  },
];

export interface Visit {
  /** What `onceSettled` gave: its value, its error, or `pending`. */
  settled: string;
  current: string;
  /** What `sync()` threw. */
  thrown: string;
  /** What reached the process as an unhandled rejection. */
  unhandled: string;
}

export interface Outcome {
  visits: Visit[];
  /** How often the hook itself ran. */
  ran: number;
}

// oxlint-disable-next-line anti-slop/no-unknown-parameters -- a hook can throw any value
const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

let unhandled: string[] = [];

// oxlint-disable-next-line anti-slop/no-unknown-parameters -- what Node passes
process.on('unhandledRejection', (reason: unknown) => {
  unhandled.push(messageOf(reason));
});

const run = async (
  { create, once }: (typeof routers)['core'],
  hook: (typeof HOOKS)[number],
  criteria: HookMatchCriteria,
  when: (typeof WHEN)[number],
): Promise<Outcome> => {
  const router = create(states());
  const { transitionService, urlService, globals } = router;
  let ran = 0;

  const count = () => {
    ran++;
  };

  const visit = async (url: string): Promise<Visit> => {
    unhandled = [];
    let thrown = '';
    let settled = 'pending';

    once(router).then(
      (value) => {
        settled = String(value);
      },
      // oxlint-disable-next-line anti-slop/no-unknown-parameters -- a hook can throw any value
      (error: unknown) => {
        settled = messageOf(error);
      },
    );

    try {
      urlService.url(url);
      urlService.sync();
    } catch (error) {
      thrown = messageOf(error);
    }

    // A visit runs on promises alone, so it and its rejections have ended by then.
    await new Promise((resolve) => setImmediate(resolve));

    return {
      settled,
      current: globals.current.name ?? '',
      thrown,
      unhandled: unhandled.join(),
    };
  };

  if (when === 'first') transitionService[hook](criteria, count);

  if (when === 'on a transition')
    transitionService.onCreate({}, (transition) => {
      // onCreate has run by the time a transition can take a hook.
      if (hook !== 'onCreate') transition[hook](criteria, count);
    });

  const visits = [await visit('/p/a')];

  if (when === 'later') transitionService[hook](criteria, count);

  return { visits: [...visits, await visit('/p/b'), await visit('/bad')], ran };
};

const cases = [];

for (const hook of HOOKS)
  for (const [key, criteria] of Object.entries(CRITERIA))
    for (const when of WHEN) {
      if (hook === 'onCreate' && when === 'on a transition') continue;

      cases.push({
        hook,
        key,
        when,
        core: await run(routers.core, hook, criteria, when),
        runtime: await run(routers.runtime, hook, criteria, when),
      });
    }

export type Case = (typeof cases)[number];

process.stdout.write(JSON.stringify(cases));
