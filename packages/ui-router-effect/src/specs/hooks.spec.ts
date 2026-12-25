import { describe, expect, expectTypeOf, it } from 'vitest';
import {
  Cause,
  Context,
  Data,
  Deferred,
  Effect,
  Exit,
  Layer,
  Logger,
  LogLevel,
  Option,
  Scope,
  SubscriptionRef,
  Tracer,
} from 'effect';
import {
  Rejection as CoreRejection,
  RejectType,
  type UIRouter as CoreRouter,
} from '@uirouter/core';
import {
  Rejection as RuntimeRejection,
  UIRouter as RuntimeRouter,
} from 'ui-router-runtime';
import { memoryLocationPlugin as runtimeMemoryLocationPlugin } from 'ui-router-runtime/location/memory';
import { urlRulesPlugin as runtimeUrlRulesPlugin } from 'ui-router-runtime/url-rules';

import type { RouterRejection } from '@repo/router-types';
import type { TransitionStatusRouter } from '@repo/transition-status';
import type { GoRouter } from '@tools/lit-test-env/router.ts';

import { causeOf } from '../cause.js';

import {
  abort,
  type HookOutcome,
  onBefore,
  onEnter,
  onError,
  onExit,
  onFinish,
  onRetain,
  onStart,
  onSuccess,
  redirect,
  type TransitionAbort,
  type TransitionRedirect,
} from '../hooks.js';
import type {
  HookRegistrationOptions,
  HookRouter,
  HookTransition,
  HookTransitionOptions,
} from '../hook-types.js';
import { errorRef } from '../transition-refs.js';
import { createTestRouter, routerGo, testStates, tick } from './test-utils.js';

interface ExtraState {
  readonly name: string;
  readonly url?: string;
}

interface CoreAdapter<
  TRouter extends HookRouter & TransitionStatusRouter & GoRouter,
> {
  readonly name: string;
  readonly createRouter: (extra?: readonly ExtraState[]) => TRouter;
  readonly go: (
    router: TRouter,
    state: string,
    params?: Record<string, string>,
    options?: HookTransitionOptions,
  ) => Promise<unknown> & { readonly transition?: HookTransition };
  readonly currentName: (router: TRouter) => string | undefined;
  readonly currentParam: (router: TRouter, key: string) => any;
  readonly hookCount: (
    router: TRouter,
    name: 'onStart' | 'onCreate' | 'onEnter',
  ) => number;
  readonly dispose: (router: TRouter) => void;
  readonly isRejection: (err: unknown) => err is RouterRejection;
  readonly makeAbortedRejection: () => RouterRejection;
  readonly onCreateRaw: (
    router: TRouter,
    fn: (t: HookTransition) => void,
  ) => void;
  readonly onBeforeRaw: (
    router: TRouter,
    criteria: { to?: string },
    fn: () => Promise<void>,
    options?: HookRegistrationOptions,
  ) => void;
}

const coreAdapter: CoreAdapter<CoreRouter> = {
  name: '@uirouter/core',
  createRouter(extra = []) {
    const router = createTestRouter([...testStates, ...extra]);
    router.stateService.defaultErrorHandler(() => {});

    return router;
  },
  go: (router, state, params, options) =>
    router.stateService.go(state, params, options),
  currentName: (router) => router.globals.current.name,
  currentParam: (router, key) => router.globals.params[key],
  hookCount: (router, name) => router.transitionService.getHooks(name).length,
  dispose: (router) => router.dispose(),
  isRejection: (err): err is RouterRejection => err instanceof CoreRejection,
  makeAbortedRejection: () => CoreRejection.aborted(),
  onCreateRaw: (router, fn) => {
    router.transitionService.onCreate({}, fn);
  },
  onBeforeRaw: (router, criteria, fn, options) => {
    router.transitionService.onBefore(criteria, fn, options);
  },
};

const runtimeAdapter: CoreAdapter<RuntimeRouter> = {
  name: 'ui-router-runtime',
  createRouter(extra = []) {
    const router = new RuntimeRouter();
    router.plugin(runtimeMemoryLocationPlugin);
    router.plugin(runtimeUrlRulesPlugin);
    router.stateService.defaultErrorHandler(() => {});

    for (const state of [...testStates, ...extra]) {
      router.stateRegistry.register({ ...state });
    }

    return router;
  },
  go: (router, state, params, options) =>
    router.stateService.go(state, params, options),
  currentName: (router) => router.globals.current.name,
  currentParam: (router, key) => router.globals.params[key],
  hookCount: (router, name) => router.transitionService.getHooks(name).length,
  dispose: (router) => router.dispose(),
  isRejection: (err): err is RouterRejection => err instanceof RuntimeRejection,
  makeAbortedRejection: () => RuntimeRejection.aborted(),
  onCreateRaw: (router, fn) => {
    router.transitionService.onCreate({}, fn);
  },
  onBeforeRaw: (router, criteria, fn, options) => {
    router.transitionService.onBefore(criteria, fn, options);
  },
};

function assertCause(rejection: RouterRejection): Cause.Cause<unknown> {
  const cause = causeOf(rejection.detail);
  expect(Cause.isCause(rejection.detail)).toBe(false);

  if (!cause) {
    throw new Error('Expected an Effect Cause beside the detail');
  }

  return cause;
}

function makeSignal() {
  const deferred = Effect.runSync(Deferred.make<void>());

  return {
    trigger: Deferred.succeed(deferred, undefined).pipe(Effect.asVoid),
    wait: () => Effect.runPromise(Deferred.await(deferred)),
  };
}

function openScope() {
  const scope = Effect.runSync(Scope.make());

  return {
    scope,
    run: <A, E>(effect: Effect.Effect<A, E, Scope.Scope>) =>
      Effect.runPromise(Effect.provideService(effect, Scope.Scope, scope)),
    close: () => Effect.runPromise(Scope.close(scope, Exit.void)),
  };
}

async function catchRejection(
  promise: Promise<unknown>,
  isRejection: (err: unknown) => err is RouterRejection,
): Promise<RouterRejection> {
  try {
    await promise;
  } catch (err) {
    if (isRejection(err)) return err;

    throw err;
  }

  throw new Error('Expected transition to reject');
}

interface TestService {
  readonly prefix: string;
}

type DualContext = typeof Context & {
  GenericTag?: (id: string) => any;
};

// Effect 4 uses Context.Service; Effect 3 uses Context.GenericTag.
function makeTag(id: string): any {
  const compat: DualContext = Context;

  if (compat.GenericTag) {
    return compat.GenericTag(id);
  }

  return Context.Service(id);
}

interface LoggedEntry {
  readonly isError: boolean;
  readonly message: unknown;
  readonly cause: string;
}

type DualLogger = typeof Logger & {
  replace?: (
    self: Logger.Logger<unknown, unknown>,
    that: Logger.Logger<unknown, unknown>,
  ) => Layer.Layer<never>;
};

type DualLogLevel = typeof LogLevel & {
  readonly Error?: LogLevel.LogLevel;
};

function makeTestLogger() {
  const entries: LoggedEntry[] = [];
  const compatLogger: DualLogger = Logger;
  const compatLogLevel: DualLogLevel = LogLevel;
  const errorLevel: LogLevel.LogLevel = compatLogLevel.Error ?? 'Error';

  const logger = Logger.make((options) => {
    entries.push({
      isError: options.logLevel === errorLevel,
      message: options.message,
      cause: String(options.cause),
    });
  });

  const layer = compatLogger.replace
    ? compatLogger.replace(Logger.defaultLogger, logger)
    : Logger.layer([logger]);

  return { entries, layer };
}

interface RecordedSpan {
  readonly name: string;
  readonly parentName: string | undefined;
  ended: boolean;
  ok: boolean | undefined;
}

function readParentName(
  parent:
    | Option.Option<{ readonly name?: string }>
    | { readonly name?: string }
    | undefined,
): string | undefined {
  if (!parent) return undefined;

  if (Option.isOption(parent)) {
    return Option.isSome(parent) ? parent.value.name : undefined;
  }

  return parent.name;
}

type FakeSpanNodes =
  | { readonly _tag: 'Started'; readonly startTime: bigint }
  | {
      readonly _tag: 'Span';
      readonly name: string;
      readonly spanId: string;
      readonly traceId: string;
      readonly sampled: boolean;
      readonly parent: any;
      readonly context: any;
      readonly links: any;
      readonly kind: any;
      readonly attributes: Map<string, unknown>;
      readonly status: any;
      readonly end: (endTime: bigint, exit: Exit.Exit<any, any>) => void;
      readonly attribute: () => void;
      readonly event: () => void;
      readonly addLinks: () => void;
    };

const FakeSpanNodes = Data.taggedEnum<FakeSpanNodes>();

// Effect 4 passes a single options object to Tracer.span; Effect 3 passes positional args and requires Tracer.context.
function makeTestTracer() {
  const spans: RecordedSpan[] = [];
  const isEffect3 = !('NativeSpan' in Tracer);

  const spanImpl = (first: any, ...rest: any[]): any => {
    const name: string = isEffect3 ? first : first.name;
    const parent = isEffect3 ? rest[0] : first.parent;
    const context = isEffect3 ? rest[1] : first.annotations;
    const links = isEffect3 ? rest[2] : first.links;
    const startTime: bigint = isEffect3 ? rest[3] : first.startTime;
    const kind = isEffect3 ? rest[4] : first.kind;

    const record: RecordedSpan = {
      name,
      parentName: readParentName(parent),
      ended: false,
      ok: undefined,
    };

    spans.push(record);

    return FakeSpanNodes.Span({
      name,
      spanId: `span-${spans.length}`,
      traceId: 'trace-test',
      sampled: true,
      parent,
      context,
      links,
      kind,
      attributes: new Map(),
      status: FakeSpanNodes.Started({ startTime }),
      end(_endTime: bigint, exit: Exit.Exit<any, any>) {
        record.ended = true;
        record.ok = Exit.isSuccess(exit);
      },
      attribute() {},
      event() {},
      addLinks() {},
    });
  };

  // SAFETY: Effect 3 and Effect 4 declare different Tracer.make parameter shapes.
  const tracer = Tracer.make(
    (isEffect3
      ? {
          span: spanImpl,
          context: (f: () => any) => f(),
        }
      : { span: spanImpl }) as any,
  );

  return { spans, tracer };
}

function defineHookSuite<
  TRouter extends HookRouter & TransitionStatusRouter & GoRouter,
>(adapter: CoreAdapter<TRouter>) {
  describe(`transition hooks (${adapter.name})`, () => {
    it('runs lifecycle hooks in core order with transition and state arguments', async () => {
      const router = adapter.createRouter();
      await routerGo(router, 'b.child', { id: '1' });

      const events: string[] = [];
      const reg = openScope();

      await reg.run(
        Effect.all([
          onBefore(router, { to: 'b' }, (t) =>
            Effect.sync(() => {
              events.push(`before:${t.to().name}`);
            }),
          ),
          onStart(router, { to: 'b' }, (t) =>
            Effect.sync(() => {
              events.push(`start:${t.to().name}`);
            }),
          ),
          onExit(router, { exiting: 'b.child' }, (_t, s) =>
            Effect.sync(() => {
              events.push(`exit:${s.name}`);
            }),
          ),
          onRetain(router, { retained: 'b' }, (_t, s) =>
            Effect.sync(() => {
              events.push(`retain:${s.name}`);
            }),
          ),
          onEnter(router, { entering: 'a' }, (_t, s) =>
            Effect.sync(() => {
              events.push(`enter:${s.name}`);
            }),
          ),
          onFinish(router, { to: 'b' }, (t) =>
            Effect.sync(() => {
              events.push(`finish:${t.to().name}`);
            }),
          ),
        ]),
      );

      await routerGo(router, 'b', { id: '1' });
      await routerGo(router, 'a');

      expect(events).toEqual([
        'before:b',
        'start:b',
        'exit:b.child',
        'retain:b',
        'finish:b',
        'enter:a',
      ]);

      await reg.close();
    });

    it('forwards HookRegOptions (priority and invokeLimit) and supports async Effects', async () => {
      const router = adapter.createRouter();
      const order: string[] = [];
      const reg = openScope();

      await reg.run(
        Effect.all([
          onBefore(
            router,
            { to: 'a' },
            () =>
              Effect.promise(async () => {
                await tick();
                order.push('low');
              }),
            { priority: 1 },
          ),
          onBefore(
            router,
            { to: 'a' },
            () =>
              Effect.sync(() => {
                order.push('high-once');
              }),
            { priority: 10, invokeLimit: 1 },
          ),
        ]),
      );

      await routerGo(router, 'a');
      await routerGo(router, 'b', { id: '1' });
      await routerGo(router, 'a');

      expect(order).toEqual(['high-once', 'low', 'low']);

      await reg.close();
    });

    it('aborts with abort() without setting errorRef', async () => {
      const router = adapter.createRouter();
      const errRef = errorRef(router);
      const reg = openScope();

      await reg.run(
        onBefore(router, { to: 'a' }, () => Effect.succeed(abort())),
      );

      await expect(adapter.go(router, 'a')).rejects.toMatchObject({
        type: RejectType.ABORTED,
      });
      expect(adapter.currentName(router)).toBe('');
      expect(Effect.runSync(SubscriptionRef.get(errRef))).toBeUndefined();

      await reg.close();
    });

    it('redirects with redirect(to, params, options) and redirect(targetState)', async () => {
      const router = adapter.createRouter();
      const reg = openScope();

      await reg.run(
        Effect.all([
          onBefore(router, { to: 'a' }, () =>
            Effect.succeed(redirect('b', { id: '42' })),
          ),
          onEnter(router, { entering: 'b' }, (t) =>
            Effect.gen(function* () {
              yield* Effect.void;

              if (t.to().name === 'b' && t.params().id === '42') {
                return redirect(
                  t.router.stateService.target('b.child', { id: '42' }),
                );
              }

              return undefined;
            }),
          ),
        ]),
      );

      await routerGo(router, 'a');
      expect(adapter.currentName(router)).toBe('b.child');
      expect(adapter.currentParam(router, 'id')).toBe('42');

      await reg.close();
    });

    it('turns an invalid redirect target option throw into RejectType.ERROR', async () => {
      const router = adapter.createRouter();
      const reg = openScope();

      await reg.run(
        onBefore(router, { to: 'a' }, () =>
          Effect.succeed(
            redirect('b', { id: '1' }, { reload: 'missing-state' }),
          ),
        ),
      );

      await expect(adapter.go(router, 'a')).rejects.toMatchObject({
        type: RejectType.ERROR,
      });

      await reg.close();
    });

    it('maps domain failures, defects, and sync callback throws to RejectType.ERROR with the value as detail and the Cause beside it', async () => {
      const router = adapter.createRouter();
      const errRef = errorRef(router);
      const reg = openScope();

      const domainFailure = { reason: 'forbidden' } as const;
      const defectError = new Error('unexpected defect');
      const syncError = new Error('sync throw');

      await reg.run(
        Effect.all([
          onEnter(router, { entering: 'a' }, () => Effect.fail(domainFailure)),
          onBefore(router, { to: 'b' }, (t) => {
            if (t.params().id === 'defect') return Effect.die(defectError);

            if (t.params().id === 'spoof') {
              return Effect.fail(adapter.makeAbortedRejection());
            }

            throw syncError;
          }),
        ]),
      );

      const failRejection = await catchRejection(
        adapter.go(router, 'a'),
        adapter.isRejection,
      );

      expect(failRejection.type).toBe(RejectType.ERROR);
      expect(failRejection.detail).toBe(domainFailure);
      expect(Cause.squash(assertCause(failRejection))).toBe(domainFailure);
      expect(Effect.runSync(SubscriptionRef.get(errRef))).toBe(failRejection);

      const defectRejection = await catchRejection(
        adapter.go(router, 'b', { id: 'defect' }),
        adapter.isRejection,
      );

      expect(defectRejection.type).toBe(RejectType.ERROR);
      expect(defectRejection.detail).toBe(defectError);
      expect(Cause.squash(assertCause(defectRejection))).toBe(defectError);

      // Failing with a core Rejection still lands as ERROR, never spoofing ABORTED.
      const spoofRejection = await catchRejection(
        adapter.go(router, 'b', { id: 'spoof' }),
        adapter.isRejection,
      );

      expect(spoofRejection.type).toBe(RejectType.ERROR);
      expect(spoofRejection.detail).toBeInstanceOf(Error);
      expect(adapter.isRejection(spoofRejection.detail)).toBe(false);
      expect(
        adapter.isRejection(Cause.squash(assertCause(spoofRejection))),
      ).toBe(true);

      const syncRejection = await catchRejection(
        adapter.go(router, 'b', { id: 'sync' }),
        adapter.isRejection,
      );

      expect(syncRejection.type).toBe(RejectType.ERROR);
      expect(syncRejection.detail).toBe(syncError);
      expect(Cause.squash(assertCause(syncRejection))).toBe(syncError);

      await reg.close();
    });

    it('maps self-interruption (Effect.interrupt) to RejectType.ABORTED', async () => {
      const router = adapter.createRouter();
      const reg = openScope();

      await reg.run(onEnter(router, { entering: 'a' }, () => Effect.interrupt));

      await expect(adapter.go(router, 'a')).rejects.toMatchObject({
        type: RejectType.ABORTED,
      });

      await reg.close();
    });

    it('interrupts an in-flight async hook promptly when superseded by a newer transition', async () => {
      const router = adapter.createRouter();
      const started = makeSignal();
      const finalized = makeSignal();
      const events: string[] = [];
      const reg = openScope();

      await reg.run(
        onEnter(router, { entering: 'a' }, () =>
          Effect.scoped(
            Effect.gen(function* () {
              yield* Effect.addFinalizer(() =>
                Effect.gen(function* () {
                  events.push('finalized:a');
                  yield* finalized.trigger;
                }),
              );
              events.push('started:a');
              yield* started.trigger;
              yield* Effect.never;
            }),
          ),
        ),
      );

      const first = adapter.go(router, 'a');
      await started.wait();

      // Ignored SameAsPending must NOT interrupt the in-flight hook.
      const duplicate = adapter.go(router, 'a');
      await tick();
      expect(events).toEqual(['started:a']);

      // Superseding transition to 'b' interrupts 'a' immediately.
      const second = adapter.go(router, 'b', { id: '2' });
      await finalized.wait();

      await expect(first).rejects.toMatchObject({
        type: RejectType.SUPERSEDED,
      });
      await duplicate;
      await second;

      expect(adapter.currentName(router)).toBe('b');
      expect(events).toEqual(['started:a', 'finalized:a']);

      await reg.close();
    });

    it('interrupts an in-flight onBefore hook once a newer transition succeeds, and not before', async () => {
      const router = adapter.createRouter();
      const started = makeSignal();
      const finalized = makeSignal();
      const entering = makeSignal();
      const enterGate = makeSignal();
      let interrupted = false;
      const reg = openScope();

      await reg.run(
        onBefore(router, { to: 'a' }, () =>
          Effect.gen(function* () {
            yield* started.trigger;
            yield* Effect.never;
          }).pipe(
            Effect.ensuring(
              Effect.suspend(() => {
                interrupted = true;

                return finalized.trigger;
              }),
            ),
          ),
        ),
      );
      await reg.run(
        onEnter(router, { entering: 'b' }, () =>
          Effect.flatMap(entering.trigger, () =>
            Effect.promise(() => enterGate.wait()),
          ),
        ),
      );

      const first = adapter.go(router, 'a');
      await started.wait();

      const second = adapter.go(router, 'b', { id: '1' });
      await entering.wait();
      await tick();
      expect(interrupted).toBe(false);

      await Effect.runPromise(enterGate.trigger);
      await finalized.wait();

      // BEFORE hooks skip core's RUN-only supersede check, so the hook rejects with the router's own supersede.
      await expect(first).rejects.toMatchObject({
        type: RejectType.SUPERSEDED,
      });
      await second;
      expect(adapter.currentName(router)).toBe('b');

      await reg.close();
    });

    it('interrupts an in-flight hook promptly on transition.abort() and restores abort()', async () => {
      const router = adapter.createRouter();
      const started = makeSignal();
      const finalized = makeSignal();
      let capturedTransition: HookTransition | undefined;
      const reg = openScope();

      await reg.run(
        onEnter(router, { entering: 'a' }, (t) =>
          Effect.gen(function* () {
            capturedTransition = t;
            yield* started.trigger;
            yield* Effect.never;
          }).pipe(Effect.ensuring(finalized.trigger)),
        ),
      );

      const nav = adapter.go(router, 'a');
      await started.wait();

      capturedTransition!.abort();
      await finalized.wait();

      await expect(nav).rejects.toMatchObject({ type: RejectType.ABORTED });
      expect(
        Object.prototype.hasOwnProperty.call(capturedTransition!, 'abort'),
      ).toBe(false);

      await reg.close();
    });

    it('preserves an own transition.abort property when restoring', async () => {
      const router = adapter.createRouter();
      const started = makeSignal();
      let ownAbortCalled = 0;
      let customAbort: (() => void) | undefined;
      let targetTransition: HookTransition | undefined;
      const reg = openScope();

      adapter.onCreateRaw(router, (t) => {
        const protoAbort = t.abort;

        customAbort = function (this: HookTransition) {
          ownAbortCalled += 1;
          protoAbort.call(this);
        };

        t.abort = customAbort;
      });

      await reg.run(
        onEnter(router, { entering: 'a' }, (t) =>
          Effect.gen(function* () {
            targetTransition = t;
            yield* started.trigger;
            yield* Effect.never;
          }),
        ),
      );

      const nav = adapter.go(router, 'a');
      await started.wait();
      targetTransition!.abort();

      await expect(nav).rejects.toMatchObject({ type: RejectType.ABORTED });
      expect(ownAbortCalled).toBe(1);
      expect(targetTransition!.abort).toBe(customAbort);

      // A later wrapper installed on transition.abort is left intact when cleaning up,
      // and an abort wrapper that skips setting _aborted does not cancel the hook.
      const router2 = adapter.createRouter();
      const started2 = makeSignal();
      const release2 = makeSignal();
      let trans2: HookTransition | undefined;
      let wrappedOriginal = 0;

      adapter.onCreateRaw(router2, (t) => {
        t.abort = () => {
          wrappedOriginal += 1;
        };
      });

      const reg2 = openScope();

      await reg2.run(
        onEnter(router2, { entering: 'a' }, (t) =>
          Effect.gen(function* () {
            trans2 = t;
            yield* started2.trigger;
            yield* Effect.promise(() => release2.wait());
          }),
        ),
      );

      const nav2 = adapter.go(router2, 'a');
      await started2.wait();

      // Calling abort when underlying abort does not mark _aborted leaves the hook running.
      trans2!.abort();
      expect(wrappedOriginal).toBe(1);

      const wrapped = trans2!.abort;

      const laterWrapper = () => wrapped.call(trans2!);
      trans2!.abort = laterWrapper;

      await Effect.runPromise(release2.trigger);
      await nav2;
      expect(trans2!.abort).toBe(laterWrapper);

      await reg2.close();
      await reg.close();
    });

    it('interrupts an in-flight hook promptly when navigating back to the current state (SameAsCurrent)', async () => {
      const router = adapter.createRouter();
      await routerGo(router, 'a');

      const started = makeSignal();
      const finalized = makeSignal();
      const reg = openScope();

      await reg.run(
        onEnter(router, { entering: 'b' }, () =>
          Effect.gen(function* () {
            yield* started.trigger;
            yield* Effect.never;
          }).pipe(Effect.ensuring(finalized.trigger)),
        ),
      );

      const toB = adapter.go(router, 'b', { id: '1' });
      await started.wait();

      // Going back to active state 'a' causes core's ignoredHook to call pending.abort().
      await routerGo(router, 'a');
      await finalized.wait();

      await expect(toB).rejects.toMatchObject({ type: RejectType.ABORTED });
      expect(adapter.currentName(router)).toBe('a');

      await reg.close();
    });

    it('handles synchronous transition.abort() inside both sync and async hooks', async () => {
      const router = adapter.createRouter();
      const finalized = makeSignal();
      const reg = openScope();

      await reg.run(
        Effect.all([
          onEnter(router, { entering: 'a' }, (t) =>
            Effect.sync(() => {
              t.abort();
            }),
          ),
          onEnter(router, { entering: 'b' }, (t) =>
            Effect.gen(function* () {
              yield* Effect.sync(() => {
                t.abort();
              });
              yield* Effect.never;
            }).pipe(Effect.ensuring(finalized.trigger)),
          ),
        ]),
      );

      await expect(adapter.go(router, 'a')).rejects.toMatchObject({
        type: RejectType.ABORTED,
      });

      const navB = adapter.go(router, 'b', { id: '1' });
      await finalized.wait();
      await expect(navB).rejects.toMatchObject({ type: RejectType.ABORTED });

      await reg.close();
    });

    it('handles re-entrant transitions started from inside both sync and async hooks', async () => {
      const router = adapter.createRouter();
      const finalized = makeSignal();
      const reg = openScope();

      await reg.run(
        Effect.all([
          onEnter(router, { entering: 'a' }, () =>
            Effect.gen(function* () {
              yield* Effect.sync(() => {
                void adapter.go(router, 'b', { id: '1' });
              });
              yield* Effect.never;
            }).pipe(Effect.ensuring(finalized.trigger)),
          ),
          onEnter(router, { entering: 'b' }, (t) =>
            Effect.sync(() => {
              if (t.params().id === 'reentrant-sync') {
                void adapter.go(router, 'b.child', { id: '2' });
              }
            }),
          ),
        ]),
      );

      const first = adapter.go(router, 'a');
      await finalized.wait();
      await expect(first).rejects.toMatchObject({
        type: RejectType.SUPERSEDED,
      });
      await tick();
      expect(adapter.currentName(router)).toBe('b');
      expect(adapter.currentParam(router, 'id')).toBe('1');

      const second = adapter.go(router, 'b', { id: 'reentrant-sync' });
      await expect(second).rejects.toMatchObject({
        type: RejectType.SUPERSEDED,
      });
      await tick();
      expect(adapter.currentName(router)).toBe('b.child');
      expect(adapter.currentParam(router, 'id')).toBe('2');

      await reg.close();
    });

    it('interrupts in-flight hooks on router.dispose() and deregisters them', async () => {
      const router = adapter.createRouter();
      const started = makeSignal();
      const finalized = makeSignal();
      const reg = openScope();

      await reg.run(
        onEnter(router, { entering: 'a' }, () =>
          Effect.gen(function* () {
            yield* started.trigger;
            yield* Effect.never;
          }).pipe(Effect.ensuring(finalized.trigger)),
        ),
      );

      const nav = adapter.go(router, 'a');
      await started.wait();

      adapter.dispose(router);
      await finalized.wait();

      await expect(nav).rejects.toMatchObject({ type: RejectType.ABORTED });

      await reg.close();
    });

    it('deregisters hooks, waits for async finalizers, and aborts the transition when caller Scope closes mid-hook', async () => {
      const router = adapter.createRouter();
      const onStartBefore = adapter.hookCount(router, 'onStart');
      const onCreateBefore = adapter.hookCount(router, 'onCreate');
      const onEnterBefore = adapter.hookCount(router, 'onEnter');

      const started = makeSignal();
      let finalizerDone = false;
      const reg = openScope();

      await reg.run(
        onEnter(router, { entering: 'a' }, () =>
          Effect.gen(function* () {
            yield* started.trigger;
            yield* Effect.never;
          }).pipe(
            Effect.ensuring(
              Effect.promise(async () => {
                await new Promise((r) => setTimeout(r, 15));
                finalizerDone = true;
              }),
            ),
          ),
        ),
      );

      const nav = adapter.go(router, 'a');
      await started.wait();

      await reg.close();

      expect(finalizerDone).toBe(true);
      await expect(nav).rejects.toMatchObject({ type: RejectType.ABORTED });

      expect(adapter.hookCount(router, 'onStart')).toBe(onStartBefore);
      expect(adapter.hookCount(router, 'onCreate')).toBe(onCreateBefore);
      expect(adapter.hookCount(router, 'onEnter')).toBe(onEnterBefore);

      await routerGo(router, 'a');
      expect(adapter.currentName(router)).toBe('a');
    });

    it('keeps shared tracker active across multiple registrations until the last scope closes', async () => {
      const router = adapter.createRouter();
      const onStartBefore = adapter.hookCount(router, 'onStart');

      const reg1 = openScope();
      const reg2 = openScope();
      const started = makeSignal();
      const finalized = makeSignal();

      await reg1.run(onBefore(router, { to: 'a' }, () => Effect.void));
      await reg2.run(
        onEnter(router, { entering: 'a' }, () =>
          Effect.gen(function* () {
            yield* started.trigger;
            yield* Effect.never;
          }).pipe(Effect.ensuring(finalized.trigger)),
        ),
      );

      await reg1.close();
      expect(adapter.hookCount(router, 'onStart')).toBe(onStartBefore + 1);

      const navA = adapter.go(router, 'a');
      await started.wait();
      const navB = adapter.go(router, 'b', { id: '1' });
      await finalized.wait();

      await expect(navA).rejects.toMatchObject({ type: RejectType.SUPERSEDED });
      await navB;

      await reg2.close();
      expect(adapter.hookCount(router, 'onStart')).toBe(onStartBefore);
    });

    it('runs onSuccess and onError post-settle hooks, logs failures without breaking core, and cleans up on scope close and dispose', async () => {
      const router = adapter.createRouter();
      const logger = makeTestLogger();
      const events: string[] = [];
      const asyncStarted = makeSignal();
      const asyncFinDone = makeSignal();
      const errLogged = makeSignal();
      const defectLogged = makeSignal();
      const reg = openScope();

      await reg.run(
        Effect.all([
          onSuccess(router, { to: 'a' }, (t) =>
            Effect.sync(() => {
              events.push(`success:${t.to().name}`);
            }),
          ),
          onSuccess(router, { to: 'b.child' }, () =>
            Effect.gen(function* () {
              yield* defectLogged.trigger;

              return yield* Effect.die(new Error('post-settle-defect'));
            }),
          ),
          onSuccess(router, { to: 'b' }, () =>
            Effect.gen(function* () {
              yield* asyncStarted.trigger;
              yield* Effect.never;
            }).pipe(Effect.ensuring(asyncFinDone.trigger)),
          ),
          onError(router, { to: 'a' }, (t) =>
            Effect.gen(function* () {
              events.push(`error:${t.error()?.type}`);
              yield* errLogged.trigger;

              return yield* Effect.fail('post-settle-failure');
            }),
          ),
          onBefore(router, { to: 'a' }, () =>
            events.length === 1 ? Effect.succeed(abort()) : Effect.void,
          ),
        ]).pipe(Effect.provide(logger.layer)),
      );

      await routerGo(router, 'a');
      expect(events).toEqual(['success:a']);

      await expect(
        adapter.go(router, 'a', {}, { reload: true }),
      ).rejects.toMatchObject({ type: RejectType.ABORTED });
      await errLogged.wait();
      await tick();

      expect(events).toEqual(['success:a', `error:${RejectType.ABORTED}`]);
      expect(
        logger.entries.some(
          (e) => e.isError && e.cause.includes('post-settle-failure'),
        ),
      ).toBe(true);

      // Subsequent transition does NOT interrupt an in-flight onSuccess fiber.
      await routerGo(router, 'b', { id: '1' });
      await asyncStarted.wait();
      await routerGo(router, 'b.child', { id: '1' });
      await defectLogged.wait();
      await tick();

      expect(
        logger.entries.some(
          (e) => e.isError && e.cause.includes('post-settle-defect'),
        ),
      ).toBe(true);

      const errorCountBeforeClose = logger.entries.filter(
        (e) => e.isError,
      ).length;

      await reg.close();
      await asyncFinDone.wait();
      expect(logger.entries.filter((e) => e.isError).length).toBe(
        errorCountBeforeClose,
      );

      // Also verify router.dispose interrupts an in-flight settled hook fiber.
      const router2 = adapter.createRouter();
      const started2 = makeSignal();
      const fin2 = makeSignal();
      const reg2 = openScope();

      await reg2.run(
        onSuccess(router2, { to: 'a' }, () =>
          Effect.gen(function* () {
            yield* started2.trigger;
            yield* Effect.never;
          }).pipe(Effect.ensuring(fin2.trigger)),
        ),
      );

      await routerGo(router2, 'a');
      await started2.wait();
      adapter.dispose(router2);
      await fin2.wait();
      await reg2.close();
    });

    it('captures caller services and composes cleanly with Effect.withSpan without duplicating spans', async () => {
      const router = adapter.createRouter();
      const ServiceTag = makeTag('TestService');
      const { spans, tracer } = makeTestTracer();
      const seen: string[] = [];
      const reg = openScope();

      // SAFETY: `makeTag` provides a dual-major service tag satisfied by `provideService` below.
      const registration = Effect.all([
        onBefore(router, { to: 'a' }, () =>
          Effect.gen(function* () {
            const svc: TestService = yield* ServiceTag;
            seen.push(`${svc.prefix}:a`);
          }),
        ),
        onBefore(router, { to: 'b' }, (t) =>
          Effect.gen(function* () {
            if (t.params().id === 'redir') return redirect('a');

            if (t.params().id === 'abort') return abort();

            if (t.params().id === 'fail') return yield* Effect.fail('boom');

            return undefined;
          }).pipe(Effect.withSpan('guard-b')),
        ),
      ]).pipe(
        Effect.provideService(ServiceTag, { prefix: 'svc' }),
        Effect.withTracer(tracer),
      ) as Effect.Effect<void, never, Scope.Scope>;

      await reg.run(registration);

      await routerGo(router, 'a');
      expect(seen).toEqual(['svc:a']);
      expect(spans).toEqual([]);

      await routerGo(router, 'b', { id: 'redir' });
      await expect(
        adapter.go(router, 'b', { id: 'abort' }),
      ).rejects.toMatchObject({ type: RejectType.ABORTED });
      await expect(
        adapter.go(router, 'b', { id: 'fail' }),
      ).rejects.toMatchObject({ type: RejectType.ERROR });

      expect(spans).toEqual([
        { name: 'guard-b', parentName: undefined, ended: true, ok: true },
        { name: 'guard-b', parentName: undefined, ended: true, ok: true },
        { name: 'guard-b', parentName: undefined, ended: true, ok: false },
      ]);

      await reg.close();
    });

    it('produces no unhandled rejections across abort, supersede, error, and scope close', async () => {
      const unhandled: unknown[] = [];

      const onUnhandled: NodeJS.UnhandledRejectionListener = (reason) => {
        unhandled.push(reason);
      };

      process.on('unhandledRejection', onUnhandled);

      try {
        const router = adapter.createRouter();
        const started = makeSignal();
        const reg = openScope();

        await reg.run(
          Effect.all([
            onBefore(router, { to: 'a' }, () => Effect.fail('boom')),
            onEnter(router, { entering: 'b' }, () =>
              Effect.gen(function* () {
                yield* started.trigger;
                yield* Effect.never;
              }),
            ),
          ]),
        );

        await expect(adapter.go(router, 'a')).rejects.toMatchObject({
          type: RejectType.ERROR,
        });

        const navB = adapter.go(router, 'b', { id: '1' });
        await started.wait();
        await reg.close();
        await expect(navB).rejects.toMatchObject({ type: RejectType.ABORTED });

        await tick();
        await tick();
        expect(unhandled).toEqual([]);
      } finally {
        process.off('unhandledRejection', onUnhandled);
      }
    });

    it('does not supersede a newer transition still in onBefore when an older transition starts', async () => {
      const router = adapter.createRouter();
      const enteredA = makeSignal();
      const enteredB = makeSignal();
      const gateA = makeSignal();
      const gateB = makeSignal();
      const reg = openScope();

      await reg.run(
        onBefore(router, {}, (t) => {
          if (t.to().name === 'a') {
            return Effect.gen(function* () {
              yield* enteredA.trigger;
              yield* Effect.promise(() => gateA.wait());
            });
          }

          return Effect.gen(function* () {
            yield* enteredB.trigger;
            yield* Effect.promise(() => gateB.wait());
          });
        }),
      );

      const first = adapter.go(router, 'a');
      const second = adapter.go(router, 'b', { id: '1' });

      await enteredA.wait();
      await enteredB.wait();

      // Older transition finishes onBefore first; newer transition in onBefore must survive.
      await Effect.runPromise(gateA.trigger);
      await first;
      expect(adapter.currentName(router)).toBe('a');

      await Effect.runPromise(gateB.trigger);
      await second;
      expect(adapter.currentName(router)).toBe('b');

      await reg.close();
    });

    it('does not supersede a newer transition still in onBefore when an older navigation redirects and starts', async () => {
      const router = adapter.createRouter([{ name: 'c', url: '/c' }]);
      const enteredA = makeSignal();
      const enteredB = makeSignal();
      const gateA = makeSignal();
      const gateB = makeSignal();
      const reg = openScope();

      await reg.run(
        onBefore(router, {}, (t) => {
          if (t.to().name === 'a') {
            return Effect.gen(function* () {
              yield* enteredA.trigger;
              yield* Effect.promise(() => gateA.wait());

              return redirect('c');
            });
          }

          if (t.to().name === 'b') {
            return Effect.gen(function* () {
              yield* enteredB.trigger;
              yield* Effect.promise(() => gateB.wait());
            });
          }

          return Effect.void;
        }),
      );

      const first = adapter.go(router, 'a');
      const second = adapter.go(router, 'b', { id: '1' });

      await enteredA.wait();
      await enteredB.wait();

      await Effect.runPromise(gateA.trigger);
      await first;
      expect(adapter.currentName(router)).toBe('c');

      await Effect.runPromise(gateB.trigger);
      await second;
      expect(adapter.currentName(router)).toBe('b');

      await reg.close();
    });

    it('supersedes a newer transition already in RUN if an older transition starts after it', async () => {
      const router = adapter.createRouter();
      const plainBeforeGate = makeSignal();
      const enteredRunB = makeSignal();
      const finalizedB = makeSignal();
      const reg = openScope();

      adapter.onBeforeRaw(router, { to: 'a' }, () => plainBeforeGate.wait());

      await reg.run(
        onEnter(router, { entering: 'b' }, () =>
          Effect.gen(function* () {
            yield* enteredRunB.trigger;
            yield* Effect.never;
          }).pipe(Effect.ensuring(finalizedB.trigger)),
        ),
      );

      const older = adapter.go(router, 'a');
      const newer = adapter.go(router, 'b', { id: '1' });

      await enteredRunB.wait();
      await Effect.runPromise(plainBeforeGate.trigger);

      await finalizedB.wait();
      await expect(newer).rejects.toMatchObject({
        type: RejectType.SUPERSEDED,
      });
      await older;
      expect(adapter.currentName(router)).toBe('a');

      await reg.close();
    });

    it('pins that an older navigation paused in an earlier plain onBefore before its Effect onBefore starts still wins', async () => {
      const router = adapter.createRouter([{ name: 'd', url: '/d' }]);
      const plainBeforeStarted = makeSignal();
      const plainBeforeGate = makeSignal();
      let effectBeforeRan = false;
      const reg = openScope();

      adapter.onBeforeRaw(
        router,
        { to: 'd' },
        async () => {
          await Effect.runPromise(plainBeforeStarted.trigger);
          await plainBeforeGate.wait();
        },
        { priority: 10 },
      );

      await reg.run(
        onBefore(router, { to: 'd' }, () =>
          Effect.sync(() => {
            effectBeforeRan = true;
          }),
        ),
      );

      const navD = adapter.go(router, 'd');
      await plainBeforeStarted.wait();

      const navB = adapter.go(router, 'b', { id: '1' });
      await expect(navB).resolves.toMatchObject({ name: 'b' });
      expect(adapter.currentName(router)).toBe('b');

      await Effect.runPromise(plainBeforeGate.trigger);
      await expect(navD).resolves.toMatchObject({ name: 'd' });
      expect(effectBeforeRan).toBe(true);
      expect(adapter.currentName(router)).toBe('d');

      await reg.close();
    });

    it('pins that an older navigation paused in a later plain onBefore after its Effect onBefore finished still wins', async () => {
      const router = adapter.createRouter([{ name: 'd', url: '/d' }]);
      const plainBeforeStarted = makeSignal();
      const plainBeforeGate = makeSignal();
      let effectBeforeRan = false;
      const reg = openScope();

      adapter.onBeforeRaw(
        router,
        { to: 'd' },
        async () => {
          await Effect.runPromise(plainBeforeStarted.trigger);
          await plainBeforeGate.wait();
        },
        { priority: -10 },
      );

      await reg.run(
        onBefore(router, { to: 'd' }, () =>
          Effect.sync(() => {
            effectBeforeRan = true;
          }),
        ),
      );

      const navD = adapter.go(router, 'd');
      await plainBeforeStarted.wait();

      const navB = adapter.go(router, 'b', { id: '1' });
      await expect(navB).resolves.toMatchObject({ name: 'b' });
      expect(adapter.currentName(router)).toBe('b');

      await Effect.runPromise(plainBeforeGate.trigger);
      await expect(navD).resolves.toMatchObject({ name: 'd' });
      expect(effectBeforeRan).toBe(true);
      expect(adapter.currentName(router)).toBe('d');

      await reg.close();
    });

    it('settles promptly on supersede, onBefore cancel, and transition.abort() without waiting for hook finalizers', async () => {
      // RUN-phase supersede settles promptly as SUPERSEDED without waiting for finalizers.
      const runRouter = adapter.createRouter();
      const runStarted = makeSignal();
      const runFinStarted = makeSignal();
      const runFinGate = makeSignal();
      const runFinDoneSignal = makeSignal();
      let runFinDone = false;
      const runReg = openScope();

      await runReg.run(
        onEnter(runRouter, { entering: 'a' }, () =>
          Effect.gen(function* () {
            yield* runStarted.trigger;
            yield* Effect.never;
          }).pipe(
            Effect.ensuring(
              Effect.gen(function* () {
                yield* runFinStarted.trigger;
                yield* Effect.promise(() => runFinGate.wait());
                runFinDone = true;
                yield* runFinDoneSignal.trigger;
              }),
            ),
          ),
        ),
      );

      try {
        const first = adapter.go(runRouter, 'a');
        await runStarted.wait();

        const second = adapter.go(runRouter, 'b', { id: '1' });
        await expect(first).rejects.toMatchObject({
          type: RejectType.SUPERSEDED,
        });
        await second;
        expect(runFinDone).toBe(false);

        await runFinStarted.wait();
        await Effect.runPromise(runFinGate.trigger);
        await runFinDoneSignal.wait();
        expect(runFinDone).toBe(true);
      } finally {
        await Effect.runPromise(runFinGate.trigger);
        await runReg.close();
      }

      // BEFORE-phase cancel by a newer transition that succeeded settles promptly as SUPERSEDED without waiting for finalizers.
      const router = adapter.createRouter();
      const started = makeSignal();
      const finStarted = makeSignal();
      const finGate = makeSignal();
      const finDoneSignal = makeSignal();
      let finDone = false;
      const reg = openScope();

      await reg.run(
        onBefore(router, { to: 'a' }, () =>
          Effect.gen(function* () {
            yield* started.trigger;
            yield* Effect.never;
          }).pipe(
            Effect.ensuring(
              Effect.gen(function* () {
                yield* finStarted.trigger;
                yield* Effect.promise(() => finGate.wait());
                finDone = true;
                yield* finDoneSignal.trigger;
              }),
            ),
          ),
        ),
      );

      try {
        const first = adapter.go(router, 'a');
        await started.wait();

        const second = adapter.go(router, 'b', { id: '1' });
        await expect(first).rejects.toMatchObject({
          type: RejectType.SUPERSEDED,
        });
        await second;
        expect(finDone).toBe(false);

        await finStarted.wait();
        await Effect.runPromise(finGate.trigger);
        await finDoneSignal.wait();
        expect(finDone).toBe(true);
      } finally {
        await Effect.runPromise(finGate.trigger);
        await reg.close();
      }

      const router2 = adapter.createRouter();
      const started2 = makeSignal();
      const abortFinGate = makeSignal();
      const reg2 = openScope();

      await reg2.run(
        onBefore(router2, { to: 'a' }, () =>
          Effect.gen(function* () {
            yield* started2.trigger;
            yield* Effect.never;
          }).pipe(Effect.ensuring(Effect.promise(() => abortFinGate.wait()))),
        ),
      );

      try {
        const nav = adapter.go(router2, 'a');
        await started2.wait();
        nav.transition!.abort();
        await expect(nav).rejects.toMatchObject({ type: RejectType.ABORTED });
      } finally {
        await Effect.runPromise(abortFinGate.trigger);
        await reg2.close();
      }
    });

    it('strips the registration parent span so hook fibers do not inherit it', async () => {
      const router = adapter.createRouter();
      const { spans, tracer } = makeTestTracer();
      const reg = openScope();
      const successDone = makeSignal();
      let beforeSpanPresent: boolean | undefined;
      let successSpanPresent: boolean | undefined;

      await reg.run(
        Effect.all([
          onBefore(router, { to: 'a' }, () =>
            Effect.gen(function* () {
              const exit = yield* Effect.exit(Effect.currentSpan);
              beforeSpanPresent = Exit.isSuccess(exit);
              yield* Effect.void.pipe(Effect.withSpan('hook-before'));
            }),
          ),
          onSuccess(router, { to: 'a' }, () =>
            Effect.gen(function* () {
              const exit = yield* Effect.exit(Effect.currentSpan);
              successSpanPresent = Exit.isSuccess(exit);
              yield* Effect.void.pipe(Effect.withSpan('hook-success'));
              yield* successDone.trigger;
            }),
          ),
        ]).pipe(Effect.withSpan('registration'), Effect.withTracer(tracer)),
      );

      await routerGo(router, 'a');
      await successDone.wait();

      expect(beforeSpanPresent).toBe(false);
      expect(successSpanPresent).toBe(false);
      expect(spans).toEqual([
        { name: 'registration', parentName: undefined, ended: true, ok: true },
        { name: 'hook-before', parentName: undefined, ended: true, ok: true },
        { name: 'hook-success', parentName: undefined, ended: true, ok: true },
      ]);

      await reg.close();
    });

    it('handles synchronous scope close inside a hook and re-entrant cancellation across sibling tasks', async () => {
      const router = adapter.createRouter();
      const reg = openScope();

      await reg.run(
        onBefore(router, { to: 'a' }, () =>
          Effect.sync(() => {
            Effect.runSync(Scope.close(reg.scope, Exit.void));
          }),
        ),
      );

      await expect(adapter.go(router, 'a')).rejects.toMatchObject({
        type: RejectType.ABORTED,
      });

      // Two concurrent tasks in the same registration where cancelling the first synchronously aborts the second.
      const router2 = adapter.createRouter();
      const started1 = makeSignal();
      const started2 = makeSignal();
      let trans2: HookTransition | undefined;
      const reg2 = openScope();

      await reg2.run(
        onBefore(router2, {}, (t) =>
          t.to().name === 'a'
            ? Effect.gen(function* () {
                yield* started1.trigger;
                yield* Effect.never;
              }).pipe(
                Effect.onInterrupt(() =>
                  Effect.sync(() => {
                    trans2?.abort();
                  }),
                ),
              )
            : Effect.gen(function* () {
                trans2 = t;
                yield* started2.trigger;
                yield* Effect.never;
              }),
        ),
      );

      const nav1 = adapter.go(router2, 'a');
      const nav2 = adapter.go(router2, 'b', { id: '1' });
      await started1.wait();
      await started2.wait();

      adapter.dispose(router2);
      await expect(nav1).rejects.toMatchObject({ type: RejectType.ABORTED });
      await expect(nav2).rejects.toMatchObject({ type: RejectType.ABORTED });

      await reg2.close();
    });
  });
}

defineHookSuite(coreAdapter);

defineHookSuite(runtimeAdapter);

describe('transition hooks compile-time outcome enforcement', () => {
  it('enforces HookOutcome and post-settle void return types on both cores without casts', () => {
    const coreRouter = coreAdapter.createRouter();
    const runtimeRouter = runtimeAdapter.createRouter();

    expectTypeOf(abort()).toEqualTypeOf<TransitionAbort>();
    expectTypeOf(redirect('a')).toEqualTypeOf<TransitionRedirect>();

    const okCoreBefore = onBefore(coreRouter, {}, () => Effect.void);
    expectTypeOf(okCoreBefore).toEqualTypeOf<
      Effect.Effect<void, never, Scope.Scope>
    >();

    const okRuntimeBefore = onBefore(runtimeRouter, {}, () => Effect.void);
    expectTypeOf(okRuntimeBefore).toEqualTypeOf<
      Effect.Effect<void, never, Scope.Scope>
    >();

    const okConditional = onEnter(runtimeRouter, {}, () =>
      Effect.gen(function* () {
        yield* Effect.void;

        if (Math.random() > 2) return abort();

        if (Math.random() > 2) return redirect('a');

        return undefined;
      }),
    );

    expectTypeOf(okConditional).toEqualTypeOf<
      Effect.Effect<void, never, Scope.Scope>
    >();

    const _typeChecks = () => {
      // @ts-expect-error -- plain booleans are not a valid HookOutcome
      onBefore(coreRouter, {}, () => Effect.succeed(false));
      // @ts-expect-error -- plain booleans are not a valid HookOutcome
      onBefore(runtimeRouter, {}, () => Effect.succeed(false));
      // @ts-expect-error -- onSuccess cannot abort
      onSuccess(coreRouter, {}, () => Effect.succeed(abort()));
      // @ts-expect-error -- onSuccess cannot abort
      onSuccess(runtimeRouter, {}, () => Effect.succeed(abort()));
      // @ts-expect-error -- onError cannot redirect
      onError(coreRouter, {}, () => Effect.succeed(redirect('a')));
      // @ts-expect-error -- onError cannot redirect
      onError(runtimeRouter, {}, () => Effect.succeed(redirect('a')));
    };

    expect(_typeChecks).toBeInstanceOf(Function);
    expectTypeOf<HookOutcome>().toEqualTypeOf<
      void | TransitionAbort | TransitionRedirect
    >();
  });
});
