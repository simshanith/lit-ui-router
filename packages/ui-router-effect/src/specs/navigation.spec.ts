import { afterEach, describe, expect, it, vi } from 'vitest';
import { Cause, Effect, Exit, Fiber } from 'effect';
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
