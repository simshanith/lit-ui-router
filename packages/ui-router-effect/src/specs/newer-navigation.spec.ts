import { describe, expect, it } from 'vitest';
import { Effect } from 'effect';

import {
  abort,
  go,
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
  makeSignal,
  openScope,
  outcomeOfGo,
  outcomeOfPlainGo,
  resolveRouters,
  type TestRouter,
} from './hook-routers.js';
import { tick } from './test-utils.js';

type Holder = 'an Effect hook' | 'a plain hook';

const holders: readonly Holder[] = ['an Effect hook', 'a plain hook'];

type Scope = ReturnType<typeof openScope>;

/** An `onBefore` hook of `holder`'s kind that holds the first navigation to `to` until `gate`, then gives `answer`. */
async function hold(
  router: TestRouter,
  reg: Scope,
  holder: Holder,
  to: string,
  options: { readonly priority?: number } = {},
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
        if (++runs > 1) return;

        await Effect.runPromise(started.trigger);
        await gate.wait();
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
