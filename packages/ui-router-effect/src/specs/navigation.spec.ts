import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  Cause,
  Effect,
  Exit,
  Fiber,
  FiberHandle,
  Layer,
  Logger,
  Schedule,
} from 'effect';
import {
  Rejection as CoreRejection,
  RejectType as CoreRejectType,
  type StateDeclaration as CoreStateDeclaration,
  Transition as CoreTransition,
  type UIRouter as CoreRouter,
} from '@uirouter/core';
import {
  Rejection as RuntimeRejection,
  RejectType as RuntimeRejectType,
  Transition as RuntimeTransition,
  UIRouter as RuntimeRouter,
} from 'ui-router-runtime';
import { memoryLocationPlugin as runtimeMemoryLocationPlugin } from 'ui-router-runtime/location/memory';
import { onInvalidPlugin as runtimeOnInvalidPlugin } from 'ui-router-runtime/on-invalid';
import { urlRulesPlugin as runtimeUrlRulesPlugin } from 'ui-router-runtime/url-rules';

import type {
  RouterParams,
  RouterRejection,
  RouterTransition,
} from '@repo/router-types';
import * as RejectType from '@repo/transition-status/transition-reject-type';

import {
  go,
  type GoError,
  type GoRouter,
  type Redaction,
  type RouteSnapshot,
  TransitionAborted,
  TransitionError,
  TransitionIgnored,
  TransitionInvalid,
  TransitionSuperseded,
} from '../index.js';
import { createTestRouter, testStates, tick } from './test-utils.js';

interface TestState {
  readonly name: string;
  readonly url?: string;
  readonly abstract?: boolean;
}

type AnyRouter = CoreRouter | RuntimeRouter;

type AnyTransition = CoreTransition | RuntimeTransition;

type HookPhase =
  | 'onCreate'
  | 'onBefore'
  | 'onStart'
  | 'onExit'
  | 'onRetain'
  | 'onEnter'
  | 'onFinish';

interface CoreHarness {
  readonly name: string;
  createRouter(extra?: readonly TestState[]): AnyRouter;
  createAbortedRejection(detail?: string): RouterRejection;
  createErrorRejection(detail?: string): RouterRejection;
  isTransition(value: RouterRejection['detail']): value is AnyTransition;
  holdRedirectOnEnter(
    router: AnyRouter,
    entering: string,
    target: string,
    params?: RouterParams,
  ): () => void;
  redirectOnBefore(
    router: AnyRouter,
    fromTo: string,
    target: string,
    params?: RouterParams,
    when?: (transition: AnyTransition) => boolean,
  ): void;
  redirectOnEnter(
    router: AnyRouter,
    fromTo: string,
    target: string,
    params?: RouterParams,
  ): void;
  onInvalidRedirect(
    router: AnyRouter,
    target: string,
    params?: RouterParams,
  ): void;
  onPhase(
    router: AnyRouter,
    phase: HookPhase,
    callback: (transition: AnyTransition) => void,
  ): void;
  delayGo(
    router: AnyRouter,
    targetName: string,
    waitFor: () => Promise<void> | undefined,
  ): () => void;
  rejectType: {
    readonly SUPERSEDED: number;
    readonly ABORTED: number;
    readonly INVALID: number;
    readonly IGNORED: number;
    readonly ERROR: number;
  };
}

const activeRouters: AnyRouter[] = [];

afterEach(() => {
  vi.restoreAllMocks();

  for (const router of activeRouters.splice(0)) {
    router.dispose();
  }
});

const abstractState: TestState = {
  name: 'abstractParent',
  abstract: true,
};

const numState: TestState = { name: 'num', url: '/num/{id:int}' };

const extraRedirectStates: readonly TestState[] = [
  { name: 'c', url: '/c' },
  { name: 'd', url: '/d' },
];

function holdOn(router: AnyRouter, state: string): () => void {
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  router.transitionService.onEnter({ entering: state }, () => held);

  return release;
}

/** Counts the `abort` listeners added to, and left on, any `AbortSignal`. */
function trackAbortListeners() {
  const add = vi.spyOn(AbortSignal.prototype, 'addEventListener');
  const remove = vi.spyOn(AbortSignal.prototype, 'removeEventListener');

  return {
    added: () => add.mock.calls.length,
    left: () => {
      const removed = new Set(
        remove.mock.calls.map(([, listener]) => listener),
      );

      return add.mock.calls.filter(([, listener]) => !removed.has(listener))
        .length;
    },
  };
}

/** Lets hooks that wait on a `tick()` of their own run on: equal timers fire in order, however busy the machine. */
async function settle(): Promise<void> {
  for (let round = 0; round < 6; round += 1) await tick();
}

/** Holds each transition entering `state` on its own, to release in order. */
function gate(router: AnyRouter, state: string) {
  const releases: (() => void)[] = [];

  router.transitionService.onEnter(
    { entering: state },
    () => new Promise<void>((resolve) => void releases.push(resolve)),
  );

  return {
    /** How often the hook has run. */
    runs: () => releases.length,
    release: (run: number) => releases[run - 1]?.(),
  };
}

/** A follower of `a`, left waiting by the interruption of the `go` it follows. */
async function waitOnInterrupted(router: AnyRouter) {
  const hook = gate(router, 'a');
  const owner = Effect.runFork(go(router, 'a'));
  await tick();
  const follower = Effect.runFork(Effect.flip(go(router, 'a')));
  await tick();
  await Effect.runPromise(Fiber.interrupt(owner));

  return { hook, follower };
}

function asTransitionError(error: GoError): TransitionError {
  expect(error).toBeInstanceOf(TransitionError);

  if (!(error instanceof TransitionError)) {
    throw new Error(`Expected TransitionError, got ${error._tag}`);
  }

  return error;
}

function asEngineTransition(
  transition: RouterTransition | undefined,
): AnyTransition | undefined {
  if (
    transition instanceof CoreTransition ||
    transition instanceof RuntimeTransition
  ) {
    return transition;
  }

  return undefined;
}

function asCoreRouter(router: AnyRouter): CoreRouter {
  if (router instanceof RuntimeRouter) {
    throw new Error('Expected @uirouter/core router');
  }

  return router;
}

function asRuntimeRouter(router: AnyRouter): RuntimeRouter {
  if (!(router instanceof RuntimeRouter)) {
    throw new Error('Expected ui-router-runtime router');
  }

  return router;
}

const coreHarness: CoreHarness = {
  name: '@uirouter/core',
  createRouter(extra = []) {
    const declarations: CoreStateDeclaration[] = [
      ...testStates,
      ...extra.map((state) => ({ ...state })),
    ];

    const router = createTestRouter(declarations);

    activeRouters.push(router);
    router.stateService.defaultErrorHandler(() => {});

    return router;
  },
  createAbortedRejection: (detail) => CoreRejection.aborted(detail),
  createErrorRejection: (detail) => CoreRejection.errored(detail),
  isTransition: (value): value is AnyTransition =>
    value instanceof CoreTransition,
  holdRedirectOnEnter(router, entering, target, params) {
    const core = asCoreRouter(router);
    let release!: () => void;

    const held = new Promise<ReturnType<CoreRouter['stateService']['target']>>(
      (resolve) => {
        release = () => resolve(core.stateService.target(target, params));
      },
    );

    core.transitionService.onEnter({ entering }, () => held);

    return release;
  },
  redirectOnBefore(router, fromTo, target, params, when) {
    const core = asCoreRouter(router);
    core.transitionService.onBefore({ to: fromTo }, (transition) =>
      !when || when(transition)
        ? transition.router.stateService.target(target, params)
        : undefined,
    );
  },
  redirectOnEnter(router, fromTo, target, params) {
    const core = asCoreRouter(router);
    core.transitionService.onEnter({ to: fromTo }, (transition) =>
      transition.router.stateService.target(target, params),
    );
  },
  onInvalidRedirect(router, target, params) {
    const core = asCoreRouter(router);
    core.stateService.onInvalid(() => core.stateService.target(target, params));
  },
  onPhase(router, phase, callback) {
    asCoreRouter(router).transitionService[phase]({}, callback);
  },
  delayGo(router, targetName, waitFor) {
    const core = asCoreRouter(router);
    const origGo = core.stateService.go.bind(core.stateService);

    const spy = vi
      .spyOn(core.stateService, 'go')
      .mockImplementation((to, params, options) => {
        const promise = origGo(to, params, options);

        if (to !== targetName) return promise;

        const delayed = promise.then(async (state) => {
          await waitFor();

          return state;
        });

        return Object.assign(delayed, { transition: promise.transition });
      });

    return () => spy.mockRestore();
  },
  rejectType: CoreRejectType,
};

const runtimeHarness: CoreHarness = {
  name: 'ui-router-runtime',
  createRouter(extra = []) {
    const router = new RuntimeRouter();
    activeRouters.push(router);
    router.plugin(runtimeMemoryLocationPlugin);
    router.plugin(runtimeUrlRulesPlugin);
    router.plugin(runtimeOnInvalidPlugin);
    router.stateService.defaultErrorHandler(() => {});

    for (const state of [...testStates, ...extra]) {
      router.stateRegistry.register({ ...state });
    }

    return router;
  },
  createAbortedRejection: (detail) => RuntimeRejection.aborted(detail),
  createErrorRejection: (detail) => RuntimeRejection.errored(detail),
  isTransition: (value): value is AnyTransition =>
    value instanceof RuntimeTransition,
  holdRedirectOnEnter(router, entering, target, params) {
    const runtime = asRuntimeRouter(router);
    let release!: () => void;

    const held = new Promise<
      ReturnType<RuntimeRouter['stateService']['target']>
    >((resolve) => {
      release = () => resolve(runtime.stateService.target(target, params));
    });

    runtime.transitionService.onEnter({ entering }, () => held);

    return release;
  },
  redirectOnBefore(router, fromTo, target, params, when) {
    const runtime = asRuntimeRouter(router);
    runtime.transitionService.onBefore({ to: fromTo }, (transition) =>
      !when || when(transition)
        ? transition.router.stateService.target(target, params)
        : undefined,
    );
  },
  redirectOnEnter(router, fromTo, target, params) {
    const runtime = asRuntimeRouter(router);
    runtime.transitionService.onEnter({ to: fromTo }, (transition) =>
      transition.router.stateService.target(target, params),
    );
  },
  onInvalidRedirect(router, target, params) {
    const runtime = asRuntimeRouter(router);
    runtime.stateService.onInvalid(() =>
      runtime.stateService.target(target, params),
    );
  },
  onPhase(router, phase, callback) {
    asRuntimeRouter(router).transitionService[phase]({}, callback);
  },
  delayGo(router, targetName, waitFor) {
    const runtime = asRuntimeRouter(router);
    const origGo = runtime.stateService.go.bind(runtime.stateService);

    const spy = vi
      .spyOn(runtime.stateService, 'go')
      .mockImplementation((to, params, options) => {
        const promise = origGo(to, params, options);

        if (to !== targetName) return promise;

        const delayed = promise.then(async (state) => {
          await waitFor();

          return state;
        });

        return Object.assign(delayed, { transition: promise.transition });
      });

    return () => spy.mockRestore();
  },
  rejectType: RuntimeRejectType,
};

function isInterruptedOnly(exit: Exit.Exit<unknown, unknown>): boolean {
  if (!Exit.isFailure(exit)) return false;

  // SAFETY: Effect 4 exports `Cause.hasInterruptsOnly`; Effect 3 exports `Cause.isInterruptedOnly`.
  const causeMod = Cause as {
    readonly hasInterruptsOnly?: (cause: Cause.Cause<unknown>) => boolean;
    readonly isInterruptedOnly?: (cause: Cause.Cause<unknown>) => boolean;
  };

  const check = causeMod.hasInterruptsOnly ?? causeMod.isInterruptedOnly;

  if (!check) {
    throw new Error(
      'Neither Cause.hasInterruptsOnly nor Cause.isInterruptedOnly is available',
    );
  }

  return check(exit.cause);
}

/** The line Effect's JSON logger writes for `Effect.logError('x', error)`. */
async function jsonLogLine(error: GoError): Promise<string> {
  let line = '';

  const write = (output: string): void => {
    line = output;
  };

  // SAFETY: Effect 3 spells the JSON logger `jsonLogger`, installed with `Logger.replace`.
  const effect3 = Logger as {
    readonly jsonLogger?: Logger.Logger<unknown, string>;
    readonly defaultLogger?: Logger.Logger<unknown, unknown>;
    readonly replace?: (
      from: Logger.Logger<unknown, unknown> | undefined,
      to: Logger.Logger<unknown, void>,
    ) => Layer.Layer<never>;
  };

  const layer =
    effect3.replace && effect3.jsonLogger
      ? effect3.replace(
          effect3.defaultLogger,
          Logger.map(effect3.jsonLogger, write),
        )
      : Logger.layer([Logger.map(Logger.formatJson, write)]);

  await Effect.runPromise(
    Effect.logError('x', error).pipe(Effect.provide(layer)),
  );

  return line;
}

interface RedirectWindowRun<T> {
  readonly getStarted: () => T | undefined;
  readonly sawRedirectBeforeIgnoreError: () => boolean;
  readonly getGlobalsAtIgnoreError: () => AnyTransition | null | undefined;
}

function triggerInRedirectWindow<T>(
  harness: CoreHarness,
  router: AnyRouter,
  pendingTransition: AnyTransition | undefined,
  releaseRedirect: () => void,
  start: () => T,
): RedirectWindowRun<T> {
  let started: T | undefined;
  let redirectCreated = false;
  let redirectBeforeIgnoreError = false;
  let globalsAtIgnoreError: AnyTransition | null | undefined = undefined;

  // SAFETY: `onCreate` returns its deregistration function, typed only as `Function` in core.
  const deregisterCreate = router.transitionService.onCreate({}, (created) => {
    if (created.redirectedFrom() === pendingTransition) {
      redirectCreated = true;
      deregisterCreate();
    }
  }) as () => void;

  router.transitionService.onError({ to: 'b' }, (transition) => {
    if (transition === pendingTransition) {
      expect(router.globals.transition).toBe(pendingTransition);
      started = start();
    } else if (
      Number(transition.error()?.type) === harness.rejectType.IGNORED
    ) {
      redirectBeforeIgnoreError = redirectCreated;
      globalsAtIgnoreError = router.globals.transition;
    }
  });

  releaseRedirect();

  return {
    getStarted: () => started,
    sawRedirectBeforeIgnoreError: () => redirectBeforeIgnoreError,
    getGlobalsAtIgnoreError: () => globalsAtIgnoreError,
  };
}

describe.each([coreHarness, runtimeHarness])('go on $name', (harness) => {
  it('is lazy and starts one navigation per run', async () => {
    const router = harness.createRouter();
    let starts = 0;
    router.transitionService.onStart({}, () => {
      starts += 1;
    });

    const effect = go(router, 'a');
    await tick();
    expect(starts).toBe(0);
    expect(router.globals.current.name).toBe('');

    const first = await Effect.runPromise(effect);
    expect(starts).toBe(1);
    expect(first.current?.name).toBe('a');

    await router.stateService.go('b', { id: '1' });
    const second = await Effect.runPromise(effect);
    expect(starts).toBe(3);
    expect(second.current?.name).toBe('a');
    expect(second.transition).not.toBe(first.transition);
  });

  it('succeeds with the settled route snapshot and params and cleans up its onCreate hook', async () => {
    const router = harness.createRouter();
    const hooksBefore = router.transitionService.getHooks('onCreate').length;

    const snapshot = await Effect.runPromise(go(router, 'b', { id: '42' }));

    expect(snapshot.current?.name).toBe('b');
    expect(snapshot.params.id).toBe('42');
    expect(snapshot.transition?.to().name).toBe('b');
    expect(snapshot.includes('b', { id: '42' })).toBe(true);
    expect(snapshot.includes('a')).toBe(false);
    expect(router.transitionService.getHooks('onCreate').length).toBe(
      hooksBefore,
    );
  });

  it('captures the settled snapshot even when a second navigation starts inside onSuccess', async () => {
    const router = harness.createRouter();
    let secondPromise: Promise<void> | undefined;

    router.transitionService.onSuccess({ to: 'a' }, () => {
      secondPromise = router.stateService
        .go('b', { id: '7' })
        .then(() => undefined);
    });

    const restore = harness.delayGo(router, 'a', () => secondPromise);

    try {
      const first = await Effect.runPromise(go(router, 'a'));

      expect(router.globals.current.name).toBe('b');
      expect(router.globals.params.id).toBe('7');
      expect(first.current?.name).toBe('a');
      expect(first.params.id).toBeUndefined();
      expect(first.transition?.to().name).toBe('a');
      expect(first.includes('a')).toBe(true);
      expect(first.includes('b')).toBe(false);
    } finally {
      restore();
    }
  });

  it('follows redirects and succeeds with the redirected transition snapshot', async () => {
    const router = harness.createRouter();
    harness.redirectOnBefore(router, 'a', 'b', { id: '9' });
    harness.redirectOnBefore(
      router,
      'b',
      'b.child',
      { id: '9' },
      (transition) => transition.params().id === '9',
    );

    const hooksBefore = router.transitionService.getHooks('onCreate').length;
    const snapshot = await Effect.runPromise(go(router, 'a'));

    expect(snapshot.current?.name).toBe('b.child');
    expect(snapshot.params.id).toBe('9');
    expect(snapshot.transition?.to().name).toBe('b.child');
    expect(
      asEngineTransition(snapshot.transition)?.redirectedFrom()?.to().name,
    ).toBe('b');
    expect(snapshot.includes('b', { id: '9' })).toBe(true);
    expect(router.transitionService.getHooks('onCreate').length).toBe(
      hooksBefore,
    );
  });

  it('follows an onInvalid redirect and succeeds with the target snapshot', async () => {
    const router = harness.createRouter();
    harness.onInvalidRedirect(router, 'a');
    const hooksBefore = router.transitionService.getHooks('onCreate').length;

    const snapshot = await Effect.runPromise(go(router, 'missing'));

    expect(snapshot.current?.name).toBe('a');
    expect(snapshot.transition?.to().name).toBe('a');
    expect(router.transitionService.getHooks('onCreate').length).toBe(
      hooksBefore,
    );
  });

  it('succeeds with the current settled snapshot when ignored as same state and params', async () => {
    const router = harness.createRouter();
    const initial = await Effect.runPromise(go(router, 'b', { id: '5' }));

    const repeated = await Effect.runPromise(go(router, 'b', { id: '5' }));

    expect(repeated.current?.name).toBe('b');
    expect(repeated.params.id).toBe('5');
    expect(repeated.transition).toBe(initial.transition);
  });

  it('succeeds immediately with the current snapshot for SameAsCurrent while another transition is pending', async () => {
    const router = harness.createRouter();
    await router.stateService.go('a');
    const releaseB = holdOn(router, 'b');

    const pendingPromise = router.stateService.go('b', { id: '1' });
    await tick();

    const current = await Effect.runPromise(go(router, 'a'));
    expect(current.current?.name).toBe('a');
    expect(pendingPromise.transition?._aborted).toBe(true);

    releaseB();
    await pendingPromise.catch(() => undefined);
  });

  it('follows a same-as-pending transition and succeeds with its settled snapshot', async () => {
    const router = harness.createRouter();
    await router.stateService.go('a');
    const releaseB = holdOn(router, 'b');
    const hooksBefore = router.transitionService.getHooks('onCreate').length;

    const pendingPromise = router.stateService.go('b', { id: '3' });
    await tick();

    let settled = false;

    const fiber = Effect.runFork(
      go(router, 'b', { id: '3' }).pipe(
        Effect.tap(() => Effect.sync(() => (settled = true))),
      ),
    );

    await tick();
    expect(settled).toBe(false);

    releaseB();
    const snapshot = await Effect.runPromise(Fiber.join(fiber));
    await pendingPromise;

    expect(snapshot.current?.name).toBe('b');
    expect(snapshot.params.id).toBe('3');
    expect(snapshot.transition).toBe(pendingPromise.transition);
    expect(router.transitionService.getHooks('onCreate').length).toBe(
      hooksBefore,
    );
  });

  it('follows a same-as-pending transition through a redirect', async () => {
    const router = harness.createRouter();
    await router.stateService.go('a');
    let releaseStart!: () => void;
    const heldStart = new Promise<void>((resolve) => (releaseStart = resolve));
    router.transitionService.onStart({ to: 'b' }, () => heldStart);
    harness.redirectOnEnter(router, 'b', 'b.child', { id: '8' });
    const hooksBefore = router.transitionService.getHooks('onCreate').length;

    const pendingPromise = router.stateService.go('b', { id: '8' });
    await tick();

    const fiber = Effect.runFork(go(router, 'b', { id: '8' }));
    await tick();

    releaseStart();
    const snapshot = await Effect.runPromise(Fiber.join(fiber));
    await pendingPromise;

    expect(snapshot.current?.name).toBe('b.child');
    expect(snapshot.params.id).toBe('8');
    expect(asEngineTransition(snapshot.transition)?.redirectedFrom()).toBe(
      pendingPromise.transition,
    );
    expect(router.transitionService.getHooks('onCreate').length).toBe(
      hooksBefore,
    );

    // Redirecting back to the already-active state settles with the current snapshot, matching an owned transition.
    const routerBack = harness.createRouter();
    await routerBack.stateService.go('a');
    const releaseBack = harness.holdRedirectOnEnter(routerBack, 'b', 'a');

    const pendingBack = routerBack.stateService.go('b', { id: '2' });
    await tick();

    const backFiber = Effect.runFork(go(routerBack, 'b', { id: '2' }));
    await tick();

    releaseBack();
    const backSnapshot = await Effect.runPromise(Fiber.join(backFiber));
    await pendingBack;

    expect(backSnapshot.current?.name).toBe('a');
    expect(routerBack.globals.current.name).toBe('a');
  });

  it('fails with the redirected transition error when a followed same-as-pending transition redirects and fails', async () => {
    const router = harness.createRouter(extraRedirectStates);
    await router.stateService.go('a');
    const releaseRedirect = harness.holdRedirectOnEnter(router, 'b', 'c');
    const redirectBoom = new Error('followed redirect boom');
    router.transitionService.onEnter({ entering: 'c' }, () => {
      throw redirectBoom;
    });
    const hooksBefore = router.transitionService.getHooks('onCreate').length;

    const pendingPromise = router.stateService.go('b', { id: '8' });
    await tick();

    const fiber = Effect.runFork(Effect.flip(go(router, 'b', { id: '8' })));
    await tick();

    releaseRedirect();
    const error = asTransitionError(await Effect.runPromise(Fiber.join(fiber)));
    await pendingPromise.catch(() => undefined);

    expect(error._tag).toBe('TransitionError');
    expect(error.rejection.type).toBe(harness.rejectType.ERROR);
    expect(error.rejection.detail).toBe(redirectBoom);
    expect(error.cause).toBe(redirectBoom);
    expect(error.message).toBe('followed redirect boom');
    expect(router.globals.current.name).toBe('a');
    expect(router.transitionService.getHooks('onCreate').length).toBe(
      hooksBefore,
    );
  });

  it('fails with TransitionError when a followed same-as-pending redirect loop exceeds the redirect limit', async () => {
    // Owner started by go(): follower surfaces the same TransitionError the owner receives.
    const router = harness.createRouter(extraRedirectStates);
    await router.stateService.go('a');
    let releaseStart!: () => void;
    const heldStart = new Promise<void>((resolve) => (releaseStart = resolve));
    let held = false;
    router.transitionService.onStart({ to: 'b' }, () => {
      if (held) return undefined;
      held = true;

      return heldStart;
    });
    harness.redirectOnEnter(router, 'b', 'c');
    harness.redirectOnEnter(router, 'c', 'b', { id: '8' });
    const hooksBefore = router.transitionService.getHooks('onCreate').length;

    const ownerFiber = Effect.runFork(
      Effect.flip(go(router, 'b', { id: '8' })),
    );

    await tick();

    const followerFiber = Effect.runFork(
      Effect.flip(go(router, 'b', { id: '8' })),
    );

    await tick();

    releaseStart();

    const [ownerErr, followerErr] = await Promise.all([
      Effect.runPromise(Fiber.join(ownerFiber)).then(asTransitionError),
      Effect.runPromise(Fiber.join(followerFiber)).then(asTransitionError),
    ]);

    expect(ownerErr._tag).toBe('TransitionError');
    expect(ownerErr.rejection.type).toBe(harness.rejectType.ERROR);
    expect(ownerErr.message).toContain(
      'Too many consecutive Transition redirects',
    );
    expect(followerErr._tag).toBe('TransitionError');
    expect(followerErr.rejection.type).toBe(harness.rejectType.ERROR);
    expect(followerErr.cause).toBe(ownerErr.cause);
    expect(followerErr.message).toBe(ownerErr.message);
    expect(router.globals.current.name).toBe('a');
    expect(router.transitionService.getHooks('onCreate').length).toBe(
      hooksBefore,
    );

    // Owner started directly via router.stateService.go(): follower still fails with TransitionError carrying the redirected rejection.
    const rawRouter = harness.createRouter(extraRedirectStates);
    await rawRouter.stateService.go('a');
    let releaseRawStart!: () => void;

    const heldRawStart = new Promise<void>(
      (resolve) => (releaseRawStart = resolve),
    );

    let heldRaw = false;
    rawRouter.transitionService.onStart({ to: 'b' }, () => {
      if (heldRaw) return undefined;
      heldRaw = true;

      return heldRawStart;
    });
    harness.redirectOnEnter(rawRouter, 'b', 'c');
    harness.redirectOnEnter(rawRouter, 'c', 'b', { id: '8' });

    const rawHooksBefore =
      rawRouter.transitionService.getHooks('onCreate').length;

    const rawPending = rawRouter.stateService.go('b', { id: '8' });
    await tick();

    const rawFollowerFiber = Effect.runFork(
      Effect.flip(go(rawRouter, 'b', { id: '8' })),
    );

    await tick();

    releaseRawStart();

    const rawFollowerErr = asTransitionError(
      await Effect.runPromise(Fiber.join(rawFollowerFiber)),
    );

    await rawPending.catch(() => undefined);

    expect(rawFollowerErr._tag).toBe('TransitionError');
    expect(rawFollowerErr.rejection.type).toBe(harness.rejectType.SUPERSEDED);
    expect(rawFollowerErr.rejection.redirected).toBe(true);
    expect(rawFollowerErr.message).toBe(
      'The transition redirected, but the router could not create the redirect transition',
    );
    expect(rawRouter.globals.current.name).toBe('a');
    expect(rawRouter.transitionService.getHooks('onCreate').length).toBe(
      rawHooksBefore,
    );
  });

  it('leaves a followed same-as-pending redirect chain unaborted when the fiber is interrupted', async () => {
    const router = harness.createRouter(extraRedirectStates);
    await router.stateService.go('a');
    const releaseRedirect = harness.holdRedirectOnEnter(router, 'b', 'c');
    const releaseC = holdOn(router, 'c');
    const hooksBefore = router.transitionService.getHooks('onCreate').length;

    let redirectedC: AnyTransition | undefined;
    router.transitionService.onStart({ to: 'c' }, (transition) => {
      redirectedC = transition;
    });

    const pendingPromise = router.stateService.go('b', { id: '8' });
    await tick();

    const fiber = Effect.runFork(go(router, 'b', { id: '8' }));
    await tick();

    releaseRedirect();
    await tick();
    expect(redirectedC?.to().name).toBe('c');

    await Effect.runPromise(Fiber.interrupt(fiber));
    const exit = await Effect.runPromiseExit(Fiber.join(fiber));
    expect(isInterruptedOnly(exit)).toBe(true);
    expect(redirectedC?._aborted).toBeFalsy();
    expect(router.transitionService.getHooks('onCreate').length).toBe(
      hooksBefore,
    );

    releaseC();
    await pendingPromise;
    expect(router.globals.current.name).toBe('c');
  });

  it('fails with the matching tagged error when a followed same-as-pending transition errors, aborts, or is superseded', async () => {
    const router = harness.createRouter();
    await router.stateService.go('a');
    let rejectEnter!: (reason: Error) => void;

    const heldEnter = new Promise<void>((_resolve, reject) => {
      rejectEnter = reject;
    });

    router.transitionService.onEnter({ entering: 'b' }, () => heldEnter);
    const hooksBefore = router.transitionService.getHooks('onCreate').length;

    const pendingPromise = router.stateService.go('b', { id: '1' });
    await tick();

    const fiber = Effect.runFork(Effect.flip(go(router, 'b', { id: '1' })));
    await tick();

    const pendingBoom = new Error('pending boom');
    rejectEnter(pendingBoom);
    const error = asTransitionError(await Effect.runPromise(Fiber.join(fiber)));
    await pendingPromise.catch(() => undefined);

    expect(error._tag).toBe('TransitionError');
    expect(error.rejection.type).toBe(harness.rejectType.ERROR);
    expect(error.rejection.detail).toBe(pendingBoom);
    expect(error.cause).toBe(pendingBoom);
    expect(error.message).toBe('pending boom');
    expect(router.transitionService.getHooks('onCreate').length).toBe(
      hooksBefore,
    );

    const router2 = harness.createRouter();
    await router2.stateService.go('a');
    const hooksBefore2 = router2.transitionService.getHooks('onCreate').length;
    const releaseChild = holdOn(router2, 'b.child');
    const pendingChild = router2.stateService.go('b.child', { id: '1' });
    await tick();

    const supersededFiber = Effect.runFork(
      Effect.flip(go(router2, 'b.child', { id: '1' })),
    );

    await tick();

    const superseding = router2.stateService.go('b', { id: '2' });
    releaseChild();
    const supersededErr = await Effect.runPromise(Fiber.join(supersededFiber));
    await pendingChild.catch(() => undefined);
    await superseding;

    expect(supersededErr).toBeInstanceOf(TransitionSuperseded);
    expect(supersededErr._tag).toBe('TransitionSuperseded');
    expect(supersededErr.rejection.type).toBe(harness.rejectType.SUPERSEDED);
    expect(router2.transitionService.getHooks('onCreate').length).toBe(
      hooksBefore2,
    );

    const router3 = harness.createRouter();
    await router3.stateService.go('a');
    const releaseAbort = holdOn(router3, 'b');
    const pendingAbort = router3.stateService.go('b', { id: '5' });
    await tick();

    const abortFiber = Effect.runFork(
      Effect.flip(go(router3, 'b', { id: '5' })),
    );

    await tick();
    pendingAbort.transition?.abort();
    releaseAbort();
    const abortedErr = await Effect.runPromise(Fiber.join(abortFiber));
    await pendingAbort.catch(() => undefined);

    expect(abortedErr).toBeInstanceOf(TransitionAborted);
    expect(abortedErr._tag).toBe('TransitionAborted');
    expect(abortedErr.rejection.type).toBe(harness.rejectType.ABORTED);
  });

  it('leaves a followed same-as-pending transition unaborted when the fiber is interrupted', async () => {
    const router = harness.createRouter();
    await router.stateService.go('a');
    const releaseB = holdOn(router, 'b');
    const hooksBefore = router.transitionService.getHooks('onCreate').length;

    const pendingPromise = router.stateService.go('b', { id: '4' });
    await tick();

    const fiber = Effect.runFork(go(router, 'b', { id: '4' }));
    await tick();

    await Effect.runPromise(Fiber.interrupt(fiber));
    const exit = await Effect.runPromiseExit(Fiber.join(fiber));
    expect(isInterruptedOnly(exit)).toBe(true);
    expect(pendingPromise.transition?._aborted).toBeFalsy();
    expect(router.transitionService.getHooks('onCreate').length).toBe(
      hooksBefore,
    );

    releaseB();
    await pendingPromise;
    expect(router.globals.current.name).toBe('b');
    expect(router.globals.params.id).toBe('4');
  });

  it('follows a same-as-pending transition that fails or aborts before the ignore onError runs', async () => {
    const router = harness.createRouter();
    await router.stateService.go('a');
    let rejectEnter!: (reason: Error) => void;

    const heldEnter = new Promise<void>((_resolve, reject) => {
      rejectEnter = reject;
    });

    router.transitionService.onEnter({ entering: 'b' }, () => heldEnter);
    const pendingPromise = router.stateService.go('b', { id: '1' });
    await tick();

    let globalsAtIgnoredError: AnyTransition | null | undefined = undefined;
    let goPromise: Promise<GoError> | undefined;

    router.transitionService.onError({ to: 'b' }, (transition) => {
      if (transition === pendingPromise.transition) {
        // Pending just rejected its deferred (queuing globals.transition = null) while still active.
        expect(router.globals.transition).toBe(pendingPromise.transition);
        goPromise = Effect.runPromise(
          Effect.flip(go(router, 'b', { id: '1' })),
        );
      } else {
        globalsAtIgnoredError = router.globals.transition;
      }
    });

    const windowBoom = new Error('settled in window');
    rejectEnter(windowBoom);
    await pendingPromise.catch(() => undefined);

    if (!goPromise) throw new Error('Expected go() to start during onError');

    const error = asTransitionError(await goPromise);

    expect(globalsAtIgnoredError).toBeNull();
    expect(error._tag).toBe('TransitionError');
    expect(error.rejection.detail).toBe(windowBoom);
    expect(error.cause).toBe(windowBoom);
    expect(error.message).toBe('settled in window');
    expect(router.globals.current.name).toBe('a');

    // Aborted inside the same window also fails with TransitionAborted rather than false success.
    const router2 = harness.createRouter();
    await router2.stateService.go('a');
    let abortEnter!: () => void;

    const heldAbort = new Promise<boolean>((resolve) => {
      abortEnter = () => resolve(false);
    });

    router2.transitionService.onEnter({ entering: 'b' }, () => heldAbort);
    const pendingAbort = router2.stateService.go('b', { id: '2' });
    await tick();

    let globalsAtAbortError: AnyTransition | null | undefined = undefined;
    let abortGoPromise: Promise<GoError> | undefined;

    router2.transitionService.onError({ to: 'b' }, (transition) => {
      if (transition === pendingAbort.transition) {
        expect(router2.globals.transition).toBe(pendingAbort.transition);
        abortGoPromise = Effect.runPromise(
          Effect.flip(go(router2, 'b', { id: '2' })),
        );
      } else {
        globalsAtAbortError = router2.globals.transition;
      }
    });

    abortEnter();
    await pendingAbort.catch(() => undefined);

    if (!abortGoPromise) {
      throw new Error('Expected go() to start during abort onError');
    }

    const abortedErr = await abortGoPromise;

    expect(globalsAtAbortError).toBeNull();
    expect(abortedErr).toBeInstanceOf(TransitionAborted);
    expect(abortedErr._tag).toBe('TransitionAborted');
    expect(abortedErr.rejection.type).toBe(harness.rejectType.ABORTED);
    expect(router2.globals.current.name).toBe('a');
  });

  it('follows a same-as-pending transition that redirects before the ignore onError runs', async () => {
    // Single redirect in window: P (b) -> P' (c).
    const router = harness.createRouter(extraRedirectStates);
    await router.stateService.go('a');
    const releaseToC = harness.holdRedirectOnEnter(router, 'b', 'c');
    const hooksBefore = router.transitionService.getHooks('onCreate').length;

    const pendingPromise = router.stateService.go('b', { id: '1' });
    await tick();

    const run = triggerInRedirectWindow(
      harness,
      router,
      pendingPromise.transition,
      releaseToC,
      () => Effect.runPromise(go(router, 'b', { id: '1' })),
    );

    await pendingPromise;
    const goPromise = run.getStarted();

    if (!goPromise) {
      throw new Error('Expected go() to start in the redirect window');
    }

    const snapshot = await goPromise;

    expect(run.sawRedirectBeforeIgnoreError()).toBe(true);
    expect(run.getGlobalsAtIgnoreError()).not.toBe(pendingPromise.transition);
    expect(router.globals.current.name).toBe('c');
    expect(snapshot.current?.name).toBe('c');
    expect(snapshot.transition?.to().name).toBe('c');
    expect(asEngineTransition(snapshot.transition)?.redirectedFrom()).toBe(
      pendingPromise.transition,
    );
    expect(router.transitionService.getHooks('onCreate').length).toBe(
      hooksBefore,
    );

    // Chained redirect in window: P (b) -> P' (c) -> P'' (d).
    const routerChain = harness.createRouter(extraRedirectStates);
    await routerChain.stateService.go('a');
    const releaseChain = harness.holdRedirectOnEnter(routerChain, 'b', 'c');
    harness.redirectOnBefore(routerChain, 'c', 'd');

    const hooksBeforeChain =
      routerChain.transitionService.getHooks('onCreate').length;

    const pendingChain = routerChain.stateService.go('b', { id: '1' });
    await tick();

    const chainRun = triggerInRedirectWindow(
      harness,
      routerChain,
      pendingChain.transition,
      releaseChain,
      () => Effect.runPromise(go(routerChain, 'b', { id: '1' })),
    );

    await pendingChain;
    const chainGo = chainRun.getStarted();

    if (!chainGo) {
      throw new Error('Expected go() to start in the chained redirect window');
    }

    const chainSnapshot = await chainGo;

    expect(chainRun.sawRedirectBeforeIgnoreError()).toBe(true);
    expect(chainSnapshot.current?.name).toBe('d');
    expect(chainSnapshot.transition?.to().name).toBe('d');
    expect(
      asEngineTransition(chainSnapshot.transition)?.redirectedFrom()?.to().name,
    ).toBe('c');
    expect(routerChain.transitionService.getHooks('onCreate').length).toBe(
      hooksBeforeChain,
    );
  });

  it('fails with the redirected transition error when a followed same-as-pending transition redirects in the ignore window and fails', async () => {
    const routerFail = harness.createRouter(extraRedirectStates);
    await routerFail.stateService.go('a');
    const releaseFail = harness.holdRedirectOnEnter(routerFail, 'b', 'c');
    const targetBoom = new Error('redirect target boom');
    routerFail.transitionService.onEnter({ entering: 'c' }, () => {
      throw targetBoom;
    });

    const hooksBefore =
      routerFail.transitionService.getHooks('onCreate').length;

    const pendingFail = routerFail.stateService.go('b', { id: '1' });
    await tick();

    const failRun = triggerInRedirectWindow(
      harness,
      routerFail,
      pendingFail.transition,
      releaseFail,
      () => Effect.runPromise(Effect.flip(go(routerFail, 'b', { id: '1' }))),
    );

    await pendingFail.catch(() => undefined);
    const failGo = failRun.getStarted();

    if (!failGo) {
      throw new Error('Expected go() to start in the failing redirect window');
    }

    const failErr = asTransitionError(await failGo);

    expect(failRun.sawRedirectBeforeIgnoreError()).toBe(true);
    expect(failErr._tag).toBe('TransitionError');
    expect(failErr.rejection.type).toBe(harness.rejectType.ERROR);
    expect(failErr.rejection.detail).toBe(targetBoom);
    expect(failErr.cause).toBe(targetBoom);
    expect(failErr.message).toBe('redirect target boom');
    expect(routerFail.globals.current.name).toBe('a');
    expect(routerFail.transitionService.getHooks('onCreate').length).toBe(
      hooksBefore,
    );
  });

  it('leaves a followed redirect created before the ignore onError unaborted when the fiber is interrupted', async () => {
    const routerInterrupt = harness.createRouter(extraRedirectStates);
    await routerInterrupt.stateService.go('a');

    const releaseToHeldC = harness.holdRedirectOnEnter(
      routerInterrupt,
      'b',
      'c',
    );

    const releaseC = holdOn(routerInterrupt, 'c');

    const hooksBefore =
      routerInterrupt.transitionService.getHooks('onCreate').length;

    let redirectedC: AnyTransition | undefined;
    routerInterrupt.transitionService.onStart({ to: 'c' }, (transition) => {
      redirectedC = transition;
    });

    const pendingInterrupt = routerInterrupt.stateService.go('b', { id: '1' });
    await tick();

    const interruptRun = triggerInRedirectWindow(
      harness,
      routerInterrupt,
      pendingInterrupt.transition,
      releaseToHeldC,
      () => Effect.runFork(go(routerInterrupt, 'b', { id: '1' })),
    );

    await tick();
    const fiber = interruptRun.getStarted();

    if (!fiber) {
      throw new Error('Expected go() fiber to start in the redirect window');
    }

    expect(interruptRun.sawRedirectBeforeIgnoreError()).toBe(true);
    expect(redirectedC?.to().name).toBe('c');

    await Effect.runPromise(Fiber.interrupt(fiber));
    const exit = await Effect.runPromiseExit(Fiber.join(fiber));
    expect(isInterruptedOnly(exit)).toBe(true);
    expect(redirectedC?._aborted).toBeFalsy();
    expect(routerInterrupt.transitionService.getHooks('onCreate').length).toBe(
      hooksBefore,
    );

    releaseC();
    await pendingInterrupt;
    expect(routerInterrupt.globals.current.name).toBe('c');
  });

  it('ignores an unrelated transition created between a followed redirect and the ignore onError', async () => {
    const router = harness.createRouter(extraRedirectStates);
    await router.stateService.go('a');
    const releaseToC = harness.holdRedirectOnEnter(router, 'b', 'c');
    // Abort the unrelated transition in onBefore so it fires onCreate without superseding the redirect.
    router.transitionService.onBefore({ to: 'd' }, () => false);
    const hooksBefore = router.transitionService.getHooks('onCreate').length;

    const pendingPromise = router.stateService.go('b', { id: '1' });
    await tick();

    let goPromise: Promise<RouteSnapshot> | undefined;
    let redirectTransition: AnyTransition | undefined;
    let unrelatedTransition: AnyTransition | undefined;
    let unrelatedPromise: Promise<unknown> | undefined;
    let sawUnrelatedAfterRedirectBeforeIgnoreError = false;

    router.transitionService.onError({ to: 'b' }, (transition) => {
      if (transition === pendingPromise.transition) {
        expect(router.globals.transition).toBe(pendingPromise.transition);
        goPromise = Effect.runPromise(go(router, 'b', { id: '1' }));

        // SAFETY: `onCreate` returns its deregistration function, typed only as `Function` in core.
        const deregisterAfterRedirect = router.transitionService.onCreate(
          {},
          (created) => {
            if (created.redirectedFrom() === pendingPromise.transition) {
              redirectTransition = created;
              deregisterAfterRedirect();
              const unrelated = router.stateService.go('d');
              unrelatedTransition = unrelated.transition;
              unrelatedPromise = unrelated.catch(() => undefined);
            }
          },
        ) as () => void;
      } else if (
        Number(transition.error()?.type) === harness.rejectType.IGNORED
      ) {
        sawUnrelatedAfterRedirectBeforeIgnoreError = Boolean(
          redirectTransition && unrelatedTransition,
        );
      }
    });

    releaseToC();
    await pendingPromise;
    await unrelatedPromise;

    if (!goPromise) {
      throw new Error('Expected go() to start in the redirect window');
    }

    const snapshot = await goPromise;

    expect(sawUnrelatedAfterRedirectBeforeIgnoreError).toBe(true);
    expect(redirectTransition?.to().name).toBe('c');
    expect(unrelatedTransition?.to().name).toBe('d');
    expect(unrelatedTransition?.redirectedFrom()).toBeNull();
    expect(router.globals.current.name).toBe('c');
    expect(snapshot.current?.name).toBe('c');
    expect(snapshot.transition).toBe(redirectTransition);
    expect(router.transitionService.getHooks('onCreate').length).toBe(
      hooksBefore,
    );
  });

  it('fails with TransitionSuperseded when a followed redirect is superseded before the ignore onError runs', async () => {
    const router = harness.createRouter(extraRedirectStates);
    await router.stateService.go('a');
    const releaseToC = harness.holdRedirectOnEnter(router, 'b', 'c');
    const releaseD = holdOn(router, 'd');
    const hooksBefore = router.transitionService.getHooks('onCreate').length;

    const pendingPromise = router.stateService.go('b', { id: '1' });
    await tick();

    let redirectTransition: AnyTransition | undefined;
    let supersedingTransition: AnyTransition | undefined;
    let supersedingPromise: Promise<unknown> | undefined;
    let sawRedirectBeforeIgnoreError = false;
    let sawSupersedingBeforeIgnoreError = false;
    let globalsAtIgnoreError: AnyTransition | null | undefined = undefined;
    let goPromise: Promise<GoError> | undefined;

    router.transitionService.onStart({ to: 'c' }, (transition) => {
      if (transition.redirectedFrom() === pendingPromise.transition) {
        redirectTransition = transition;
        const superseding = router.stateService.go('d');
        supersedingTransition = superseding.transition;
        supersedingPromise = superseding;
      }
    });

    router.transitionService.onError({ to: 'b' }, (transition) => {
      if (transition === pendingPromise.transition) {
        expect(router.globals.transition).toBe(pendingPromise.transition);
        goPromise = Effect.runPromise(
          Effect.flip(go(router, 'b', { id: '1' })),
        );
      } else if (
        Number(transition.error()?.type) === harness.rejectType.IGNORED
      ) {
        sawRedirectBeforeIgnoreError = Boolean(redirectTransition);
        sawSupersedingBeforeIgnoreError = Boolean(supersedingTransition);
        globalsAtIgnoreError = router.globals.transition;
      }
    });

    releaseToC();
    await pendingPromise.catch(() => undefined);
    releaseD();
    await supersedingPromise;

    if (!goPromise) {
      throw new Error('Expected go() to start in the redirect window');
    }

    const error = await goPromise;

    expect(sawRedirectBeforeIgnoreError).toBe(true);
    expect(sawSupersedingBeforeIgnoreError).toBe(true);
    expect(globalsAtIgnoreError).toBe(supersedingTransition);
    expect(error).toBeInstanceOf(TransitionSuperseded);
    expect(error._tag).toBe('TransitionSuperseded');
    expect(error.rejection.type).toBe(harness.rejectType.SUPERSEDED);
    expect(error.rejection.detail).toBe(supersedingTransition);
    expect(router.globals.current.name).toBe('d');
    expect(router.transitionService.getHooks('onCreate').length).toBe(
      hooksBefore,
    );
  });

  it('fails with TransitionSuperseded when superseded by a later navigation', async () => {
    const router = harness.createRouter();
    const releaseA = holdOn(router, 'a');

    const firstFiber = Effect.runFork(Effect.flip(go(router, 'a')));
    await tick();

    const secondPromise = router.stateService.go('b', { id: '1' });
    releaseA();

    const error = await Effect.runPromise(Fiber.join(firstFiber));
    await secondPromise;

    expect(error).toBeInstanceOf(TransitionSuperseded);
    expect(error).toBeInstanceOf(Error);
    expect(error._tag).toBe('TransitionSuperseded');
    expect(error.rejection.type).toBe(harness.rejectType.SUPERSEDED);
    expect(harness.isTransition(error.rejection.detail)).toBe(true);

    if (harness.isTransition(error.rejection.detail)) {
      expect(error.rejection.detail.to().name).toBe('b');
    }

    expect(error.message).toBe(error.rejection.message);
  });

  it('fails with TransitionAborted when a hook returns false and cleans up its onCreate hook', async () => {
    const router = harness.createRouter();
    const releaseB = holdOn(router, 'b');
    router.transitionService.onBefore({ to: 'a' }, () => false);
    const hooksBefore = router.transitionService.getHooks('onCreate').length;

    const abortedExit = await Effect.runPromiseExit(go(router, 'a'));
    expect(Exit.isFailure(abortedExit)).toBe(true);
    expect(isInterruptedOnly(abortedExit)).toBe(false);

    const pendingB = router.stateService.go('b', { id: '1' });
    await tick();

    const error = await Effect.runPromise(Effect.flip(go(router, 'a')));

    releaseB();
    await pendingB;

    expect(error).toBeInstanceOf(TransitionAborted);
    expect(error).toBeInstanceOf(Error);
    expect(error._tag).toBe('TransitionAborted');
    expect(error.rejection.type).toBe(harness.rejectType.ABORTED);
    expect(error.message).toBe(error.rejection.detail);
    expect(router.transitionService.getHooks('onCreate').length).toBe(
      hooksBefore,
    );
  });

  it('fails with TransitionInvalid for an unregistered target and leaves onCreate hooks unchanged', async () => {
    const router = harness.createRouter();
    const hooksBefore = router.transitionService.getHooks('onCreate').length;

    const missing = await Effect.runPromise(Effect.flip(go(router, 'nope')));

    expect(missing).toBeInstanceOf(TransitionInvalid);
    expect(missing._tag).toBe('TransitionInvalid');
    expect(missing.rejection.type).toBe(harness.rejectType.INVALID);
    expect(String(missing.rejection.detail)).toContain('nope');
    expect(missing.message).toBe(missing.rejection.detail);
    expect(router.transitionService.getHooks('onCreate').length).toBe(
      hooksBefore,
    );

    harness.onInvalidRedirect(router, 'alsoNope');

    const invalidRedirect = await Effect.runPromise(
      Effect.flip(go(router, 'stillNope')),
    );

    expect(invalidRedirect).toBeInstanceOf(TransitionInvalid);
    expect(invalidRedirect._tag).toBe('TransitionInvalid');
    expect(invalidRedirect.rejection.type).toBe(harness.rejectType.INVALID);
    expect(String(invalidRedirect.rejection.detail)).toContain('alsoNope');
    expect(router.transitionService.getHooks('onCreate').length).toBe(
      hooksBefore,
    );
  });

  it('fails with TransitionIgnored when supercede is false during an active transition', async () => {
    const router = harness.createRouter();
    const releaseA = holdOn(router, 'a');

    const first = router.stateService.go('a');
    await tick();

    const error = await Effect.runPromise(
      Effect.flip(go(router, 'b', { id: '1' }, { supercede: false })),
    );

    releaseA();
    await first;

    expect(error).toBeInstanceOf(TransitionIgnored);
    expect(error._tag).toBe('TransitionIgnored');
    expect(error.rejection.type).toBe(harness.rejectType.IGNORED);
    expect(error.message).toBe(error.rejection.detail);
  });

  it('fails with TransitionError when a hook errors', async () => {
    const router = harness.createRouter();

    const hookBoom = new Error('hook boom');
    router.transitionService.onEnter({ entering: 'a' }, () => {
      throw hookBoom;
    });

    const hookErr = asTransitionError(
      await Effect.runPromise(Effect.flip(go(router, 'a'))),
    );

    expect(hookErr._tag).toBe('TransitionError');
    expect(hookErr.rejection.type).toBe(harness.rejectType.ERROR);
    expect(hookErr.rejection.detail).toBe(hookBoom);
    expect(hookErr.cause).toBe(hookBoom);
    expect(hookErr.message).toBe('hook boom');
  });

  it.each([
    {
      label: 'an invalid parameter value',
      to: 'num',
      params: { id: null },
      message:
        "The following parameter values are not valid for state 'num': [id:null]",
    },
    {
      label: 'an abstract target',
      to: 'abstractParent',
      params: undefined,
      message: "Cannot transition to abstract state 'abstractParent'",
    },
  ])(
    'fails with TransitionInvalid for $label, following transition.error()',
    async ({ to, params, message }) => {
      const router = harness.createRouter([numState, abstractState]);
      const promise = router.stateService.go(to, params);

      // The router's own promise says ERROR where its transition says INVALID.
      await expect(promise).rejects.toMatchObject({
        type: harness.rejectType.ERROR,
      });
      expect(promise.transition?.error()?.type).toBe(
        harness.rejectType.INVALID,
      );

      const error = await Effect.runPromise(
        Effect.flip(go(router, to, params)),
      );

      expect(error).toBeInstanceOf(TransitionInvalid);
      expect(error).not.toBeInstanceOf(TransitionError);
      expect(error.rejection.type).toBe(harness.rejectType.INVALID);
      expect(error.message).toBe(message);

      const caught = await Effect.runPromise(
        go(router, to, params).pipe(
          Effect.catchTag('TransitionError', () => Effect.succeed('error')),
          Effect.catchTag('TransitionInvalid', () => Effect.succeed('invalid')),
        ),
      );

      expect(caught).toBe('invalid');
    },
  );

  it('fails with TransitionInvalid when a hook redirects to an invalid parameter value', async () => {
    const router = harness.createRouter([numState]);
    harness.redirectOnBefore(router, 'a', 'num', { id: null });

    const error = await Effect.runPromise(Effect.flip(go(router, 'a')));

    expect(error).toBeInstanceOf(TransitionInvalid);
    expect(error.message).toContain("not valid for state 'num'");
  });

  it('fails with TransitionError on too many consecutive redirects', async () => {
    const router = harness.createRouter();
    harness.redirectOnBefore(router, 'a', 'b', { id: '1' });
    harness.redirectOnBefore(router, 'b', 'a');
    const hooksBefore = router.transitionService.getHooks('onCreate').length;

    const error = await Effect.runPromise(Effect.flip(go(router, 'a')));

    expect(error).toBeInstanceOf(TransitionError);
    expect(error._tag).toBe('TransitionError');
    expect(error.rejection.type).toBe(harness.rejectType.ERROR);
    expect(String(error.rejection.detail)).toContain(
      'Too many consecutive Transition redirects',
    );
    expect(router.transitionService.getHooks('onCreate').length).toBe(
      hooksBefore,
    );
  });

  it('normalizes non-Rejection throws and rejections into TransitionError', async () => {
    const router = harness.createRouter();
    const boom = new Error('loader failed');
    router.stateService.onInvalid(() => Promise.reject(boom));

    const asyncErr = asTransitionError(
      await Effect.runPromise(Effect.flip(go(router, 'unregistered'))),
    );

    expect(asyncErr._tag).toBe('TransitionError');
    expect(asyncErr.rejection.type).toBe(RejectType.ERROR);
    expect(asyncErr.rejection.detail).toBe(boom);
    expect(asyncErr.cause).toBe(boom);
    expect(asyncErr.message).toBe('loader failed');
    expect(asyncErr.rejection.toString()).toContain('The transition errored');

    const syncErr = asTransitionError(
      await Effect.runPromise(
        Effect.flip(go(router, 'a', undefined, { reload: 'no-such-state' })),
      ),
    );

    expect(syncErr._tag).toBe('TransitionError');
    expect(syncErr.rejection.type).toBe(RejectType.ERROR);
    expect(syncErr.rejection.detail).toBeInstanceOf(Error);
    expect(syncErr.cause).toBe(syncErr.rejection.detail);
    expect(syncErr.message).toContain('no-such-state');

    if (syncErr.rejection.detail instanceof Error) {
      expect(syncErr.message).toBe(syncErr.rejection.detail.message);
    }

    // Non-object rejections (primitives/null) normalize cleanly as well.
    const router2 = harness.createRouter();
    router2.stateService.onInvalid(() =>
      // oxlint-disable-next-line typescript/prefer-promise-reject-errors -- testing non-Error primitive rejection normalization
      Promise.reject('bare string'),
    );

    const primitiveErr = asTransitionError(
      await Effect.runPromise(Effect.flip(go(router2, 'unregistered'))),
    );

    expect(primitiveErr.rejection.type).toBe(RejectType.ERROR);
    expect(primitiveErr.rejection.detail).toBe('bare string');
    expect(primitiveErr.cause).toBe('bare string');
    expect(primitiveErr.message).toBe('bare string');
  });

  it('builds message from Error or string detail, else rejection.message, without calling rejection.toString()', async () => {
    const router = harness.createRouter();

    const effectCause = Cause.fail(new Error('effect hook failure'));
    router.transitionService.onEnter({ entering: 'a' }, () => {
      // oxlint-disable-next-line typescript/only-throw-error -- simulating Effect hook rejecting with a Cause detail
      throw effectCause;
    });

    const causeErr = asTransitionError(
      await Effect.runPromise(Effect.flip(go(router, 'a'))),
    );

    expect(causeErr.rejection.detail).toBe(effectCause);
    expect(causeErr.cause).toBe(effectCause);
    expect(causeErr.message).toBe(causeErr.rejection.message);
    expect(causeErr.message).not.toContain('effect hook failure');
    expect(Cause.pretty(Cause.fail(causeErr))).toContain('TransitionError');

    const routerStr = harness.createRouter();
    routerStr.transitionService.onEnter({ entering: 'a' }, () => {
      // oxlint-disable-next-line typescript/only-throw-error -- testing string detail message extraction
      throw 'string hook failure';
    });

    const strErr = asTransitionError(
      await Effect.runPromise(Effect.flip(go(routerStr, 'a'))),
    );

    expect(strErr.rejection.detail).toBe('string hook failure');
    expect(strErr.cause).toBe('string hook failure');
    expect(strErr.message).toBe('string hook failure');

    const routerObj = harness.createRouter();
    const structuredDetail = { code: 'E_CUSTOM' };
    routerObj.transitionService.onEnter({ entering: 'a' }, () => {
      // oxlint-disable-next-line typescript/only-throw-error -- testing non-Error object detail fallback
      throw structuredDetail;
    });

    const objErr = asTransitionError(
      await Effect.runPromise(Effect.flip(go(routerObj, 'a'))),
    );

    expect(objErr.rejection.detail).toBe(structuredDetail);
    expect(objErr.cause).toBe(structuredDetail);
    expect(objErr.message).toBe(objErr.rejection.message);

    const toStringSpy = vi.fn(() => {
      throw new Error('toString must not be called');
    });

    const poisonRejection: RouterRejection = {
      $id: 99,
      type: RejectType.ERROR,
      message: 'short message',
      detail: { marker: true },
      toString: toStringSpy,
    };

    const poisonErr = new TransitionError({ rejection: poisonRejection });
    expect(poisonErr.message).toBe('short message');
    expect(poisonErr.cause).toEqual({ marker: true });
    expect(toStringSpy).not.toHaveBeenCalled();

    const missingMsgRejection: RouterRejection = {
      $id: 100,
      type: RejectType.ABORTED,
      toString: toStringSpy,
    };

    const fallbackErr = new TransitionAborted({
      rejection: missingMsgRejection,
    });

    expect(fallbackErr.message).toBe('TransitionAborted');
    expect(toStringSpy).not.toHaveBeenCalled();

    const emptyDetailErr = new TransitionError({
      rejection: harness.createErrorRejection(''),
    });

    expect(emptyDetailErr.message).toBe('TransitionError');

    const noDetailRejection = harness.createErrorRejection(undefined);
    const noDetailErr = new TransitionError({ rejection: noDetailRejection });
    expect(noDetailErr.cause).toBeUndefined();
    expect('cause' in noDetailErr).toBe(false);
    expect(noDetailErr.message).toBe(noDetailRejection.message);

    const explicitCause = new Error('override');

    const overrideErr = new TransitionError({
      rejection: noDetailRejection,
      cause: explicitCause,
    });

    expect(overrideErr.cause).toBe(explicitCause);

    const clearedCauseErr = new TransitionError({
      rejection: poisonRejection,
      cause: undefined,
    });

    expect(clearedCauseErr.cause).toBeUndefined();
    expect('cause' in clearedCauseErr).toBe(false);
  });

  it('supports instanceof, Effect.catchTag, and yield* on tagged error classes', async () => {
    const router = harness.createRouter();
    router.transitionService.onBefore({ to: 'a' }, () => false);

    const outcome = await Effect.runPromise(
      go(router, 'a').pipe(
        Effect.map((snapshot) => `went:${snapshot.current?.name}`),
        Effect.catchTag('TransitionAborted', (err) =>
          Effect.succeed(`aborted:${err.rejection.type}`),
        ),
      ),
    );

    expect(outcome).toBe(`aborted:${harness.rejectType.ABORTED}`);

    const yielded = await Effect.runPromise(
      Effect.gen(function* () {
        return yield* new TransitionAborted({
          rejection: harness.createAbortedRejection('manual'),
        });
      }).pipe(
        Effect.catchTag('TransitionAborted', (err) => {
          expect(err).toBeInstanceOf(TransitionAborted);
          expect(err).toBeInstanceOf(Error);

          return Effect.succeed(`yielded:${String(err.rejection.detail)}`);
        }),
      ),
    );

    expect(yielded).toBe('yielded:manual');
  });

  it('aborts the in-flight transition when the fiber is interrupted', async () => {
    const router = harness.createRouter();
    await router.stateService.go('a');
    const releaseB = holdOn(router, 'b');
    const hooksBefore = router.transitionService.getHooks('onCreate').length;

    let started: AnyTransition | undefined;
    router.transitionService.onStart({ to: 'b' }, (transition) => {
      started = transition;
    });

    const fiber = Effect.runFork(go(router, 'b', { id: '1' }));
    await tick();
    expect(started?.to().name).toBe('b');

    await Effect.runPromise(Fiber.interrupt(fiber));
    expect(started?._aborted).toBe(true);
    expect(router.transitionService.getHooks('onCreate').length).toBe(
      hooksBefore,
    );

    releaseB();
    await tick();

    expect(router.globals.current.name).toBe('a');
    const exit = await Effect.runPromiseExit(Fiber.join(fiber));
    expect(isInterruptedOnly(exit)).toBe(true);
  });

  it('aborts a redirected transition when the fiber is interrupted', async () => {
    const router = harness.createRouter();
    await router.stateService.go('a');
    const releaseChild = holdOn(router, 'b.child');
    harness.redirectOnBefore(router, 'b', 'b.child', { id: '1' });
    const hooksBefore = router.transitionService.getHooks('onCreate').length;

    let redirected: AnyTransition | undefined;
    router.transitionService.onStart({ to: 'b.child' }, (transition) => {
      redirected = transition;
    });

    const fiber = Effect.runFork(go(router, 'b', { id: '1' }));
    await tick();
    expect(redirected?.to().name).toBe('b.child');

    await Effect.runPromise(Fiber.interrupt(fiber));
    expect(redirected?._aborted).toBe(true);
    expect(router.transitionService.getHooks('onCreate').length).toBe(
      hooksBefore,
    );

    releaseChild();
    await tick();
    expect(router.globals.current.name).toBe('a');
    const exit = await Effect.runPromiseExit(Fiber.join(fiber));
    expect(isInterruptedOnly(exit)).toBe(true);
  });

  it.each([
    'onCreate',
    'onBefore',
    'onStart',
    'onExit',
    'onRetain',
    'onEnter',
    'onFinish',
  ] as const)(
    'aborts the transition when a synchronous %s hook interrupts the fiber',
    async (phase) => {
      const router = harness.createRouter([{ name: 'b.other', url: '/other' }]);
      await router.stateService.go('b.child', { id: '1' });
      const listeners = trackAbortListeners();
      let interrupted: AnyTransition | undefined;

      const interruptOnce = (transition: AnyTransition): void => {
        if (interrupted) return;
        interrupted = transition;
        Effect.runFork(Fiber.interrupt(fiber));
      };

      harness.onPhase(router, phase, interruptOnce);
      const hooksBefore = router.transitionService.getHooks('onCreate').length;

      // Suspends first, so `fiber` is assigned before the hook runs.
      const fiber = Effect.runFork(
        Effect.flatMap(
          Effect.promise(() => Promise.resolve()),
          () => go(router, 'b.other', { id: '1' }),
        ),
      );

      const exit = await Effect.runPromiseExit(Fiber.join(fiber));
      await tick();

      expect(isInterruptedOnly(exit)).toBe(true);
      expect(interrupted?._aborted).toBe(true);
      expect(router.globals.current.name).toBe('b.child');
      expect(router.transitionService.getHooks('onCreate')).toHaveLength(
        hooksBefore,
      );
      expect(listeners.added()).toBeGreaterThan(0);
      expect(listeners.left()).toBe(0);
    },
  );

  it('yields the followed snapshot when the pending transition settles and navigates on before the ignore is reported', async () => {
    const router = harness.createRouter();
    let onward: Promise<unknown> | undefined;
    let followed: Promise<RouteSnapshot> | undefined;
    let onwardBeforeIgnore = false;

    const pending = router.stateService.go('a');

    const restore = harness.delayGo(router, 'a', () =>
      onward?.then(() => undefined),
    );

    // The pending transition's last hook, so it settles before the ignore is reported.
    router.transitionService.onFinish({ to: 'a' }, () => {
      followed = Effect.runPromise(go(router, 'a'));
    });
    router.transitionService.onSuccess({ to: 'a' }, () => {
      onward = router.stateService.go('b', { id: '7' });
    });
    router.transitionService.onError({ to: 'a' }, () => {
      onwardBeforeIgnore = onward !== undefined;
    });

    await pending;
    const snapshot = await followed;
    restore();

    expect(onwardBeforeIgnore).toBe(true);
    expect(router.globals.current.name).toBe('b');
    expect(snapshot?.current?.name).toBe('a');
    expect(snapshot?.transition).toBe(pending.transition);
  });

  it('owns, and aborts, the redirect of a go to a pending target', async () => {
    const router = harness.createRouter(extraRedirectStates);
    const releaseA = holdOn(router, 'a');
    const releaseC = holdOn(router, 'c');
    router.stateService.go('a').catch(() => {});
    await tick();
    harness.redirectOnBefore(router, 'a', 'c');

    const fiber = Effect.runFork(go(router, 'a'));
    await tick();
    const redirected = router.globals.transition;
    expect(redirected?.to().name).toBe('c');

    await Effect.runPromise(Fiber.interrupt(fiber));
    expect(redirected?._aborted).toBe(true);

    releaseA();
    releaseC();
    await tick();
    expect(router.globals.current.name).toBe('');
  });

  it('follows the pending transition its own redirect lands on', async () => {
    const router = harness.createRouter();
    const releaseB = holdOn(router, 'b');
    const pending = router.stateService.go('b', { id: '1' });
    await tick();
    harness.redirectOnBefore(router, 'a', 'b', { id: '1' });

    const fiber = Effect.runFork(go(router, 'a'));
    await tick();
    expect(router.globals.transition).toBe(pending.transition);

    releaseB();
    const snapshot = await Effect.runPromise(Fiber.join(fiber));

    expect(snapshot.current?.name).toBe('b');
    expect(snapshot.transition).toBe(pending.transition);
  });

  it('follows two chained redirects of a followed transition', async () => {
    const router = harness.createRouter(extraRedirectStates);
    const release = harness.holdRedirectOnEnter(router, 'a', 'c');
    const releaseD = harness.holdRedirectOnEnter(router, 'c', 'd');
    const pending = router.stateService.go('a');
    await tick();

    const fiber = Effect.runFork(go(router, 'a'));
    await tick();
    release();
    await tick();
    releaseD();

    const snapshot = await Effect.runPromise(Fiber.join(fiber));
    await pending;

    expect(snapshot.current?.name).toBe('d');
  });

  it('fails with TransitionInvalid when a followed transition redirects to an invalid parameter value', async () => {
    const router = harness.createRouter([numState]);

    const release = harness.holdRedirectOnEnter(router, 'a', 'num', {
      id: null,
    });

    router.stateService.go('a').catch(() => {});
    await tick();

    const fiber = Effect.runFork(Effect.flip(go(router, 'a')));
    await tick();
    release();

    expect(await Effect.runPromise(Fiber.join(fiber))).toBeInstanceOf(
      TransitionInvalid,
    );
  });

  it('fails with TransitionError when a hook throws its own error on an invalid target', async () => {
    const router = harness.createRouter([numState]);
    const hookBoom = new Error('hook boom');
    router.transitionService.onBefore({ to: 'num' }, () => {
      throw hookBoom;
    });

    const error = asTransitionError(
      await Effect.runPromise(Effect.flip(go(router, 'num', { id: null }))),
    );

    expect(error.cause).toBe(hookBoom);
  });

  it('fails with TransitionError when a hook redirects to a missing state, and TransitionInvalid to an abstract one', async () => {
    const router = harness.createRouter([abstractState]);
    harness.redirectOnBefore(router, 'a', 'nope');
    harness.redirectOnBefore(router, 'b', 'abstractParent');

    asTransitionError(await Effect.runPromise(Effect.flip(go(router, 'a'))));
    expect(
      await Effect.runPromise(Effect.flip(go(router, 'b', { id: '1' }))),
    ).toBeInstanceOf(TransitionInvalid);
  });

  it('serializes every error as plain data', async () => {
    const router = harness.createRouter([abstractState]);

    const fail = (effect: Effect.Effect<unknown, GoError>): Promise<GoError> =>
      Effect.runPromise(Effect.flip(effect));

    const circular: RouterParams = {};
    circular.self = circular;

    const invalid = await fail(go(router, 'abstractParent'));

    // SAFETY: each registration returns its deregistration function, typed only as `Function` in core.
    const allowA = router.transitionService.onBefore(
      { to: 'a' },
      () => false,
    ) as () => void;

    const aborted = await fail(go(router, 'a', { circular }));
    allowA();

    // SAFETY: as above.
    const healA = router.transitionService.onStart({ to: 'a' }, () => {
      // oxlint-disable-next-line typescript/only-throw-error -- a hook can throw anything
      throw circular;
    }) as () => void;

    const errored = await fail(
      go(router, router.stateRegistry.matcher.find('a')!),
    );

    healA();

    const releaseA = holdOn(router, 'a');
    const releaseB = holdOn(router, 'b');
    const superseded = Effect.runPromise(Effect.flip(go(router, 'a')));
    await tick();
    const ignored = await fail(go(router, 'b', {}, { supercede: false }));
    // Still in flight when `a` rejects, so the rejection's detail is the live transition.
    const newer = router.stateService.go('b', { id: '1' });
    await tick();
    releaseA();
    const live = await superseded;
    expect(harness.isTransition(live.rejection.detail)).toBe(true);

    const errors = [live, aborted, invalid, ignored, errored];

    const targets = [
      { state: 'a', params: {} },
      { state: 'a', params: { circular: '[redacted]' } },
      { state: 'abstractParent', params: {} },
      { state: 'b', params: {} },
      { state: 'a', params: {} },
    ];

    expect(errors.map((error) => error._tag)).toEqual([
      'TransitionSuperseded',
      'TransitionAborted',
      'TransitionInvalid',
      'TransitionIgnored',
      'TransitionError',
    ]);
    expect(errors.map((error) => JSON.parse(JSON.stringify(error)))).toEqual(
      errors.map((error, index) => ({
        _tag: error._tag,
        message: error.message,
        rejectType: error.rejection.type,
        target: targets[index],
      })),
    );

    for (const error of errors) {
      expect((await jsonLogLine(error)).length).toBeLessThan(600);
      expect(Object.keys(error)).toContain('rejection');
      expect(Cause.pretty(Cause.fail(error))).toContain(
        `${error._tag}: ${error.message}`,
      );
    }

    releaseB();
    await newer;
  });

  it('serializes params as JSON would, and marks the ones it cannot', async () => {
    const router = harness.createRouter();
    router.transitionService.onBefore({ to: 'a' }, () => false);

    class Point {
      constructor(
        readonly x: number,
        readonly y: number,
      ) {}
    }

    const params: RouterParams = {
      id: '42',
      list: [1, 'two', null],
      at: new Date(0),
      point: new Point(1, 2),
      big: 1n,
      missing: undefined,
      fn: () => 1,
      throws: {
        toJSON() {
          throw new Error('no JSON');
        },
      },
      get getter() {
        throw new Error('no read');
      },
    };

    // The router itself reads every param, so it is given none of these.
    const unreadable: GoRouter = {
      globals: router.globals,
      stateRegistry: router.stateRegistry,
      transitionService: router.transitionService,
      stateService: { go: () => router.stateService.go('a') },
    };

    const failWith = async (redaction?: Partial<Redaction>) =>
      JSON.parse(
        JSON.stringify(
          await Effect.runPromise(
            Effect.flip(
              go(unreadable, 'a', params, redaction && { redaction }),
            ),
          ),
        ),
      ).target.params;

    expect(await failWith()).toEqual({
      ...Object.fromEntries(
        Object.keys(params).map((key) => [key, '[redacted]']),
      ),
      missing: null,
      fn: null,
    });
    expect(await failWith({ params: 'all' })).toEqual({
      id: '42',
      list: [1, 'two', null],
      at: '1970-01-01T00:00:00.000Z',
      point: { x: 1, y: 2 },
      big: '[unserializable]',
      missing: null,
      fn: null,
      throws: '[unserializable]',
      getter: '[unserializable]',
    });
  });

  it.each<[string, Partial<Redaction> | undefined, RouterParams, boolean]>([
    ['by default', undefined, { id: '[redacted]', token: '[redacted]' }, true],
    [
      'for an empty redaction',
      {},
      { id: '[redacted]', token: '[redacted]' },
      true,
    ],
    [
      'for a list of keys',
      { params: ['id'] },
      { id: '42', token: '[redacted]' },
      true,
    ],
    ["for 'all'", { params: 'all' }, { id: '42', token: 's3cret' }, true],
    [
      'without messages',
      { messages: false },
      { id: '[redacted]', token: '[redacted]' },
      false,
    ],
    [
      'for keys without messages',
      { params: ['token'], messages: false },
      { id: '[redacted]', token: 's3cret' },
      false,
    ],
  ])(
    'serializes the params and the message %s',
    async (_name, redaction, params, message) => {
      const router = harness.createRouter([numState]);
      router.transitionService.onBefore({ to: 'a' }, () => false);
      const stateService: GoRouter['stateService'] = router.stateService;
      const routerGo = vi.spyOn(stateService, 'go');
      const options = redaction && { redaction };

      const error = await Effect.runPromise(
        Effect.flip(go(router, 'a', { id: '42', token: 's3cret' }, options)),
      );

      expect(JSON.parse(JSON.stringify(error))).toEqual({
        _tag: error._tag,
        ...(message && { message: error.message }),
        rejectType: harness.rejectType.ABORTED,
        target: { state: 'a', params },
      });

      // The message names the value whatever `params` hides.
      const invalid = await Effect.runPromise(
        Effect.flip(go(router, 'num', { id: null }, options)),
      );

      expect(JSON.stringify(invalid).includes('[id:null]')).toBe(message);
      expect(routerGo.mock.calls.map((call) => call[2])).toEqual([{}, {}]);
    },
  );

  it.each<[string, () => Partial<Redaction>]>([
    [
      'throws',
      () => ({
        get params(): 'all' {
          throw new Error('no redaction');
        },
      }),
    ],
    ['has undefined params', () => ({ params: undefined })],
    [
      'has a list that throws',
      () => ({
        params: new Proxy<string[]>([], {
          get() {
            throw new Error('no list');
          },
        }),
      }),
    ],
  ])(
    'hides the params and the message for a redaction that %s',
    async (_name, redaction) => {
      const router = harness.createRouter();
      router.transitionService.onBefore({ to: 'a' }, () => false);

      const error = await Effect.runPromise(
        Effect.flip(go(router, 'a', { id: '42' }, { redaction: redaction() })),
      );

      expect(JSON.parse(JSON.stringify(error))).toEqual({
        _tag: error._tag,
        rejectType: harness.rejectType.ABORTED,
        target: { state: 'a', params: { id: '[redacted]' } },
      });
    },
  );

  it('serializes a null target on an error go did not create, and an empty name for an unnamed declaration', async () => {
    const router = harness.createRouter();

    const own = new TransitionAborted({
      rejection: harness.createAbortedRejection('own detail'),
    });

    expect(own.toJSON()).toEqual({
      _tag: own._tag,
      message: 'own detail',
      rejectType: harness.rejectType.ABORTED,
      target: null,
    });

    const unnamed = await Effect.runPromise(Effect.flip(go(router, {})));
    expect(unnamed.toJSON().target).toEqual({ state: '', params: {} });
  });

  it('interrupts the fiber without aborting an onInvalid redirect', async () => {
    const router = harness.createRouter();
    await router.stateService.go('a');
    const releaseB = holdOn(router, 'b');
    harness.onInvalidRedirect(router, 'b', { id: '1' });
    const hooksBefore = router.transitionService.getHooks('onCreate').length;

    let redirected: AnyTransition | undefined;
    router.transitionService.onStart({ to: 'b' }, (transition) => {
      redirected = transition;
    });

    const fiber = Effect.runFork(go(router, 'missing'));
    await tick();
    expect(redirected?.to().name).toBe('b');

    await Effect.runPromise(Fiber.interrupt(fiber));
    const exit = await Effect.runPromiseExit(Fiber.join(fiber));
    expect(isInterruptedOnly(exit)).toBe(true);
    expect(redirected?._aborted).toBeFalsy();
    expect(router.transitionService.getHooks('onCreate').length).toBe(
      hooksBefore,
    );

    releaseB();
    await tick();
    expect(router.globals.current.name).toBe('b');
  });

  it('restarts for the second run when a FiberHandle replaces the first', async () => {
    const router = harness.createRouter();
    const hook = gate(router, 'b');

    const snapshot = await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const handle = yield* FiberHandle.make<RouteSnapshot, GoError>();
          yield* FiberHandle.run(handle, go(router, 'b', { id: '1' }));
          yield* Effect.promise(() => tick());

          const second = yield* FiberHandle.run(
            handle,
            go(router, 'b', { id: '1' }),
          );

          yield* Effect.promise(() => tick());
          expect(hook.runs()).toBe(1);

          hook.release(1);
          yield* Effect.promise(() => tick());
          expect(hook.runs()).toBe(2);
          hook.release(2);

          return yield* Fiber.join(second);
        }),
      ),
    );

    expect(snapshot.current?.name).toBe('b');
    expect(router.globals.current.name).toBe('b');
    expect(hook.runs()).toBe(2);
  });

  it('succeeds when started again after an interruption, before the aborted transition settles', async () => {
    const router = harness.createRouter();
    const hook = gate(router, 'a');
    const first = Effect.runFork(go(router, 'a'));
    await tick();
    await Effect.runPromise(Fiber.interrupt(first));

    const second = Effect.runFork(go(router, 'a'));
    await tick();
    hook.release(1);
    await tick();
    hook.release(2);

    const snapshot = await Effect.runPromise(Fiber.join(second));
    expect(snapshot.current?.name).toBe('a');
    expect(hook.runs()).toBe(2);
  });

  it('runs the hook again when a timed out go is retried', async () => {
    const router = harness.createRouter();
    const hook = gate(router, 'a');
    let attempts = 0;
    // The first run outlasts its timeout, and settles while the retry waits.
    router.transitionService.onCreate({}, () => {
      attempts += 1;
      hook.release(1);

      if (attempts === 3) setTimeout(() => hook.release(2));
    });

    const snapshot = await Effect.runPromise(
      go(router, 'a').pipe(
        Effect.timeout('200 millis'),
        Effect.retry(Schedule.recurs(1)),
      ),
    );

    expect(snapshot.current?.name).toBe('a');
    expect(hook.runs()).toBe(2);
  });

  it('runs the hook once when two uninterrupted runs share a target', async () => {
    const router = harness.createRouter();
    const hook = gate(router, 'a');
    const first = Effect.runFork(go(router, 'a'));
    await tick();
    const second = Effect.runFork(go(router, 'a'));
    await tick();
    hook.release(1);

    const snapshots = await Promise.all(
      [first, second].map((fiber) => Effect.runPromise(Fiber.join(fiber))),
    );

    expect(snapshots[0]?.transition).toBe(snapshots[1]?.transition);
    expect(hook.runs()).toBe(1);
  });

  it('leaves no hook or listener behind after five follow-and-interrupt cycles', async () => {
    const router = harness.createRouter();
    const release = holdOn(router, 'a');
    const pending = asEngineTransition(router.stateService.go('a').transition);
    await tick();
    const listeners = trackAbortListeners();
    const createHooks = router.transitionService.getHooks('onCreate').length;
    const successHooks = pending?.getHooks('onSuccess').length;

    for (let cycle = 0; cycle < 5; cycle += 1) {
      const fiber = Effect.runFork(go(router, 'a'));
      await tick();
      expect(pending?.getHooks('onSuccess').length).toBeGreaterThan(
        Number(successHooks),
      );
      await Effect.runPromise(Fiber.interrupt(fiber));
    }

    expect(pending?.getHooks('onSuccess')).toHaveLength(Number(successHooks));
    expect(router.transitionService.getHooks('onCreate')).toHaveLength(
      createHooks,
    );
    expect(listeners.added()).toBeGreaterThan(0);
    expect(listeners.left()).toBe(0);

    release();
    await tick();
    expect(router.globals.current.name).toBe('a');
  });

  it('restarts once for every follower of an interrupted navigation', async () => {
    const router = harness.createRouter();
    const hook = gate(router, 'a');
    const owner = Effect.runFork(go(router, 'a'));
    await tick();

    const followers = [go(router, 'a'), go(router, 'a')].map((effect) =>
      Effect.runFork(effect),
    );

    await tick();
    await Effect.runPromise(Fiber.interrupt(owner));
    hook.release(1);
    await tick();
    hook.release(2);

    const snapshots = await Promise.all(
      followers.map((fiber) => Effect.runPromise(Fiber.join(fiber))),
    );

    expect(snapshots.map((snapshot) => snapshot.current?.name)).toEqual([
      'a',
      'a',
    ]);
    expect(hook.runs()).toBe(2);
  });

  it('restarts when the interrupted navigation redirected, or fails instead of aborting', async () => {
    const router = harness.createRouter();
    const redirect = harness.holdRedirectOnEnter(router, 'a', 'b', { id: '1' });
    const hook = gate(router, 'b');
    const owner = Effect.runFork(go(router, 'a'));
    await tick();
    const follower = Effect.runFork(go(router, 'a'));
    await tick();
    redirect();
    await tick();
    expect(hook.runs()).toBe(1);

    await Effect.runPromise(Fiber.interrupt(owner));
    hook.release(1);
    await tick();
    hook.release(2);
    expect((await Effect.runPromise(Fiber.join(follower))).current?.name).toBe(
      'b',
    );

    const failing = harness.createRouter();
    let runs = 0;
    let fail!: () => void;
    failing.transitionService.onEnter({ entering: 'a' }, () => {
      runs += 1;

      return runs === 1
        ? new Promise<void>((_resolve, reject) => {
            fail = () => reject(new Error('hook gave up'));
          })
        : undefined;
    });

    const first = Effect.runFork(go(failing, 'a'));
    await tick();
    await Effect.runPromise(Fiber.interrupt(first));
    const second = Effect.runFork(go(failing, 'a'));
    await tick();
    fail();
    expect((await Effect.runPromise(Fiber.join(second))).current?.name).toBe(
      'a',
    );
  });

  it('does not restart over a newer navigation, or once interrupted itself', async () => {
    const router = harness.createRouter();
    const hook = gate(router, 'a');
    const owner = Effect.runFork(go(router, 'a'));
    await tick();
    const follower = Effect.runFork(Effect.flip(go(router, 'a')));
    const quitter = Effect.runFork(go(router, 'a'));
    await tick();
    await Effect.runPromise(Fiber.interrupt(owner));
    await Effect.runPromise(Fiber.interrupt(quitter));
    await router.stateService.go('b', { id: '1' });
    hook.release(1);

    expect(await Effect.runPromise(Fiber.join(follower))).toBeInstanceOf(
      TransitionAborted,
    );
    await tick();
    expect(router.globals.current.name).toBe('b');
    expect(hook.runs()).toBe(1);
  });

  it('does not restart a follower that was interrupted while it waited', async () => {
    const router = harness.createRouter();
    const hook = gate(router, 'a');
    const owner = Effect.runFork(go(router, 'a'));
    await tick();
    const follower = Effect.runFork(go(router, 'a'));
    await tick();
    await Effect.runPromise(Fiber.interrupt(owner));
    await Effect.runPromise(Fiber.interrupt(follower));
    hook.release(1);
    await tick();

    expect(hook.runs()).toBe(1);
    expect(router.globals.current.name).toBe('');
  });

  it('restarts over the redirect of a navigation older than the follower', async () => {
    const router = harness.createRouter(extraRedirectStates);
    const hook = gate(router, 'a');
    let releaseC!: () => void;
    const heldC = new Promise<void>((resolve) => (releaseC = resolve));
    router.transitionService.onBefore({ to: 'c' }, () => heldC, {
      priority: 1,
    });
    harness.redirectOnBefore(router, 'c', 'd');

    const owner = Effect.runFork(go(router, 'a'));
    await tick();
    const older = router.stateService.go('c');
    older.catch(() => {});
    const follower = Effect.runFork(go(router, 'a'));
    await tick();
    await Effect.runPromise(Fiber.interrupt(owner));
    releaseC();
    await tick();
    hook.release(1);
    await tick();
    hook.release(2);

    expect((await Effect.runPromise(Fiber.join(follower))).current?.name).toBe(
      'a',
    );
    expect(router.globals.current.name).toBe('a');
  });

  it('does not restart over a go to another target that itself restarted', async () => {
    const router = harness.createRouter(extraRedirectStates);
    const { hook, follower } = await waitOnInterrupted(router);
    const hookC = gate(router, 'c');
    const first = Effect.runFork(go(router, 'c'));
    await tick();
    await Effect.runPromise(Fiber.interrupt(first));
    const second = Effect.runFork(go(router, 'c'));
    await tick();
    hookC.release(1);
    await tick();
    hookC.release(2);
    await Effect.runPromise(Fiber.join(second));

    hook.release(1);
    expect(await Effect.runPromise(Fiber.join(follower))).toBeInstanceOf(
      TransitionAborted,
    );
    await tick();
    expect(router.globals.current.name).toBe('c');
    expect(hook.runs()).toBe(1);
  });

  it('does not restart over a newer go', async () => {
    const router = harness.createRouter(extraRedirectStates);
    const { hook, follower } = await waitOnInterrupted(router);
    await Effect.runPromise(go(router, 'c'));
    hook.release(1);

    expect(await Effect.runPromise(Fiber.join(follower))).toBeInstanceOf(
      TransitionAborted,
    );
    await tick();
    expect(router.globals.current.name).toBe('c');
    expect(hook.runs()).toBe(1);
  });

  it('does not restart after a newer navigation a hook blocked', async () => {
    const router = harness.createRouter(extraRedirectStates);
    router.transitionService.onBefore({ to: 'c' }, () => false);
    const { hook, follower } = await waitOnInterrupted(router);
    await Effect.runPromise(Effect.flip(go(router, 'c')));
    hook.release(1);

    expect(await Effect.runPromise(Fiber.join(follower))).toBeInstanceOf(
      TransitionAborted,
    );
    await tick();
    expect(router.globals.current.name).toBe('');
    expect(hook.runs()).toBe(1);
  });

  it('restarts only the followers newer than another navigation', async () => {
    const router = harness.createRouter(extraRedirectStates);
    let releaseC!: () => void;
    const heldC = new Promise<void>((resolve) => (releaseC = resolve));
    router.transitionService.onBefore({ to: 'c' }, () => heldC);
    const { hook, follower: older } = await waitOnInterrupted(router);
    router.stateService.go('c').catch(() => {});
    const newer = Effect.runFork(go(router, 'a'));
    await tick();
    hook.release(1);
    expect(await Effect.runPromise(Fiber.join(older))).toBeInstanceOf(
      TransitionAborted,
    );
    await tick();
    hook.release(2);
    expect((await Effect.runPromise(Fiber.join(newer))).current?.name).toBe(
      'a',
    );
    releaseC();
  });

  it('does not restart over a navigation requested by a hook of a fellow follower’s restart', async () => {
    const router = harness.createRouter(extraRedirectStates);
    const hook = gate(router, 'a');
    const owner = Effect.runFork(go(router, 'a'));
    await tick();
    const first = Effect.runFork(go(router, 'a'));
    const second = Effect.runFork(Effect.flip(go(router, 'a')));
    await tick();
    await Effect.runPromise(Fiber.interrupt(owner));
    router.transitionService.onBefore({ to: 'a' }, () => {
      router.stateService.go('c').catch(() => {});
    });
    hook.release(1);
    expect(await Effect.runPromise(Fiber.join(second))).toBeInstanceOf(
      TransitionAborted,
    );
    await tick();
    hook.release(2);
    await Effect.runPromise(Fiber.join(first));
    expect(hook.runs()).toBe(2);
  });

  it('does not restart over a restarted go that was still in its onBefore hooks when it began to follow', async () => {
    const router = harness.createRouter(extraRedirectStates);
    let releaseC!: () => void;

    let held: Promise<void> | undefined = new Promise((resolve) => {
      releaseC = resolve;
    });

    router.transitionService.onBefore({ to: 'c' }, () => held);
    const hook = gate(router, 'a');
    const hookC = gate(router, 'c');

    const owner = Effect.runFork(go(router, 'a'));
    await tick();
    const first = Effect.runFork(go(router, 'c'));
    await tick();
    const follower = Effect.runFork(Effect.flip(go(router, 'a')));
    await tick();
    await Effect.runPromise(Fiber.interrupt(owner));
    held = undefined;
    releaseC();
    await tick();

    const second = Effect.runFork(go(router, 'c'));
    await tick();
    await Effect.runPromise(Fiber.interrupt(first));
    hookC.release(1);
    await tick();
    hookC.release(2);
    await Effect.runPromise(Fiber.join(second));

    hook.release(1);
    expect(await Effect.runPromise(Fiber.join(follower))).toBeInstanceOf(
      TransitionAborted,
    );
    await tick();
    expect(router.globals.current.name).toBe('c');
  });

  it('does not restart when only a follower was interrupted', async () => {
    const router = harness.createRouter();
    let abort!: () => void;
    let runs = 0;
    router.transitionService.onEnter({ entering: 'a' }, () => {
      runs += 1;

      return new Promise<boolean>((resolve) => (abort = () => resolve(false)));
    });
    const owner = Effect.runFork(Effect.flip(go(router, 'a')));
    await tick();
    const quitter = Effect.runFork(go(router, 'a'));
    const follower = Effect.runFork(Effect.flip(go(router, 'a')));
    await tick();
    await Effect.runPromise(Fiber.interrupt(quitter));
    abort();

    for (const fiber of [owner, follower])
      expect(await Effect.runPromise(Fiber.join(fiber))).toBeInstanceOf(
        TransitionAborted,
      );
    expect(runs).toBe(1);
  });

  it('restarts with the params and options the follower was given', async () => {
    const router = harness.createRouter();
    const hook = gate(router, 'b');
    const owner = Effect.runFork(go(router, 'b', { id: '1' }));
    await tick();
    const custom = { from: 'follower' };

    const follower = Effect.runFork(
      go(router, 'b', { id: '1' }, { custom, location: false, reload: 'a' }),
    );

    await tick();
    await Effect.runPromise(Fiber.interrupt(owner));
    hook.release(1);
    await tick();
    const restarted = router.globals.transition;

    expect(restarted?.params()).toMatchObject({ id: '1' });
    expect(restarted?.options()).toMatchObject({
      custom,
      location: false,
      reload: 'a',
    });

    hook.release(2);
    await Effect.runPromise(Fiber.join(follower));
  });

  it('runs an asynchronous onBefore again for each follower, and the later hooks once more while the first restart is in flight', async () => {
    const router = harness.createRouter();
    let befores = 0;
    router.transitionService.onBefore({ to: 'a' }, async () => {
      befores += 1;
      await tick();
    });
    const hook = gate(router, 'a');
    const owner = Effect.runFork(go(router, 'a'));
    await settle();

    // Each go runs its own onBefore before the router can ignore it as a repeat.
    const followers = [go(router, 'a'), go(router, 'a')].map((effect) =>
      Effect.runFork(effect),
    );

    await settle();
    expect([befores, hook.runs()]).toEqual([3, 1]);

    await Effect.runPromise(Fiber.interrupt(owner));
    hook.release(1);
    await settle();
    hook.release(2);

    for (const fiber of followers)
      expect((await Effect.runPromise(Fiber.join(fiber))).current?.name).toBe(
        'a',
      );
    expect([befores, hook.runs()]).toEqual([5, 2]);
  });

  it('runs the later hooks again for a follower whose fellow already settled', async () => {
    const router = harness.createRouter();
    let befores = 0;
    let enters = 0;
    let release!: () => void;
    router.transitionService.onBefore({ to: 'a' }, async () => {
      befores += 1;
      await tick();
    });
    // Only the owner's hook holds; the restarted ones settle at once.
    router.transitionService.onEnter({ entering: 'a' }, () => {
      enters += 1;

      return enters === 1
        ? new Promise<void>((resolve) => (release = resolve))
        : undefined;
    });
    const owner = Effect.runFork(go(router, 'a'));
    await settle();

    const followers = [go(router, 'a'), go(router, 'a')].map((effect) =>
      Effect.runFork(effect),
    );

    await settle();
    await Effect.runPromise(Fiber.interrupt(owner));
    release();

    for (const fiber of followers)
      expect((await Effect.runPromise(Fiber.join(fiber))).current?.name).toBe(
        'a',
      );
    expect([befores, enters]).toEqual([5, 3]);
  });

  it('restarts after a navigation to a missing state', async () => {
    const router = harness.createRouter();
    const hook = gate(router, 'a');
    const owner = Effect.runFork(go(router, 'a'));
    await tick();
    const follower = Effect.runFork(go(router, 'a'));
    await tick();
    await Effect.runPromise(Fiber.interrupt(owner));
    await Effect.runPromise(Effect.flip(go(router, 'nope')));
    hook.release(1);
    await tick();
    hook.release(2);

    expect((await Effect.runPromise(Fiber.join(follower))).current?.name).toBe(
      'a',
    );
  });

  it('fails with TransitionAborted when disposed mid-run, and TransitionInvalid when a follower restarts on it', async () => {
    const running = harness.createRouter();
    const release = holdOn(running, 'a');
    const own = Effect.runFork(Effect.flip(go(running, 'a')));
    await tick();
    running.dispose();
    release();
    expect(await Effect.runPromise(Fiber.join(own))).toBeInstanceOf(
      TransitionAborted,
    );

    const router = harness.createRouter();
    const { hook, follower } = await waitOnInterrupted(router);
    router.dispose();
    hook.release(1);
    expect(await Effect.runPromise(Fiber.join(follower))).toBeInstanceOf(
      TransitionInvalid,
    );
  });

  it('restarts the last follower standing when each one before it is interrupted', async () => {
    const router = harness.createRouter(extraRedirectStates);
    router.transitionService.onBefore({ to: 'a' }, () => tick());
    const hook = gate(router, 'a');
    const fibers = [Effect.runFork(go(router, 'a'))];
    await settle();

    for (let follower = 0; follower < 3; follower += 1)
      fibers.push(Effect.runFork(go(router, 'a')));
    await settle();

    for (const [index, fiber] of fibers.slice(0, 3).entries()) {
      await Effect.runPromise(Fiber.interrupt(fiber));
      hook.release(index + 1);
      await settle();
    }

    hook.release(4);
    expect((await Effect.runPromise(Fiber.join(fibers[3]))).current?.name).toBe(
      'a',
    );
    expect(hook.runs()).toBe(4);
  });

  it('restarts a follower again after its fellow’s restart redirected', async () => {
    const router = harness.createRouter();
    router.transitionService.onBefore({ to: 'a' }, () => tick());
    const hook = gate(router, 'a');
    const hookB = gate(router, 'b');
    const owner = Effect.runFork(go(router, 'a'));
    await settle();

    const [first, second, third] = [0, 1, 2].map(() =>
      Effect.runFork(go(router, 'a')),
    );

    await settle();
    await Effect.runPromise(Fiber.interrupt(owner));
    const redirect = harness.holdRedirectOnEnter(router, 'a', 'b', { id: '1' });
    hook.release(1);
    await settle();
    hook.release(2);
    redirect();
    await settle();
    expect(hookB.runs()).toBe(1);

    await Effect.runPromise(Fiber.interrupt(first));
    await Effect.runPromise(Fiber.interrupt(third));
    hookB.release(1);
    await settle();
    hook.release(3);
    await settle();
    hookB.release(2);

    expect((await Effect.runPromise(Fiber.join(second))).current?.name).toBe(
      'b',
    );
  });

  it('does not restart a redirected follower over a newer navigation its fellow restarted over', async () => {
    const router = harness.createRouter(extraRedirectStates);
    const redirect = harness.holdRedirectOnEnter(router, 'a', 'b', { id: '1' });
    const hookB = gate(router, 'b');
    let releaseC!: () => void;
    const heldC = new Promise<void>((resolve) => (releaseC = resolve));
    router.transitionService.onBefore({ to: 'c' }, () => heldC);

    const owner = Effect.runFork(go(router, 'a'));
    await tick();
    const older = Effect.runFork(Effect.flip(go(router, 'a')));
    await tick();
    redirect();
    await tick();
    router.stateService.go('c').catch(() => {});
    const newer = Effect.runFork(go(router, 'b', { id: '1' }));
    await tick();
    await Effect.runPromise(Fiber.interrupt(owner));
    hookB.release(1);

    expect(await Effect.runPromise(Fiber.join(older))).toBeInstanceOf(
      TransitionAborted,
    );
    await tick();
    hookB.release(2);
    expect((await Effect.runPromise(Fiber.join(newer))).current?.name).toBe(
      'b',
    );
    expect(hookB.runs()).toBe(2);
    releaseC();
  });

  it('does not restart a redirected follower over a newer navigation two fellows restarted over', async () => {
    const router = harness.createRouter(extraRedirectStates);
    const redirect = harness.holdRedirectOnEnter(router, 'a', 'b', { id: '1' });
    const hookB = gate(router, 'b');
    let asyncBefore = false;
    router.transitionService.onBefore({ to: 'b' }, () =>
      asyncBefore ? Promise.resolve() : undefined,
    );
    let releaseC!: () => void;
    const heldC = new Promise<void>((resolve) => (releaseC = resolve));
    router.transitionService.onBefore({ to: 'c' }, () => heldC);

    const owner = Effect.runFork(go(router, 'a'));
    await settle();
    const older = Effect.runFork(Effect.flip(go(router, 'a')));
    await settle();
    redirect();
    await settle();
    router.stateService.go('c').catch(() => {});

    const fellows = [1, 2].map(() =>
      Effect.runFork(Effect.exit(go(router, 'b', { id: '1' }))),
    );

    await settle();
    asyncBefore = true;
    await Effect.runPromise(Fiber.interrupt(owner));
    hookB.release(1);
    await settle();

    expect(await Effect.runPromise(Fiber.join(older))).toBeInstanceOf(
      TransitionAborted,
    );
    hookB.release(2);
    hookB.release(3);
    await Promise.all(
      fellows.map((fellow) => Effect.runPromise(Fiber.join(fellow))),
    );
    expect(router.globals.current.name).toBe('b');
    releaseC();
  });

  it.each([
    ['another target', 'c', {}, {}, { at: 'c', runs: 2 }],
    ['other params', 'b', { id: '2' }, {}, { at: 'b', runs: 3 }],
    ['a reload', 'b', { id: '1' }, { reload: true }, { at: 'b', runs: 3 }],
    ['a target a hook blocks', 'blocked', {}, {}, { at: '', runs: 2 }],
    ['invalid params', 'num', { id: null }, {}, { at: '', runs: 2 }],
    ['a target still in onBefore', 'slow', {}, {}, { at: 'slow', runs: 2 }],
  ] as const)(
    'does not restart a restarted follower over a newer go to %s',
    async (_label, to, params, options, expected) => {
      const router = harness.createRouter([
        ...extraRedirectStates,
        numState,
        { name: 'blocked', url: '/blocked' },
        { name: 'slow', url: '/slow' },
      ]);

      router.transitionService.onBefore({ to: 'blocked' }, () => false);
      let releaseSlow!: () => void;
      const heldSlow = new Promise<void>((resolve) => (releaseSlow = resolve));
      router.transitionService.onBefore({ to: 'slow' }, () => heldSlow);
      router.transitionService.onBefore({ to: 'b' }, () => tick());
      const hook = gate(router, 'b');
      const target = go(router, 'b', { id: '1' });
      const owner = Effect.runFork(target);
      await settle();
      const first = Effect.runFork(target);
      const second = Effect.runFork(Effect.flip(target));
      const third = Effect.runFork(Effect.flip(target));
      await settle();
      await Effect.runPromise(Fiber.interrupt(owner));
      hook.release(1);
      await settle();
      await Effect.runPromise(Fiber.interrupt(first));

      const newest = Effect.runFork(
        Effect.exit(go(router, to, params, options)),
      );

      await settle();

      hook.release(2);

      for (const fiber of [second, third])
        expect(await Effect.runPromise(Fiber.join(fiber))).toBeInstanceOf(
          TransitionAborted,
        );
      await settle();
      hook.release(3);
      releaseSlow();
      await Effect.runPromise(Fiber.join(newest));

      expect(router.globals.current.name).toBe(expected.at);
      expect(hook.runs()).toBe(expected.runs);
    },
  );

  it('aborts a restarted navigation when a synchronous hook interrupts the fiber', async () => {
    const router = harness.createRouter();
    const hook = gate(router, 'a');
    const listeners = trackAbortListeners();
    const createHooks = router.transitionService.getHooks('onCreate').length;
    const owner = Effect.runFork(go(router, 'a'));
    await tick();
    const follower = Effect.runFork(go(router, 'a'));
    await tick();
    await Effect.runPromise(Fiber.interrupt(owner));

    let restarted: AnyTransition | undefined;
    harness.onPhase(router, 'onBefore', (transition) => {
      restarted = transition;
      Effect.runFork(Fiber.interrupt(follower));
    });
    hook.release(1);

    expect(
      isInterruptedOnly(await Effect.runPromiseExit(Fiber.join(follower))),
    ).toBe(true);
    await tick();
    expect(restarted?._aborted).toBe(true);
    expect(router.globals.current.name).toBe('');
    expect(router.transitionService.getHooks('onCreate')).toHaveLength(
      createHooks,
    );
    expect(listeners.left()).toBe(0);
  });

  it('is a no-op to interrupt a fiber after the navigation settled', async () => {
    const router = harness.createRouter();

    const fiber = Effect.runFork(go(router, 'a'));
    const settled = await Effect.runPromise(Fiber.join(fiber));
    expect(settled.current?.name).toBe('a');

    await Effect.runPromise(Fiber.interrupt(fiber));
    expect(router.globals.current.name).toBe('a');
    expect(asEngineTransition(settled.transition)?._aborted).toBeFalsy();
  });

  it('does not abort a superseding transition when the earlier fiber is interrupted', async () => {
    const router = harness.createRouter();
    const releaseA = holdOn(router, 'a');
    const releaseB = holdOn(router, 'b');

    const firstFiber = Effect.runFork(go(router, 'a'));
    await tick();

    const secondFiber = Effect.runFork(go(router, 'b', { id: '2' }));
    await tick();

    await Effect.runPromise(Fiber.interrupt(firstFiber));
    releaseA();
    releaseB();

    const second = await Effect.runPromise(Fiber.join(secondFiber));
    expect(second.current?.name).toBe('b');
    expect(second.params.id).toBe('2');
    expect(router.globals.current.name).toBe('b');
  });

  it('leaves defaultErrorHandler untouched and produces no unhandled rejections', async () => {
    const unhandled: unknown[] = [];

    const onUnhandled = (cause: unknown): void => {
      unhandled.push(cause);
    };

    process.on('unhandledRejection', onUnhandled);

    try {
      const router = harness.createRouter();
      const handler = vi.fn();
      router.stateService.defaultErrorHandler(handler);
      router.transitionService.onEnter({ entering: 'a' }, () => {
        throw new Error('handler check');
      });

      await Effect.runPromise(Effect.flip(go(router, 'a')));
      expect(router.stateService.defaultErrorHandler()).toBe(handler);
      expect(handler).toHaveBeenCalledTimes(1);

      const releaseB = holdOn(router, 'b');
      const fiber = Effect.runFork(go(router, 'b', { id: '1' }));
      await tick();
      await Effect.runPromise(Fiber.interrupt(fiber));
      releaseB();
      await tick();
      await tick();

      expect(unhandled).toEqual([]);
    } finally {
      process.off('unhandledRejection', onUnhandled);
    }
  });
});

describe('go core-specific and headless runtime checks', () => {
  it('fails with TransitionError when a @uirouter/core resolve rejects', async () => {
    const resolveBoom = new Error('resolve boom');

    const router = createTestRouter([
      ...testStates,
      {
        name: 'fails',
        url: '/fails',
        resolve: [
          {
            token: 'data',
            resolveFn: () => Promise.reject(resolveBoom),
          },
        ],
      },
    ]);

    activeRouters.push(router);
    router.stateService.defaultErrorHandler(() => {});

    const resolveErr = asTransitionError(
      await Effect.runPromise(Effect.flip(go(router, 'fails'))),
    );

    expect(resolveErr._tag).toBe('TransitionError');
    expect(resolveErr.rejection.type).toBe(CoreRejectType.ERROR);
    expect(resolveErr.rejection.detail).toBe(resolveBoom);
    expect(resolveErr.cause).toBe(resolveBoom);
    expect(resolveErr.message).toBe('resolve boom');
  });

  it('runs on a bare headless ui-router-runtime router without plugins or casts', async () => {
    const router = new RuntimeRouter();
    activeRouters.push(router);
    router.stateService.defaultErrorHandler(() => {});
    router.stateRegistry.register({ name: 'home' });
    router.stateRegistry.register({ name: 'item', params: { id: undefined } });

    const home = await Effect.runPromise(go(router, 'home'));
    expect(home.current?.name).toBe('home');

    const releaseItem = holdOn(router, 'item');
    const pending = router.stateService.go('item', { id: '42' });
    await tick();

    const followed = Effect.runFork(go(router, 'item', { id: '42' }));
    await tick();
    releaseItem();

    const settled = await Effect.runPromise(Fiber.join(followed));
    await pending;

    expect(settled.current?.name).toBe('item');
    expect(settled.params.id).toBe('42');
    expect(settled.transition).toBe(pending.transition);

    const invalid = await Effect.runPromise(Effect.flip(go(router, 'missing')));
    expect(invalid).toBeInstanceOf(TransitionInvalid);
    expect(invalid.rejection.type).toBe(RuntimeRejectType.INVALID);
  });
});
