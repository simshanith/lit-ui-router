import { describe, expect, it } from 'vitest';
import * as RejectType from '@repo/transition-status/transition-reject-type';
import { Effect } from 'effect';

import {
  abort,
  go,
  type HookTransition,
  onBefore,
  onStart,
  redirect,
  resolve,
  type ResolveRouter,
  type ResolveTransition,
  snapshotRoute,
} from '../index.js';
import {
  hookRouters,
  lateResolvesRouter,
  makeSignal,
  openScope,
  outcomeOfGo,
  outcomeOfPlainGo,
  reportsOf,
  resolveRouters,
  type TestRouter,
} from './hook-routers.js';
import { tick } from './test-utils.js';

type Holder = 'an Effect hook' | 'a plain hook';

const holders: readonly Holder[] = ['an Effect hook', 'a plain hook'];

type Scope = ReturnType<typeof openScope>;

/** What a guard answers: to pass, to refuse, or the state it redirects to. */
type Answer = 'pass' | 'refuse' | 'home' | 'login';

const effectAnswer = (answer: Answer) => {
  if (answer === 'pass') return undefined;

  return answer === 'refuse' ? abort() : redirect(answer);
};

const plainAnswer = (router: TestRouter, answer: Answer) => {
  if (answer === 'pass') return undefined;

  if (answer === 'refuse') return false;

  const target: unknown = router.stateService.target(answer);

  // SAFETY: the router takes a target state from a hook, which `HookRouter`'s callback type leaves out.
  return target as boolean;
};

/** An `onBefore` hook of `holder`'s kind that holds the first navigation to `to` until `gate`, then gives `answer`. */
async function hold(
  router: TestRouter,
  reg: Scope,
  holder: Holder,
  to: string,
  options: { readonly priority?: number } = {},
  answer: Answer = 'pass',
) {
  const started = makeSignal();
  const gate = makeSignal();
  let runs = 0;
  let interrupted = false;

  if (holder === 'an Effect hook') {
    await reg.run(
      onBefore(
        router,
        { to },
        () =>
          ++runs === 1
            ? Effect.flatMap(started.trigger, () =>
                Effect.promise(() => gate.wait()),
              ).pipe(
                Effect.as(effectAnswer(answer)),
                Effect.onInterrupt(() =>
                  Effect.sync(() => {
                    interrupted = true;
                  }),
                ),
              )
            : Effect.void,
        options,
      ),
    );
  } else {
    router.transitionService.onBefore(
      { to },
      async () => {
        if (++runs > 1) return undefined;

        await Effect.runPromise(started.trigger);
        await gate.wait();

        return plainAnswer(router, answer);
      },
      options,
    );
  }

  return {
    started: started.wait,
    release: () => Effect.runPromise(gate.trigger),
    isInterrupted: () => interrupted,
  };
}

type Fate =
  | 'succeeds'
  | 'fails in its onStart'
  | 'is refused in its own onBefore'
  | 'is still in flight as the hook finishes';

/** A navigation to `b` that meets `fate`; `land` lets one in flight finish. */
function newerTo(router: TestRouter, fate: Fate) {
  const entering = makeSignal();
  const gate = makeSignal();

  if (fate === 'fails in its onStart') {
    router.transitionService.onStart({ to: 'b' }, () => {
      throw new Error('denied');
    });
  } else if (fate === 'is refused in its own onBefore') {
    router.transitionService.onBefore({ to: 'b' }, () => false);
  } else if (fate === 'is still in flight as the hook finishes') {
    router.transitionService.onEnter({ entering: 'b' }, async () => {
      await Effect.runPromise(entering.trigger);
      await gate.wait();
    });
  }

  return {
    /** Starts it, and waits until it has met its fate; an async function can't return the pending outcome bare. */
    run: async (): Promise<{ readonly outcome: Promise<string> }> => {
      const outcome = outcomeOfGo(router, 'b');

      if (fate === 'is still in flight as the hook finishes') {
        await entering.wait();
      } else {
        await outcome;
      }

      await tick();

      return { outcome };
    },
    land: () => Effect.runPromise(gate.trigger),
  };
}

/** Each fate of the newer navigation, and its `go`'s end. */
const fates: readonly (readonly [Fate, string])[] = [
  ['succeeds', 'at b'],
  ['fails in its onStart', 'TransitionError'],
  ['is refused in its own onBefore', 'TransitionAborted'],
  // The older one starts last, so the router supersedes the newer one.
  ['is still in flight as the hook finishes', 'TransitionSuperseded'],
];

for (const [name, createRouter] of hookRouters) {
  describe(`navigations that land with an Effect hook registered (${name})`, () => {
    it("report nothing to the router's error handler", async () => {
      const router = createRouter();
      const reg = openScope();
      await reg.run(onBefore(router, {}, () => Effect.void));

      expect(await outcomeOfGo(router, 'home')).toBe('at home');
      expect(await outcomeOfGo(router, 'a')).toBe('at a');
      await tick();

      expect(reportsOf(router)).toBe(0);

      await reg.close();
    });
  });
}

describe('a resolvesPlugin installed while a navigation is held (ui-router-runtime)', () => {
  it.each([
    'after the page with the resolve is left',
    'while still on the page with the resolve',
  ] as const)(
    "reports nothing to the router's error handler when the held navigation lands %s",
    async (when) => {
      const { router, installResolves } = lateResolvesRouter();
      const reg = openScope();
      const held = makeGate();
      let unhandled = 0;

      const note = (): void => {
        unhandled += 1;
      };

      process.on('unhandledRejection', note);
      await reg.run(
        onBefore(router, { to: 'login' }, () =>
          Effect.promise(() => held.opened),
        ),
      );
      await router.stateService.go('home');
      const older = outcomeOfGo(router, 'login');
      await tick();
      installResolves();
      await reg.run(
        resolve(router, 'a', 'feed', () => Effect.never, {
          policy: { async: 'NOWAIT' },
        }),
      );

      expect(await outcomeOfGo(router, 'a')).toBe('at a');

      if (when === 'after the page with the resolve is left') {
        expect(await outcomeOfGo(router, 'b')).toBe('at b');
      }

      await settle();
      const whileHeld = reportsOf(router);
      held.open();

      expect(await older).toBe('at login');
      await settle();
      process.off('unhandledRejection', note);

      expect([whileHeld, reportsOf(router), unhandled]).toEqual([0, 0, 0]);

      await reg.close();
    },
  );
});

/** How the router's own promise ended: the state it resolved with, or the type it rejected with. */
async function endOfPlainGo(
  router: TestRouter,
  to: string,
): Promise<string | number | undefined> {
  try {
    // SAFETY: the router resolves its promise with the declaration of the state it landed on.
    const state = (await router.stateService.go(to)) as { name: string };

    return `at ${state.name}`;
  } catch (error) {
    // SAFETY: the router rejects its promise with its own `Rejection`, which carries a `type`.
    return (error as { type?: number }).type;
  }
}

/** The types of the rejections `router` hands its default error handler from here on. */
function reportedTypes(router: TestRouter): (number | undefined)[] {
  const types: (number | undefined)[] = [];

  // SAFETY: every router setup has `defaultErrorHandler`, which `TestRouter` leaves out.
  const stateService = router.stateService as TestRouter['stateService'] & {
    defaultErrorHandler(handler: (error: { type?: number }) => void): void;
  };

  stateService.defaultErrorHandler((error) => types.push(error.type));

  return types;
}

type Progress = 'has landed' | 'is held in its onStart';

/** A held guard's late answer, then how the older and the newer `go` end, where the router is, and the errors it reports. */
const lateAnswers: readonly (readonly [
  Answer,
  Progress,
  {
    readonly older: string | number;
    readonly newer: string | number;
    readonly at: string;
    readonly reports: readonly number[];
  },
])[] = [
  [
    'login',
    'has landed',
    { older: 'at login', newer: 'at b', at: 'login', reports: [] },
  ],
  // The redirect goes from `home` to `home`, so the router ignores it.
  [
    'home',
    'has landed',
    { older: 'at b', newer: 'at b', at: 'b', reports: [] },
  ],
  [
    'refuse',
    'has landed',
    { older: RejectType.ABORTED, newer: 'at b', at: 'b', reports: [] },
  ],
  [
    'login',
    'is held in its onStart',
    {
      older: 'at login',
      newer: RejectType.SUPERSEDED,
      at: 'login',
      reports: [RejectType.SUPERSEDED],
    },
  ],
  [
    'home',
    'is held in its onStart',
    { older: 'at home', newer: RejectType.ABORTED, at: 'home', reports: [] },
  ],
  [
    'refuse',
    'is held in its onStart',
    { older: RejectType.ABORTED, newer: 'at b', at: 'b', reports: [] },
  ],
];

for (const [name, createRouter] of hookRouters) {
  describe(`a guard that answers after a newer navigation overtook the one it holds (${name})`, () => {
    it.each(lateAnswers)(
      'ends as with a plain UI-Router hook: it answers %s once the newer one %s',
      async (answer, progress, expected) => {
        const run = async (holder: Holder) => {
          const router = createRouter();
          const reg = openScope();
          const starting = makeSignal();
          const landing = makeSignal();
          const reports = reportedTypes(router);
          await router.stateService.go('home');
          const held = await hold(router, reg, holder, 'a', {}, answer);

          if (progress === 'is held in its onStart') {
            router.transitionService.onStart({ to: 'b' }, async () => {
              await Effect.runPromise(starting.trigger);
              await landing.wait();
            });
          }

          const older = endOfPlainGo(router, 'a');
          await held.started();
          const newer = endOfPlainGo(router, 'b');
          await (progress === 'has landed' ? newer : starting.wait());
          const atAnswer = router.globals.current?.name;

          await held.release();
          const olderEnd = await older;
          await Effect.runPromise(landing.trigger);
          const newerEnd = await newer;
          await tick();

          const report = {
            atAnswer,
            older: olderEnd,
            newer: newerEnd,
            at: router.globals.current?.name,
            reports,
            interrupted: held.isInterrupted(),
          };

          await reg.close();

          return report;
        };

        const [effect, plain] = [
          await run('an Effect hook'),
          await run('a plain hook'),
        ];

        expect(effect).toEqual(plain);
        expect(effect).toEqual({
          ...expected,
          atAnswer: progress === 'has landed' ? 'b' : 'home',
          interrupted: false,
        });
      },
    );
  });
}

for (const [name, createRouter] of hookRouters) {
  describe(`an older go that an onBefore hook holds as a newer navigation runs (${name})`, () => {
    for (const [fate, newerEnd] of fates) {
      it.each(holders)(
        `is not stopped, and lands when its hook lets go: the newer one ${fate}, %s holds`,
        async (holder) => {
          const router = createRouter();
          const reg = openScope();
          await router.stateService.go('home');
          const held = await hold(router, reg, holder, 'a');
          const newer = newerTo(router, fate);

          const older = outcomeOfGo(router, 'a');
          await held.started();
          const { outcome: newerOutcome } = await newer.run();

          await held.release();

          expect(await older).toBe('at a');
          await newer.land();
          expect(await newerOutcome).toBe(newerEnd);
          expect(router.globals.current?.name).toBe('a');
          expect(held.isInterrupted()).toBe(false);

          await reg.close();
        },
      );
    }

    it.each([
      ['passes', Effect.void, 'at a'],
      ['redirects', Effect.succeed(redirect('login')), 'at login'],
      ['refuses', Effect.succeed(abort()), 'TransitionAborted'],
    ] as const)(
      'runs an Effect guard that %s, its turn coming after a newer navigation succeeded',
      async (_, answer, expected) => {
        const router = createRouter();
        const reg = openScope();
        let guards = 0;
        await router.stateService.go('home');

        const earlier = await hold(router, reg, 'a plain hook', 'a', {
          priority: 1,
        });

        await reg.run(
          onBefore(router, { to: 'a' }, () =>
            Effect.suspend(() => {
              guards += 1;

              return answer;
            }),
          ),
        );

        const older = outcomeOfGo(router, 'a');
        await earlier.started();

        expect(await outcomeOfGo(router, 'b')).toBe('at b');
        expect(guards).toBe(0);
        await earlier.release();

        expect(await older).toBe(expected);
        expect(guards).toBe(1);

        await reg.close();
      },
    );

    it.each(holders)(
      'enters the same state twice when it is asked for again, %s holding the first',
      async (holder) => {
        const router = createRouter();
        const reg = openScope();
        let enters = 0;
        await router.stateService.go('home');
        const held = await hold(router, reg, holder, 'a');

        router.transitionService.onSuccess({ to: 'a' }, () => {
          enters += 1;
        });

        const older = outcomeOfGo(router, 'a');
        await held.started();

        expect(await outcomeOfGo(router, 'a')).toBe('at a');
        expect(enters).toBe(1);
        await held.release();

        expect(await older).toBe('at a');
        expect(enters).toBe(2);
        expect(held.isInterrupted()).toBe(false);

        await reg.close();
      },
    );
  });

  describe(`a go to the current state that an onBefore hook holds (${name})`, () => {
    /** The README's recipe: the route the router is at, once it has dealt with `home`. */
    const stay = (router: TestRouter) =>
      go(router, 'home').pipe(
        Effect.catchTag('TransitionSuperseded', () =>
          Effect.sync(() => snapshotRoute(router)),
        ),
        Effect.map((route) => route.current?.name),
      );

    type Newer = 'wins' | 'is in flight' | 'fails' | 'reloads' | 'comes back';

    const fateOf: Record<Newer, Fate> = {
      wins: 'succeeds',
      'is in flight': 'is still in flight as the hook finishes',
      fails: 'fails in its onStart',
      reloads: 'succeeds',
      'comes back': 'succeeds',
    };

    /** What `stay` returns, then where the router ends up: alike for both kinds of hook. */
    const recipe: readonly (readonly [Newer, string, string])[] = [
      ['wins', 'b', 'b'],
      // The router aborts what is in flight for a navigation to where it is.
      ['is in flight', 'home', 'home'],
      ['fails', 'home', 'home'],
      ['reloads', 'home', 'home'],
      ['comes back', 'home', 'home'],
    ];

    for (const [newer, returned, ends] of recipe) {
      it.each(holders)(
        `returns the route the router is at from the stay recipe when the newer navigation ${newer}, %s holding`,
        async (holder) => {
          const router = createRouter();
          const reg = openScope();
          await router.stateService.go('home');
          const held = await hold(router, reg, holder, 'home');

          const other = newerTo(router, fateOf[newer]);

          const staying = Effect.runPromise(stay(router));
          await held.started();

          if (newer === 'reloads') {
            await router.stateService.go('home', undefined, { reload: true });
          } else {
            await other.run();
          }

          if (newer === 'comes back') await router.stateService.go('home');

          await held.release();

          expect(await staying).toBe(returned);
          await other.land();
          await tick();
          expect(router.globals.current?.name).toBe(ends);
          expect(held.isInterrupted()).toBe(false);

          await reg.close();
        },
      );
    }

    it.each(holders)(
      'fails with TransitionSuperseded once the router has moved, %s holding',
      async (holder) => {
        const router = createRouter();
        const reg = openScope();
        await router.stateService.go('home');
        const held = await hold(router, reg, holder, 'home');

        const current = outcomeOfGo(router, 'home');
        await held.started();
        await router.stateService.go('b');
        await held.release();

        expect(await current).toBe('TransitionSuperseded');
        expect(router.globals.current?.name).toBe('b');

        await reg.close();
      },
    );
  });

  describe(`a nested go (${name})`, () => {
    it.each(holders)(
      'lands first, and then the navigation whose onBefore hook ran it: %s',
      async (holder) => {
        const router = createRouter();
        const reg = openScope();
        const nested: string[] = [];
        let runs = 0;
        await router.stateService.go('home');

        if (holder === 'an Effect hook') {
          await reg.run(
            onBefore(router, { to: 'a' }, () =>
              go(router, 'b').pipe(
                Effect.map(() => nested.push(`at b, run ${++runs}`)),
                Effect.ignore,
              ),
            ),
          );
        } else {
          router.transitionService.onBefore({ to: 'a' }, async () => {
            await router.stateService.go('b');
            nested.push(`at b, run ${++runs}`);
          });
        }

        expect(await outcomeOfGo(router, 'a')).toBe('at a');
        expect(nested).toEqual(['at b, run 1']);
        expect(router.globals.current?.name).toBe('a');

        await reg.close();
      },
    );

    it('is interrupted with the Effect onStart hook that ran it, and aborts what it started', async () => {
      const router = createRouter();
      const reg = openScope();
      const nested: string[] = [];
      await router.stateService.go('home');

      await reg.run(
        onStart(router, { to: 'a' }, () =>
          go(router, 'b').pipe(
            Effect.onInterrupt(() =>
              Effect.sync(() => nested.push('interrupted')),
            ),
            Effect.ignore,
          ),
        ),
      );

      expect(await outcomeOfGo(router, 'a')).toBe('TransitionSuperseded');
      await tick();
      expect(nested).toEqual(['interrupted']);
      expect(router.globals.current?.name).toBe('home');

      await reg.close();
    });
  });
}

type Kind = 'an Effect resolve' | 'a plain resolve';

type Wait = 'WAIT' | 'NOWAIT';

type Caller = 'go' | 'stateService.go';

/** A gate a test opens, in place of a timer. */
function makeGate() {
  let open = (): void => {};

  const opened = new Promise<void>((settle) => {
    open = settle;
  });

  return { open, opened };
}

const settle = async (): Promise<void> => {
  for (let turn = 0; turn < 4; turn += 1) await tick();
};

/** A router whose `inbox` loads a `feed` resolve of `kind`, read by a plain `onBefore` guard that runs `fallback` when the read fails. */
async function inboxApp(
  router: TestRouter & ResolveRouter,
  kind: Kind,
  wait: Wait,
  caller: Caller,
  fallback: () => Promise<void> | void,
) {
  const reg = openScope();
  const feed = makeGate();
  const loadFeed = () => feed.opened.then(() => 'feed');
  const seen: string[] = [];

  // A variable, since `TestRouter` leaves `resolve` out of a declaration both cores take it on.
  const declaration = {
    name: 'inbox',
    resolve:
      kind === 'a plain resolve'
        ? [
            {
              token: 'feed',
              deps: [],
              policy: { async: wait },
              resolveFn: loadFeed,
            },
          ]
        : [],
  };

  router.stateRegistry.register(declaration);

  if (kind === 'an Effect resolve') {
    await reg.run(
      resolve(router, 'inbox', 'feed', () => Effect.promise(loadFeed), {
        policy: { async: wait },
      }),
    );
  }

  router.transitionService.onBefore({ to: 'inbox' }, async (transition) => {
    try {
      // SAFETY: a `ResolveRouter`'s transitions carry `injector`.
      const injector = (transition as ResolveTransition).injector();
      seen.push(await injector.getAsync<string>('feed'));
    } catch {
      seen.push('failed');
      await fallback();
    }
  });

  await router.stateService.go('home');
  let inbox: string | number | undefined = 'pending';

  void (
    caller === 'go'
      ? outcomeOfGo(router, 'inbox')
      : outcomeOfPlainGo(router, 'inbox')
  ).then((outcome) => {
    inbox = outcome;
  });
  await settle();

  return {
    feed,
    report: () => ({
      inbox,
      // A copy: closing the Scope cancels an Effect feed still loading, and the guard then falls back.
      seen: [...seen],
      at: router.globals.current?.name,
    }),
    close: reg.close,
  };
}

const cells = (['WAIT', 'NOWAIT'] as const).flatMap((wait) =>
  (['go', 'stateService.go'] as const).map((caller) => ({ wait, caller })),
);

for (const [name, createRouter] of resolveRouters) {
  describe(`a guard reading a feed in a plain onBefore as newer navigations run (${name})`, () => {
    for (const doesLoad of [false, true]) {
      it.each(cells)(
        `ends as with a plain resolve, the feed ${doesLoad ? 'loading later' : 'never answering'} and a cached copy to fall back on: $wait, by $caller`,
        async ({ wait, caller }) => {
          const run = async (kind: Kind) => {
            const router = createRouter();
            const cached = makeGate();
            const lastReady = makeGate();

            const app = await inboxApp(
              router,
              kind,
              wait,
              caller,
              () => cached.opened,
            );

            router.transitionService.onStart(
              { to: 'login' },
              () => lastReady.opened,
            );

            const second = outcomeOfGo(router, 'b');
            await settle();
            const last = outcomeOfGo(router, 'login');
            await settle();
            cached.open();
            await settle();
            lastReady.open();
            await settle();
            const before = app.report().inbox;

            if (doesLoad) app.feed.open();

            await settle();
            const report = { ...app.report(), before };
            await app.close();

            return { ...report, second: await second, last: await last };
          };

          const landed = caller === 'go' ? 'at inbox' : 'resolved';

          const [effect, plain] = [
            await run('an Effect resolve'),
            await run('a plain resolve'),
          ];

          expect(effect).toEqual(plain);
          expect(effect).toEqual({
            inbox: doesLoad ? landed : 'pending',
            before: 'pending',
            seen: doesLoad ? ['feed'] : [],
            at: doesLoad ? 'inbox' : 'login',
            second: 'at b',
            last: 'at login',
          });
        },
      );
    }

    it.each(cells)(
      'leaves a guard waiting on a slow feed alone, so its catch does not run: $wait, by $caller',
      async ({ wait, caller }) => {
        const run = async (kind: Kind) => {
          const router = createRouter();

          const app = await inboxApp(router, kind, wait, caller, () => {
            router.stateService.go('login').catch(() => {});
          });

          const second = await outcomeOfGo(router, 'b');
          await settle();
          const before = app.report().at;
          app.feed.open();
          await settle();
          const report = { ...app.report(), before, second };
          await app.close();

          return report;
        };

        const [effect, plain] = [
          await run('an Effect resolve'),
          await run('a plain resolve'),
        ];

        expect(effect).toEqual(plain);
        expect(effect).toEqual({
          inbox: caller === 'go' ? 'at inbox' : 'resolved',
          seen: ['feed'],
          at: 'inbox',
          before: 'b',
          second: 'at b',
        });
      },
    );
  });
}

/** A router on `inbox`, whose `NOWAIT` feed of `kind` is still loading, with a plain `onBefore` guard on `inbox.message` that is handed the read. */
async function leftInboxApp(
  router: TestRouter & ResolveRouter,
  kind: Kind,
  guard: (read: () => Promise<string>) => Promise<boolean | void>,
  guarded: 'inbox.message' | 'login' = 'inbox.message',
) {
  const reg = openScope();
  const feed = makeGate();
  const loadFeed = () => feed.opened.then(() => 'feed');
  let interrupts = 0;

  // A variable, since `TestRouter` leaves `resolve` out of a declaration both cores take it on.
  const declaration = {
    name: 'inbox',
    resolve:
      kind === 'a plain resolve'
        ? [
            {
              token: 'feed',
              deps: [],
              policy: { async: 'NOWAIT' },
              resolveFn: loadFeed,
            },
          ]
        : [],
  };

  router.stateRegistry.register(declaration);
  router.stateRegistry.register({ name: 'inbox.message' });

  if (kind === 'an Effect resolve') {
    await reg.run(
      resolve(
        router,
        'inbox',
        'feed',
        () =>
          Effect.promise(loadFeed).pipe(
            Effect.onInterrupt(() =>
              Effect.sync(() => {
                interrupts += 1;
              }),
            ),
          ),
        { policy: { async: 'NOWAIT' } },
      ),
    );
  }

  router.transitionService.onBefore({ to: guarded }, (transition) =>
    guard(() =>
      // SAFETY: a `ResolveRouter`'s transitions carry `injector`.
      (transition as ResolveTransition)
        .injector(undefined, guarded === 'login' ? 'from' : 'to')
        .getAsync<string>('feed'),
    ),
  );

  await router.stateService.go('home');
  await router.stateService.go('inbox');
  await settle();

  return { feed, interrupts: () => interrupts, close: reg.close };
}

/** Starts a navigation by `caller`, and reads how it stands. */
function follow(router: TestRouter, to: string, caller: Caller) {
  let outcome: string | number | undefined = 'pending';

  void (
    caller === 'go' ? outcomeOfGo(router, to) : outcomeOfPlainGo(router, to)
  ).then((ended) => {
    outcome = ended;
  });

  return () => outcome;
}

for (const [name, createRouter] of resolveRouters) {
  describe(`a guard reading the still loading NOWAIT feed of the page being left (${name})`, () => {
    it.each(['go', 'stateService.go'] as const)(
      'lands when the feed loads, as with a plain resolve, although a newer navigation left the page: by %s',
      async (caller) => {
        const run = async (kind: Kind) => {
          const router = createRouter();

          const app = await leftInboxApp(router, kind, async (read) => {
            await read();
          });

          const message = follow(router, 'inbox.message', caller);
          await settle();
          const second = await outcomeOfGo(router, 'b');
          await settle();
          const before = message();
          app.feed.open();
          await settle();

          const report = {
            before,
            second,
            message: message(),
            at: router.globals.current?.name,
          };

          await app.close();

          return report;
        };

        const [effect, plain] = [
          await run('an Effect resolve'),
          await run('a plain resolve'),
        ];

        expect(effect).toEqual(plain);
        expect(effect).toEqual({
          before: 'pending',
          second: 'at b',
          message: caller === 'go' ? 'at inbox.message' : 'resolved',
          at: 'inbox.message',
        });
      },
    );

    it.each(['go', 'stateService.go'] as const)(
      "does not run the guard's catch, so a third navigation in flight lands: by %s",
      async (caller) => {
        const run = async (kind: Kind) => {
          const router = createRouter();
          const cached = makeGate();
          const lastReady = makeGate();
          let caught = false;

          const app = await leftInboxApp(router, kind, async (read) => {
            try {
              await read();
            } catch {
              caught = true;
              await cached.opened;
            }
          });

          router.transitionService.onStart(
            { to: 'login' },
            () => lastReady.opened,
          );

          const message = follow(router, 'inbox.message', caller);
          await settle();
          const second = await outcomeOfGo(router, 'b');
          const last = outcomeOfGo(router, 'login');
          await settle();
          cached.open();
          await settle();
          lastReady.open();

          const report = {
            second,
            last: await last,
            message: message(),
            caught,
            at: router.globals.current?.name,
          };

          await app.close();

          return report;
        };

        const [effect, plain] = [
          await run('an Effect resolve'),
          await run('a plain resolve'),
        ];

        expect(effect).toEqual(plain);
        expect(effect).toEqual({
          second: 'at b',
          last: 'at login',
          message: 'pending',
          caught: false,
          at: 'login',
        });
      },
    );

    it('lands a navigation that leaves the page and reads the feed of the page it leaves', async () => {
      const run = async (kind: Kind) => {
        const router = createRouter();

        const app = await leftInboxApp(
          router,
          kind,
          async (read) => {
            await read();
          },
          'login',
        );

        const leaving = follow(router, 'login', 'go');
        await settle();
        const second = await outcomeOfGo(router, 'b');
        await settle();
        const before = leaving();
        app.feed.open();
        await settle();

        const report = {
          before,
          second,
          leaving: leaving(),
          at: router.globals.current?.name,
        };

        await app.close();

        return report;
      };

      const [effect, plain] = [
        await run('an Effect resolve'),
        await run('a plain resolve'),
      ];

      expect(effect).toEqual(plain);
      expect(effect).toEqual({
        before: 'pending',
        second: 'at b',
        leaving: 'at login',
        at: 'login',
      });
    });

    it('keeps the feed for the redirect of a navigation that was reading it', async () => {
      const run = async (kind: Kind) => {
        const router = createRouter();
        const reg = openScope();
        const held = makeGate();
        let isFirst = true;

        const app = await leftInboxApp(router, kind, async (read) => {
          await read();
        });

        await reg.run(
          onBefore(
            router,
            { to: 'inbox.message' },
            () => {
              if (!isFirst) return Effect.void;

              isFirst = false;

              return Effect.as(
                Effect.promise(() => held.opened),
                redirect('inbox.message'),
              );
            },
            { priority: 10 },
          ),
        );

        const message = follow(router, 'inbox.message', 'go');
        await settle();
        const second = await outcomeOfGo(router, 'b');
        held.open();
        await settle();
        const before = message();
        app.feed.open();
        await settle();

        const report = {
          before,
          second,
          message: message(),
          at: router.globals.current?.name,
        };

        await app.close();
        await reg.close();

        return report;
      };

      const [effect, plain] = [
        await run('an Effect resolve'),
        await run('a plain resolve'),
      ];

      expect(effect).toEqual(plain);
      expect(effect).toEqual({
        before: 'pending',
        second: 'at b',
        message: 'at inbox.message',
        at: 'inbox.message',
      });
    });

    it('interrupts the feed once the navigation reading it has ended', async () => {
      const router = createRouter();
      const held = makeGate();

      const app = await leftInboxApp(
        router,
        'an Effect resolve',
        async (read) => {
          read().catch(() => {});
          await held.opened;

          return false;
        },
      );

      const message = outcomeOfGo(router, 'inbox.message');
      await settle();

      expect(await outcomeOfGo(router, 'b')).toBe('at b');
      await settle();
      expect(app.interrupts()).toBe(0);

      held.open();

      expect(await message).toBe('TransitionAborted');
      await settle();
      expect(app.interrupts()).toBe(1);

      await app.close();
    });
  });

  describe(`an Effect guard that redirects to a state sharing a resolve it started (${name})`, () => {
    it.each(['WAIT', 'NOWAIT'] as const)(
      'carries the %s resolve over to the redirect, still loading',
      async (wait) => {
        const router = createRouter();
        const reg = openScope();
        const feed = makeGate();
        const session = makeGate();
        let loads = 0;
        let last: HookTransition | undefined;

        router.stateRegistry.register({ name: 'inbox' });
        router.stateRegistry.register({ name: 'inbox.list' });
        await router.stateService.go('home');

        await reg.run(
          resolve(
            router,
            'inbox',
            'feed',
            () =>
              Effect.promise(() => {
                loads += 1;

                return feed.opened.then(() => 'feed');
              }),
            { policy: { async: wait } },
          ),
        );
        await reg.run(
          onBefore(router, { to: 'inbox' }, (transition) =>
            Effect.promise(async () => {
              // SAFETY: a `ResolveRouter`'s transitions carry `injector`.
              const injector = (transition as ResolveTransition).injector();
              injector.getAsync('feed').catch(() => {});
              await session.opened;
            }).pipe(Effect.as(redirect('inbox.list'))),
          ),
        );
        router.transitionService.onSuccess({}, (transition) => {
          last = transition;
        });

        const outcome = outcomeOfGo(router, 'inbox');
        await settle();
        session.open();
        await settle();
        feed.open();

        expect(await outcome).toBe('at inbox.list');
        // SAFETY: a `ResolveRouter`'s transitions carry `injector`.
        const view = (last as ResolveTransition).injector();
        expect(await view.getAsync('feed')).toBe('feed');
        expect(loads).toBe(1);

        await reg.close();
      },
    );
  });
}
