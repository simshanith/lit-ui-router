import { describe, expect, expectTypeOf, it } from 'vitest';
import {
  Cause,
  Context,
  Data,
  Deferred,
  Effect,
  Exit,
  Option,
  Scope,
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
import { resolvesPlugin } from 'ui-router-runtime/resolves';
import { urlRulesPlugin as runtimeUrlRulesPlugin } from 'ui-router-runtime/url-rules';

import type {
  RouterRejection,
  RouterStateDeclaration,
} from '@repo/router-types';
import type { GoRouter } from '@tools/lit-test-env/router.ts';

import { abort, onEnter, redirect } from '../hooks.js';
import type {
  HookTransitionOf,
  ResolveRouter,
  ResolveTransition,
  ResolveInjector,
  ResolveLiteral,
  HookTransitionOptions,
} from '../hook-types.js';
import { resolve } from '../resolve.js';
import { createTestRouter, routerGo, testStates, tick } from './test-utils.js';

interface ExtraResolveState {
  readonly name: string;
  readonly url?: string;
  readonly resolve?: ResolveLiteral[];
}

interface ResolveCoreAdapter<TRouter extends ResolveRouter & GoRouter> {
  readonly name: string;
  readonly createRouter: (extra?: readonly ExtraResolveState[]) => TRouter;
  readonly registerState: (router: TRouter, state: ExtraResolveState) => void;
  readonly go: (
    router: TRouter,
    state: string,
    params?: Record<string, string>,
    options?: HookTransitionOptions,
  ) => Promise<RouterStateDeclaration>;
  readonly currentName: (router: TRouter) => string | undefined;
  readonly injectorOf: (
    transition: HookTransitionOf<TRouter>,
    state: string,
  ) => ResolveInjector;
  readonly lastSuccessful: (router: TRouter) => ResolveTransition;
  readonly hookCount: (router: TRouter, name: 'onCreate' | 'onStart') => number;
  readonly dispose: (router: TRouter) => void;
  readonly isRejection: (err: unknown) => err is RouterRejection;
  readonly onSuccessRaw: (
    router: TRouter,
    criteria: { to?: string },
    fn: (t: ResolveTransition) => void,
  ) => void;
  readonly onBeforeRaw: (
    router: TRouter,
    criteria: { to?: string },
    fn: (t: ResolveTransition) => Promise<void>,
  ) => void;
  readonly onDefaultError: (
    router: TRouter,
    handler: (err: any) => void,
  ) => void;
  readonly onExitFalseOnce: (
    router: TRouter,
    criteria: { exiting: string },
  ) => void;
}

const coreAdapter: ResolveCoreAdapter<CoreRouter> = {
  name: '@uirouter/core',
  createRouter(extra = []) {
    const router = createTestRouter([...testStates, ...extra]);
    router.stateService.defaultErrorHandler(() => {});

    return router;
  },
  registerState: (router, state) => {
    router.stateRegistry.register({ ...state });
  },
  go: (router, state, params, options) =>
    router.stateService.go(state, params, options),
  currentName: (router) => router.globals.current.name,
  injectorOf: (transition, state) => transition.injector(state),
  lastSuccessful: (router) => router.globals.successfulTransitions.peekTail(),
  hookCount: (router, name) => router.transitionService.getHooks(name).length,
  dispose: (router) => router.dispose(),
  isRejection: (err): err is RouterRejection => err instanceof CoreRejection,
  onSuccessRaw: (router, criteria, fn) => {
    router.transitionService.onSuccess(criteria, fn);
  },
  onBeforeRaw: (router, criteria, fn) => {
    router.transitionService.onBefore(criteria, fn);
  },
  onDefaultError: (router, handler) => {
    router.stateService.defaultErrorHandler(handler);
  },
  onExitFalseOnce: (router, criteria) => {
    router.transitionService.onExit(criteria, () => false, { invokeLimit: 1 });
  },
};

const runtimeAdapter: ResolveCoreAdapter<RuntimeRouter> = {
  name: 'ui-router-runtime + resolvesPlugin',
  createRouter(extra = []) {
    const router = new RuntimeRouter();
    router.plugin(runtimeMemoryLocationPlugin);
    router.plugin(runtimeUrlRulesPlugin);
    router.plugin(resolvesPlugin);
    router.stateService.defaultErrorHandler(() => {});

    for (const state of [...testStates, ...extra]) {
      router.stateRegistry.register({ ...state });
    }

    return router;
  },
  registerState: (router, state) => {
    router.stateRegistry.register({ ...state });
  },
  go: (router, state, params, options) =>
    router.stateService.go(state, params, options),
  currentName: (router) => router.globals.current.name,
  injectorOf: (transition, state) => transition.injector(state),
  lastSuccessful: (router) => router.globals.successfulTransitions.peekTail()!,
  hookCount: (router, name) => router.transitionService.getHooks(name).length,
  dispose: (router) => router.dispose(),
  isRejection: (err): err is RouterRejection => err instanceof RuntimeRejection,
  onSuccessRaw: (router, criteria, fn) => {
    router.transitionService.onSuccess(criteria, fn);
  },
  onBeforeRaw: (router, criteria, fn) => {
    router.transitionService.onBefore(criteria, fn);
  },
  onDefaultError: (router, handler) => {
    router.stateService.defaultErrorHandler(handler);
  },
  onExitFalseOnce: (router, criteria) => {
    router.transitionService.onExit(criteria, () => false, { invokeLimit: 1 });
  },
};

function assertCause(rejection: RouterRejection): Cause.Cause<unknown> {
  const { detail } = rejection;
  expect(Cause.isCause(detail)).toBe(true);

  if (!Cause.isCause(detail)) {
    throw new Error('Expected Effect Cause');
  }

  return detail;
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

interface DataApi {
  readonly load: (id: string) => Effect.Effect<string>;
}

type DualContext = typeof Context & {
  GenericTag?: (id: string) => any;
};

function makeTag(id: string): any {
  const compat: DualContext = Context;

  if (compat.GenericTag) {
    return compat.GenericTag(id);
  }

  return Context.Service(id);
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
      traceId: 'trace-resolve',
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

function defineResolveSuite<TRouter extends ResolveRouter & GoRouter>(
  adapter: ResolveCoreAdapter<TRouter>,
) {
  describe(`resolve (${adapter.name})`, () => {
    it('resolves sync and async Effects, passes transition params and state-scoped injector, and runs before state registration too', async () => {
      const router = adapter.createRouter();
      const ApiTag = makeTag('DataApi');
      const reg = openScope();

      // SAFETY: `makeTag` provides a dual-major service tag satisfied by `provideService` below.
      const registration = Effect.all([
        resolve(router, 'a', 'syncVal', () => Effect.succeed('sync-a')),
        resolve(router, 'b', 'item', (t) =>
          Effect.gen(function* () {
            const api: DataApi = yield* ApiTag;

            return yield* api.load(String(t.params().id));
          }),
        ),
        resolve(router, 'b', 'shadowed', () => Effect.succeed('from-b')),
        resolve(router, 'b.child', 'shadowed', () =>
          Effect.succeed('from-child'),
        ),
        resolve(
          router,
          'b',
          'readOwnShadow',
          (_t, injector) => Effect.sync(() => injector.get<string>('shadowed')),
          { deps: ['shadowed'] },
        ),
        resolve(
          router,
          'b.child',
          'readChildShadow',
          (_t, injector) => Effect.sync(() => injector.get<string>('shadowed')),
          { deps: ['shadowed'] },
        ),
        resolve(router, 'late', 'lateToken', () => Effect.succeed('found')),
      ]).pipe(
        Effect.provideService(ApiTag, {
          load: (id: string) =>
            Effect.promise(async () => {
              await tick();

              return `loaded:${id}`;
            }),
        }),
      ) as Effect.Effect<void, never, Scope.Scope>;

      await reg.run(registration);

      adapter.registerState(router, { name: 'late', url: '/late' });

      const seen = new Map<string, unknown>();
      adapter.onSuccessRaw(router, {}, (t) => {
        for (const token of [
          'syncVal',
          'item',
          'readOwnShadow',
          'readChildShadow',
          'lateToken',
        ]) {
          try {
            seen.set(token, t.injector().get(token));
          } catch {
            // Token not on this path.
          }
        }
      });

      await routerGo(router, 'a');
      expect(seen.get('syncVal')).toBe('sync-a');

      await routerGo(router, 'b.child', { id: '7' });
      expect(seen.get('item')).toBe('loaded:7');
      expect(seen.get('readOwnShadow')).toBe('from-b');
      expect(seen.get('readChildShadow')).toBe('from-child');

      await routerGo(router, 'late');
      expect(seen.get('lateToken')).toBe('found');

      await reg.close();
    });

    it('interoperates with plain core resolves in both directions and skips dependents when a dep fails', async () => {
      let dependentRan = false;

      const router = adapter.createRouter([
        {
          name: 'mixed',
          url: '/mixed',
          resolve: [
            {
              token: 'coreBase',
              resolveFn: () => Promise.resolve('core-value'),
            },
            {
              token: 'coreConsumer',
              deps: ['effectDerived'],
              resolveFn: (derived: string) => `core(${derived})`,
            },
          ],
        },
        {
          name: 'brokenDep',
          url: '/broken-dep',
        },
      ]);

      const reg = openScope();

      await reg.run(
        Effect.all([
          resolve(
            router,
            'mixed',
            'effectDerived',
            (_t, injector) =>
              Effect.sync(() => `effect(${injector.get<string>('coreBase')})`),
            { deps: ['coreBase'] },
          ),
          resolve(router, 'mixed', 'dynamicRead', (_t, injector) =>
            Effect.promise(() => injector.getAsync<string>('coreConsumer')),
          ),
          resolve(router, 'brokenDep', 'upstream', () =>
            Effect.fail('upstream-failed'),
          ),
          resolve(
            router,
            'brokenDep',
            'downstream',
            () =>
              Effect.sync(() => {
                dependentRan = true;

                return 'never';
              }),
            { deps: ['upstream'] },
          ),
        ]),
      );

      let consumed: unknown;
      let dynamicVal: unknown;
      adapter.onSuccessRaw(router, { to: 'mixed' }, (t) => {
        consumed = t.injector().get('coreConsumer');
        dynamicVal = t.injector().get('dynamicRead');
      });

      await routerGo(router, 'mixed');
      expect(consumed).toBe('core(effect(core-value))');
      expect(dynamicVal).toBe('core(effect(core-value))');

      await expect(adapter.go(router, 'brokenDep')).rejects.toMatchObject({
        type: RejectType.ERROR,
      });
      expect(dependentRan).toBe(false);

      await reg.close();
    });

    it('respects LAZY/EAGER policies, retains parent resolves across child transitions, and re-runs on reload or param change', async () => {
      const router = adapter.createRouter();
      const order: string[] = [];
      let parentRuns = 0;
      const reg = openScope();

      await reg.run(
        Effect.all([
          resolve(
            router,
            'b',
            'eagerParent',
            (t) =>
              Effect.sync(() => {
                parentRuns += 1;
                order.push(`eager:${t.params().id}`);

                return `parent-${parentRuns}`;
              }),
            { policy: { when: 'EAGER' } },
          ),
          resolve(router, 'b.child', 'lazyChild', () =>
            Effect.sync(() => {
              order.push('lazy:child');

              return 'child';
            }),
          ),
          onEnter(router, { entering: 'b' }, () =>
            Effect.sync(() => {
              order.push('onEnter:b');
            }),
          ),
        ]),
      );

      await routerGo(router, 'b', { id: '1' });
      expect(order).toEqual(['eager:1', 'onEnter:b']);

      await routerGo(router, 'b.child', { id: '1' });
      expect(parentRuns).toBe(1);
      expect(order).toEqual(['eager:1', 'onEnter:b', 'lazy:child']);

      await routerGo(router, 'b.child', { id: '2' });
      expect(parentRuns).toBe(2);

      await adapter.go(router, 'b.child', { id: '2' }, { reload: true });
      expect(parentRuns).toBe(3);

      await reg.close();
    });

    it('supports NOWAIT policy without interrupting on transition success', async () => {
      const router = adapter.createRouter();
      const gate = makeSignal();
      let finalizerRan = false;
      let nowaitPromise: Promise<string> | undefined;
      const reg = openScope();

      await reg.run(
        resolve(
          router,
          'a',
          'deferred',
          () =>
            Effect.promise(() => gate.wait()).pipe(
              Effect.as('arrived'),
              Effect.onInterrupt(() =>
                Effect.sync(() => {
                  finalizerRan = true;
                }),
              ),
            ),
          { policy: { async: 'NOWAIT' } },
        ),
      );

      adapter.onSuccessRaw(router, { to: 'a' }, (t) => {
        nowaitPromise = t.injector().get<Promise<string>>('deferred');
      });

      await routerGo(router, 'a');
      expect(adapter.currentName(router)).toBe('a');
      expect(finalizerRan).toBe(false);

      await Effect.runPromise(gate.trigger);
      expect(await nowaitPromise).toBe('arrived');
      expect(finalizerRan).toBe(false);

      await reg.close();
    });

    it('maps failures, defects, sync throws, and self-interrupts cleanly', async () => {
      const router = adapter.createRouter();
      const reg = openScope();
      const domainError = { code: 'E_LOAD' } as const;
      const defect = new Error('resolve defect');
      const syncErr = new Error('resolve sync throw');

      await reg.run(
        Effect.all([
          resolve(router, 'a', 'data', () => Effect.fail(domainError)),
          resolve(router, 'b', 'data', (t) => {
            if (t.params().id === 'die') return Effect.die(defect);

            if (t.params().id === 'interrupt') return Effect.interrupt;

            throw syncErr;
          }),
        ]),
      );

      const failRej = await catchRejection(
        adapter.go(router, 'a'),
        adapter.isRejection,
      );

      expect(failRej.type).toBe(RejectType.ERROR);
      expect(Cause.squash(assertCause(failRej))).toBe(domainError);

      const dieRej = await catchRejection(
        adapter.go(router, 'b', { id: 'die' }),
        adapter.isRejection,
      );

      expect(dieRej.type).toBe(RejectType.ERROR);
      expect(Cause.squash(assertCause(dieRej))).toBe(defect);

      const syncRej = await catchRejection(
        adapter.go(router, 'b', { id: 'sync' }),
        adapter.isRejection,
      );

      expect(syncRej.type).toBe(RejectType.ERROR);
      expect(Cause.squash(assertCause(syncRej))).toBe(syncErr);

      await expect(
        adapter.go(router, 'b', { id: 'interrupt' }),
      ).rejects.toMatchObject({ type: RejectType.ABORTED });

      await reg.close();
    });

    it('interrupts in-flight resolves on supersede, transition.abort(), and sibling resolve failure', async () => {
      const router = adapter.createRouter();
      const startedA = makeSignal();
      const finalizedA = makeSignal();
      const startedAbort = makeSignal();
      const finalizedAbort = makeSignal();
      const slowStarted = makeSignal();
      const slowFinalized = makeSignal();
      let abortableTransition: ResolveTransition | undefined;

      adapter.registerState(router, { name: 'parallel', url: '/parallel' });

      const reg = openScope();

      await reg.run(
        Effect.all([
          resolve(router, 'a', 'slowA', () =>
            Effect.gen(function* () {
              yield* startedA.trigger;
              yield* Effect.never;
            }).pipe(Effect.ensuring(finalizedA.trigger)),
          ),
          resolve(router, 'b', 'abortMe', (t) =>
            Effect.gen(function* () {
              abortableTransition = t;
              yield* startedAbort.trigger;
              yield* Effect.never;
            }).pipe(Effect.ensuring(finalizedAbort.trigger)),
          ),
          resolve(router, 'parallel', 'slowSibling', () =>
            Effect.gen(function* () {
              yield* slowStarted.trigger;
              yield* Effect.never;
            }).pipe(Effect.ensuring(slowFinalized.trigger)),
          ),
          resolve(router, 'parallel', 'fastFail', () =>
            Effect.promise(() => slowStarted.wait()).pipe(
              Effect.flatMap(() => Effect.fail('sibling-boom')),
            ),
          ),
        ]),
      );

      const navA = adapter.go(router, 'a');
      await startedA.wait();
      const navChild = adapter.go(router, 'b.child', { id: '1' });
      await finalizedA.wait();
      await expect(navA).rejects.toMatchObject({ type: RejectType.SUPERSEDED });

      await startedAbort.wait();
      abortableTransition!.abort();
      await finalizedAbort.wait();
      await expect(navChild).rejects.toMatchObject({
        type: RejectType.ABORTED,
      });

      const navParallel = adapter.go(router, 'parallel');
      await slowFinalized.wait();
      await expect(navParallel).rejects.toMatchObject({
        type: RejectType.ERROR,
      });

      await reg.close();
    });

    it('interrupts NOWAIT resolves when redirected away or aborted by a hook without unhandled rejections, and preserves them when reused by a redirect', async () => {
      const router = adapter.createRouter();
      const awayStarted = makeSignal();
      const awayFinalized = makeSignal();
      const reusedStarted = makeSignal();
      const reusedGate = makeSignal();
      let reusedInterrupted = false;
      let reusedValue: unknown;
      const reg = openScope();

      await reg.run(
        Effect.all([
          resolve(
            router,
            'a',
            'bgA',
            () =>
              Effect.gen(function* () {
                yield* awayStarted.trigger;
                yield* Effect.never;
              }).pipe(Effect.ensuring(awayFinalized.trigger)),
            { policy: { when: 'EAGER', async: 'NOWAIT' } },
          ),
          onEnter(router, { entering: 'a' }, () =>
            Effect.promise(() => awayStarted.wait()).pipe(
              Effect.as(redirect('b', { id: '1' })),
            ),
          ),
          resolve(
            router,
            'b',
            'bgB',
            () =>
              Effect.gen(function* () {
                yield* reusedStarted.trigger;
                yield* Effect.promise(() => reusedGate.wait());

                return 'shared-ok';
              }).pipe(
                Effect.onInterrupt(() =>
                  Effect.sync(() => {
                    reusedInterrupted = true;
                  }),
                ),
              ),
            { policy: { when: 'EAGER', async: 'NOWAIT' } },
          ),
          onEnter(router, { entering: 'b' }, (t) =>
            t.to().name === 'b'
              ? Effect.promise(() => reusedStarted.wait()).pipe(
                  Effect.as(redirect('b.child', { id: String(t.params().id) })),
                )
              : Effect.void,
          ),
        ]),
      );

      adapter.onSuccessRaw(router, { to: 'b.child' }, (t) => {
        reusedValue = t.injector().get('bgB');
      });

      await routerGo(router, 'a');
      await awayFinalized.wait();

      expect(adapter.currentName(router)).toBe('b.child');
      expect(reusedInterrupted).toBe(false);

      await Effect.runPromise(reusedGate.trigger);
      expect(await reusedValue).toBe('shared-ok');
      expect(reusedInterrupted).toBe(false);

      const router2 = adapter.createRouter();
      const bg2Started = makeSignal();
      const bg2Finalized = makeSignal();
      const reg2 = openScope();

      await reg2.run(
        Effect.all([
          resolve(
            router2,
            'a',
            'bg2',
            () =>
              Effect.gen(function* () {
                yield* bg2Started.trigger;
                yield* Effect.never;
              }).pipe(Effect.ensuring(bg2Finalized.trigger)),
            { policy: { when: 'EAGER', async: 'NOWAIT' } },
          ),
          onEnter(router2, { entering: 'a' }, () =>
            Effect.promise(() => bg2Started.wait()).pipe(Effect.as(abort())),
          ),
        ]),
      );

      await expect(adapter.go(router2, 'a')).rejects.toMatchObject({
        type: RejectType.ABORTED,
      });
      await bg2Finalized.wait();
      await tick();

      await reg.close();
      await reg2.close();
    });

    it('aborts cleanly on scope close (both before and mid-resolve) and on router.dispose()', async () => {
      const router1 = adapter.createRouter();
      let lazyRan = false;
      const reg1 = openScope();

      await reg1.run(
        resolve(router1, 'a', 'lazy', () =>
          Effect.sync(() => {
            lazyRan = true;

            return 'nope';
          }),
        ),
      );

      adapter.onBeforeRaw(router1, { to: 'a' }, async () => {
        await reg1.close();
      });

      await expect(adapter.go(router1, 'a')).rejects.toMatchObject({
        type: RejectType.ABORTED,
      });
      expect(lazyRan).toBe(false);

      const router2 = adapter.createRouter();

      const onCreateBefore = adapter.hookCount(router2, 'onCreate');
      const onStartBefore = adapter.hookCount(router2, 'onStart');
      const started2 = makeSignal();
      let fin2Done = false;
      const reg2 = openScope();

      await reg2.run(
        resolve(router2, 'a', 'slow', () =>
          Effect.gen(function* () {
            yield* started2.trigger;
            yield* Effect.never;
          }).pipe(
            Effect.ensuring(
              Effect.promise(async () => {
                await new Promise((r) => setTimeout(r, 15));
                fin2Done = true;
              }),
            ),
          ),
        ),
      );

      const nav2 = adapter.go(router2, 'a');
      await started2.wait();
      await reg2.close();

      expect(fin2Done).toBe(true);
      await expect(nav2).rejects.toMatchObject({ type: RejectType.ABORTED });
      expect(adapter.hookCount(router2, 'onCreate')).toBe(onCreateBefore);
      expect(adapter.hookCount(router2, 'onStart')).toBe(onStartBefore);

      const router3 = adapter.createRouter();
      const started3 = makeSignal();
      const fin3 = makeSignal();
      const reg3 = openScope();

      await reg3.run(
        resolve(router3, 'a', 'slow', () =>
          Effect.gen(function* () {
            yield* started3.trigger;
            yield* Effect.never;
          }).pipe(Effect.ensuring(fin3.trigger)),
        ),
      );

      const nav3 = adapter.go(router3, 'a');
      await started3.wait();
      adapter.dispose(router3);
      await fin3.wait();
      await expect(nav3).rejects.toMatchObject({ type: RejectType.ABORTED });
      await reg3.close();

      const router4 = adapter.createRouter([
        {
          name: 'abortBeforeDep',
          url: '/abort-before-dep',
          resolve: [
            {
              token: 'abortTrigger',
              deps: ['$transition$'],
              resolveFn: (t: ResolveTransition) => {
                t.abort();

                return 'ok';
              },
            },
          ],
        },
        {
          name: 'disposeBeforeDep',
          url: '/dispose-before-dep',
          resolve: [
            {
              token: 'disposeTrigger',
              resolveFn: () => {
                adapter.dispose(router4);

                return 'ok';
              },
            },
          ],
        },
      ]);

      let afterAbortRan = false;
      let afterDisposeRan = false;
      const reg4 = openScope();

      await reg4.run(
        Effect.all([
          resolve(
            router4,
            'abortBeforeDep',
            'afterAbort',
            () =>
              Effect.sync(() => {
                afterAbortRan = true;

                return 'nope';
              }),
            { deps: ['abortTrigger'] },
          ),
          resolve(
            router4,
            'disposeBeforeDep',
            'afterDispose',
            () =>
              Effect.sync(() => {
                afterDisposeRan = true;

                return 'nope';
              }),
            { deps: ['disposeTrigger'] },
          ),
        ]),
      );

      await expect(adapter.go(router4, 'abortBeforeDep')).rejects.toMatchObject(
        { type: RejectType.ABORTED },
      );
      expect(afterAbortRan).toBe(false);

      await expect(
        adapter.go(router4, 'disposeBeforeDep'),
      ).rejects.toMatchObject({ type: RejectType.ABORTED });
      expect(afterDisposeRan).toBe(false);

      await reg4.close();
    });

    it('composes cleanly with Effect.withSpan without duplicating spans', async () => {
      const router = adapter.createRouter();
      const { spans, tracer } = makeTestTracer();
      const reg = openScope();

      await reg.run(
        Effect.all([
          resolve(router, 'a', 'plain', () => Effect.succeed('ok')),
          resolve(router, 'b', 'traced', (t) =>
            (t.params().id === 'fail'
              ? Effect.fail('bad')
              : Effect.succeed('good')
            ).pipe(Effect.withSpan('resolve-traced')),
          ),
        ]).pipe(Effect.withTracer(tracer)),
      );

      await routerGo(router, 'a');
      expect(spans).toEqual([]);

      await routerGo(router, 'b', { id: 'ok' });
      await expect(
        adapter.go(router, 'b', { id: 'fail' }),
      ).rejects.toMatchObject({ type: RejectType.ERROR });

      expect(spans).toEqual([
        {
          name: 'resolve-traced',
          parentName: undefined,
          ended: true,
          ok: true,
        },
        {
          name: 'resolve-traced',
          parentName: undefined,
          ended: true,
          ok: false,
        },
      ]);

      await reg.close();
    });

    it('keeps a committed NOWAIT resolve alive across retaining navigations and aborted exits, and cancels it when its state exits or reloads', async () => {
      const router = adapter.createRouter();
      const reg = openScope();
      const gate = makeSignal();
      let interrupted = false;

      await reg.run(
        resolve(
          router,
          'b',
          'deferred',
          () =>
            Effect.promise(() => gate.wait()).pipe(
              Effect.as('arrived'),
              Effect.onInterrupt(() =>
                Effect.sync(() => {
                  interrupted = true;
                }),
              ),
            ),
          { policy: { async: 'NOWAIT' } },
        ),
      );

      await routerGo(router, 'b', { id: '1' });

      const initialPromise = adapter
        .lastSuccessful(router)
        .injector('b')
        .get<Promise<string>>('deferred');

      // Navigating to a child retains 'b', so the committed NOWAIT resolve must keep running.
      await routerGo(router, 'b.child', { id: '1' });
      await tick();
      expect(interrupted).toBe(false);

      // An aborted navigation away from 'b' must also leave 'b' and its NOWAIT resolve alive.
      adapter.onExitFalseOnce(router, { exiting: 'b' });

      await expect(adapter.go(router, 'a')).rejects.toMatchObject({
        type: RejectType.ABORTED,
      });
      await tick();
      expect(interrupted).toBe(false);

      await Effect.runPromise(gate.trigger);
      expect(await initialPromise).toBe('arrived');

      const laterPromise = adapter
        .lastSuccessful(router)
        .injector('b')
        .getAsync<string>('deferred');

      expect(await laterPromise).toBe('arrived');
      expect(interrupted).toBe(false);

      await reg.close();
    });

    it('rejects cancelled NOWAIT resolve promises across state exit, reload, scope close, router.dispose(), abort, and redirect-away without unhandled rejections', async () => {
      const unhandled: unknown[] = [];

      const onUnhandled: NodeJS.UnhandledRejectionListener = (reason) => {
        unhandled.push(reason);
      };

      process.on('unhandledRejection', onUnhandled);

      try {
        // 1. Committed NOWAIT cancelled by exiting state (both awaited view promise and later getAsync).
        const router1 = adapter.createRouter();
        const fin1 = makeSignal();
        const reg1 = openScope();

        await reg1.run(
          resolve(
            router1,
            'b',
            'deferred',
            () => Effect.never.pipe(Effect.ensuring(fin1.trigger)),
            { policy: { async: 'NOWAIT' } },
          ),
        );

        await routerGo(router1, 'b', { id: '1' });

        const committedTrans1 = adapter.lastSuccessful(router1);

        const viewPromise1 = committedTrans1
          .injector('b')
          .get<Promise<string>>('deferred');

        await routerGo(router1, 'a');
        await fin1.wait();

        await expect(viewPromise1).rejects.toMatchObject({
          type: RejectType.ABORTED,
        });
        await expect(
          committedTrans1.injector('b').getAsync('deferred'),
        ).rejects.toMatchObject({
          type: RejectType.ABORTED,
        });
        await reg1.close();

        // 2. Committed NOWAIT cancelled by param change / reload (old instance cancelled, new stays alive).
        const router2 = adapter.createRouter();
        const fin2 = makeSignal();
        const gate2 = makeSignal();
        const reg2 = openScope();

        await reg2.run(
          resolve(
            router2,
            'b',
            'deferred',
            (t) =>
              t.params().id === '1'
                ? Effect.never.pipe(Effect.ensuring(fin2.trigger))
                : Effect.promise(() => gate2.wait()).pipe(Effect.as('second')),
            { policy: { async: 'NOWAIT' } },
          ),
        );

        await routerGo(router2, 'b', { id: '1' });

        const firstPromise2 = adapter
          .lastSuccessful(router2)
          .injector('b')
          .get<Promise<string>>('deferred');

        await routerGo(router2, 'b', { id: '2' });
        await fin2.wait();
        await expect(firstPromise2).rejects.toMatchObject({
          type: RejectType.ABORTED,
        });

        const secondPromise2 = adapter
          .lastSuccessful(router2)
          .injector('b')
          .get<Promise<string>>('deferred');

        await Effect.runPromise(gate2.trigger);
        expect(await secondPromise2).toBe('second');
        await reg2.close();

        // 3. Committed NOWAIT cancelled by registration Scope.close.
        const router3 = adapter.createRouter();
        let fin3Done = false;
        const reg3 = openScope();

        await reg3.run(
          resolve(
            router3,
            'b',
            'deferred',
            () =>
              Effect.never.pipe(
                Effect.ensuring(
                  Effect.promise(async () => {
                    await new Promise((r) => setTimeout(r, 15));
                    fin3Done = true;
                  }),
                ),
              ),
            { policy: { async: 'NOWAIT' } },
          ),
        );

        await routerGo(router3, 'b', { id: '1' });

        const viewPromise3 = adapter
          .lastSuccessful(router3)
          .injector('b')
          .get<Promise<string>>('deferred');

        await reg3.close();
        expect(fin3Done).toBe(true);
        await expect(viewPromise3).rejects.toMatchObject({
          type: RejectType.ABORTED,
        });

        // 4. Committed NOWAIT cancelled by router.dispose().
        const router4 = adapter.createRouter();
        const fin4 = makeSignal();
        const reg4 = openScope();

        await reg4.run(
          resolve(
            router4,
            'b',
            'deferred',
            () => Effect.never.pipe(Effect.ensuring(fin4.trigger)),
            { policy: { async: 'NOWAIT' } },
          ),
        );

        await routerGo(router4, 'b', { id: '1' });

        const viewPromise4 = adapter
          .lastSuccessful(router4)
          .injector('b')
          .get<Promise<string>>('deferred');

        adapter.dispose(router4);
        await fin4.wait();
        await expect(viewPromise4).rejects.toMatchObject({
          type: RejectType.ABORTED,
        });
        await reg4.close();

        // 5. Committed NOWAIT cancelled when no view ever touched injector.get (no unhandled rejection).
        const router5 = adapter.createRouter();
        const fin5 = makeSignal();
        const reg5 = openScope();

        await reg5.run(
          resolve(
            router5,
            'b',
            'deferred',
            () => Effect.never.pipe(Effect.ensuring(fin5.trigger)),
            { policy: { async: 'NOWAIT' } },
          ),
        );

        await routerGo(router5, 'b', { id: '1' });
        await routerGo(router5, 'a');
        await fin5.wait();
        await reg5.close();

        // 6. In-flight EAGER NOWAIT cancelled by hook abort rejects its promise and does not hang.
        const router6 = adapter.createRouter();
        const started6 = makeSignal();
        const fin6 = makeSignal();
        let viewPromise6: Promise<unknown> | undefined;
        const reg6 = openScope();

        await reg6.run(
          Effect.all([
            resolve(
              router6,
              'a',
              'bg6',
              () =>
                Effect.gen(function* () {
                  yield* started6.trigger;
                  yield* Effect.never;
                }).pipe(Effect.ensuring(fin6.trigger)),
              { policy: { when: 'EAGER', async: 'NOWAIT' } },
            ),
            onEnter(router6, { entering: 'a' }, (t) =>
              Effect.promise(() => started6.wait()).pipe(
                Effect.tap(() =>
                  Effect.sync(() => {
                    viewPromise6 = adapter
                      .injectorOf(t, 'a')
                      .get<Promise<unknown>>('bg6');
                  }),
                ),
                Effect.as(abort()),
              ),
            ),
          ]),
        );

        await expect(adapter.go(router6, 'a')).rejects.toMatchObject({
          type: RejectType.ABORTED,
        });
        await fin6.wait();
        await expect(viewPromise6).rejects.toMatchObject({
          type: RejectType.ABORTED,
        });
        await reg6.close();

        // 7. A WAIT resolve depending on a NOWAIT resolve still receives rejection when the NOWAIT resolve fails.
        const router7 = adapter.createRouter([
          {
            name: 'depOnNowait',
            url: '/dep-on-nowait',
            resolve: [
              {
                token: 'consumer',
                deps: ['nowaitUpstream'],
                resolveFn: (v: string) => v,
              },
            ],
          },
        ]);

        const reg7 = openScope();

        await reg7.run(
          resolve(
            router7,
            'depOnNowait',
            'nowaitUpstream',
            () => Effect.fail('nowait-boom'),
            { policy: { async: 'NOWAIT' } },
          ),
        );

        await expect(adapter.go(router7, 'depOnNowait')).rejects.toMatchObject({
          type: RejectType.ERROR,
        });
        await reg7.close();

        await tick();
        await tick();
        expect(unhandled).toEqual([]);
      } finally {
        process.off('unhandledRejection', onUnhandled);
      }
    });

    it('strips the registration parent span so resolve fibers do not inherit it', async () => {
      const router = adapter.createRouter();
      const { spans, tracer } = makeTestTracer();
      const reg = openScope();
      let resolveSpanPresent: boolean | undefined;

      await reg.run(
        resolve(router, 'a', 'data', () =>
          Effect.gen(function* () {
            const exit = yield* Effect.exit(Effect.currentSpan);
            resolveSpanPresent = Exit.isSuccess(exit);
            yield* Effect.void.pipe(Effect.withSpan('resolve-inner'));

            return 'ok';
          }),
        ).pipe(Effect.withSpan('registration'), Effect.withTracer(tracer)),
      );

      await routerGo(router, 'a');

      expect(resolveSpanPresent).toBe(false);
      expect(spans).toEqual([
        { name: 'registration', parentName: undefined, ended: true, ok: true },
        { name: 'resolve-inner', parentName: undefined, ended: true, ok: true },
      ]);

      await reg.close();
    });

    it('replaces a same-token resolve declared on the state and ignores transitions already in flight', async () => {
      const router = adapter.createRouter([
        {
          name: 'declared',
          url: '/declared',
          resolve: [{ token: 'tok', resolveFn: () => 'from-declaration' }],
        },
      ]);

      const reg = openScope();

      await reg.run(
        resolve(router, 'declared', 'tok', () => Effect.succeed('from-effect')),
      );

      await routerGo(router, 'declared');
      expect(
        adapter.lastSuccessful(router).injector('declared').get('tok'),
      ).toBe('from-effect');
      await reg.close();

      // Registration made while a transition is already in flight does not apply to that transition.
      const router2 = adapter.createRouter();
      const inFlightStarted = makeSignal();
      const inFlightRelease = makeSignal();

      adapter.onBeforeRaw(router2, { to: 'a' }, async () => {
        await Effect.runPromise(inFlightStarted.trigger);
        await inFlightRelease.wait();
      });

      const nav = adapter.go(router2, 'a');
      await inFlightStarted.wait();

      const reg2 = openScope();
      await reg2.run(resolve(router2, 'a', 'lateTok', () => Effect.succeed(1)));
      await Effect.runPromise(inFlightRelease.trigger);
      await nav;

      expect(
        adapter.lastSuccessful(router2).injector('a').get('lateTok'),
      ).toBeUndefined();

      // Subsequent transitions entering 'a' do get the resolve.
      await adapter.go(router2, 'a', {}, { reload: true });
      expect(adapter.lastSuccessful(router2).injector('a').get('lateTok')).toBe(
        1,
      );

      await reg2.close();
    });

    it('rejects NOWAIT resolves on transition.abort(), supersede, self-interrupt, and preflight scope close, and skips superseded WAIT dependents', async () => {
      const catchAny = async (p: Promise<unknown>): Promise<any> => {
        try {
          await p;
        } catch (err) {
          return err;
        }

        throw new Error('Expected rejection');
      };

      // 1. In-flight EAGER NOWAIT cancelled by transition.abort() and scope close.
      const router1 = adapter.createRouter();
      const abortStarted = makeSignal();
      const superStarted = makeSignal();
      let abortTrans: ResolveTransition | undefined;
      let abortViewP: Promise<unknown> | undefined;
      let superViewP: Promise<unknown> | undefined;
      const reg1 = openScope();

      await reg1.run(
        Effect.all([
          resolve(
            router1,
            'a',
            'bgAbort',
            (t) =>
              Effect.gen(function* () {
                abortTrans = t;
                yield* abortStarted.trigger;
                yield* Effect.never;
              }),
            { policy: { when: 'EAGER', async: 'NOWAIT' } },
          ),
          onEnter(router1, { entering: 'a' }, (t) =>
            Effect.gen(function* () {
              yield* Effect.promise(() => abortStarted.wait());
              abortViewP = adapter
                .injectorOf(t, 'a')
                .get<Promise<unknown>>('bgAbort');
              yield* Effect.never;
            }),
          ),
          resolve(
            router1,
            'b',
            'bgSuper',
            () =>
              Effect.gen(function* () {
                yield* superStarted.trigger;
                yield* Effect.never;
              }),
            { policy: { when: 'EAGER', async: 'NOWAIT' } },
          ),
          onEnter(router1, { entering: 'b' }, (t) =>
            Effect.gen(function* () {
              yield* Effect.promise(() => superStarted.wait());
              superViewP = adapter
                .injectorOf(t, 'b')
                .get<Promise<unknown>>('bgSuper');
              yield* Effect.never;
            }),
          ),
        ]),
      );

      const navAbort = adapter.go(router1, 'a');
      await abortStarted.wait();
      await tick();
      abortTrans!.abort();
      await expect(navAbort).rejects.toMatchObject({
        type: RejectType.ABORTED,
      });
      const abortErr = await catchAny(abortViewP!);
      expect(abortErr).toMatchObject({ type: RejectType.ABORTED });
      expect(String(abortErr)).toContain('Transition Rejection(');

      const navSuper = adapter.go(router1, 'b', { id: '1' });
      await superStarted.wait();
      await tick();
      await reg1.close();
      const superErr = await catchAny(superViewP!);
      expect(superErr).toMatchObject({ type: RejectType.ABORTED });
      await expect(navSuper).rejects.toMatchObject({
        type: RejectType.ABORTED,
      });

      // Separate router for EAGER NOWAIT supersede (reg stays open while superseded).
      const router2 = adapter.createRouter([{ name: 'c', url: '/c' }]);
      const supStarted = makeSignal();
      let supViewP: Promise<unknown> | undefined;
      const reg2 = openScope();

      await reg2.run(
        Effect.all([
          resolve(
            router2,
            'a',
            'bgSup',
            () =>
              Effect.gen(function* () {
                yield* supStarted.trigger;
                yield* Effect.never;
              }),
            { policy: { when: 'EAGER', async: 'NOWAIT' } },
          ),
          onEnter(router2, { entering: 'a' }, (t) =>
            Effect.gen(function* () {
              yield* Effect.promise(() => supStarted.wait());
              supViewP = adapter
                .injectorOf(t, 'a')
                .get<Promise<unknown>>('bgSup');
              yield* Effect.never;
            }),
          ),
        ]),
      );

      const navSup = adapter.go(router2, 'a');
      await supStarted.wait();
      await tick();
      await routerGo(router2, 'c');
      await expect(navSup).rejects.toMatchObject({
        type: RejectType.SUPERSEDED,
      });
      const supErr = await catchAny(supViewP!);
      expect(supErr).toMatchObject({ type: RejectType.SUPERSEDED });
      expect(String(supErr)).toContain('Transition#');
      await reg2.close();

      // 2. NOWAIT self-interrupt and preflight scope close.
      const router3 = adapter.createRouter([{ name: 'c', url: '/c' }]);
      const reg3 = openScope();

      await reg3.run(
        Effect.all([
          resolve(router3, 'a', 'selfInt', () => Effect.interrupt, {
            policy: { async: 'NOWAIT' },
          }),
          resolve(
            router3,
            'c',
            'preflightClosed',
            () => Effect.succeed('nope'),
            {
              policy: { async: 'NOWAIT' },
            },
          ),
        ]),
      );

      await routerGo(router3, 'a');

      const selfIntP = adapter
        .lastSuccessful(router3)
        .injector('a')
        .get<Promise<unknown>>('selfInt');

      await expect(selfIntP).rejects.toMatchObject({
        type: RejectType.ABORTED,
      });

      adapter.onBeforeRaw(router3, { to: 'c' }, async () => {
        await reg3.close();
      });

      await routerGo(router3, 'c');

      const preflightP = adapter
        .lastSuccessful(router3)
        .injector('c')
        .get<Promise<unknown>>('preflightClosed');

      await expect(preflightP).rejects.toMatchObject({
        type: RejectType.ABORTED,
      });

      // 3. Dependent Effect WAIT resolve skipped in preflight when transition is already superseded.
      const router4 = adapter.createRouter();
      let dependentRan = false;
      const depStarted = makeSignal();
      const depGate = makeSignal();
      const reg4 = openScope();

      adapter.registerState(router4, {
        name: 'supDep',
        url: '/sup-dep',
        resolve: [
          {
            token: 'plainUpstream',
            resolveFn: async () => {
              await Effect.runPromise(depStarted.trigger);
              await depGate.wait();

              return 'ok';
            },
          },
        ],
      });

      await reg4.run(
        resolve(
          router4,
          'supDep',
          'effectDownstream',
          () =>
            Effect.sync(() => {
              dependentRan = true;

              return 'never';
            }),
          { deps: ['plainUpstream'] },
        ),
      );

      const navSupDep = adapter.go(router4, 'supDep');
      await depStarted.wait();
      await routerGo(router4, 'a');
      await Effect.runPromise(depGate.trigger);

      await expect(navSupDep).rejects.toMatchObject({
        type: RejectType.SUPERSEDED,
      });
      expect(dependentRan).toBe(false);
      await reg4.close();
    });

    it('aborts an unstarted transition whose WAIT resolve is awaited in a plain onBefore when a newer transition starts', async () => {
      const router = adapter.createRouter([
        { name: 'd', url: '/d' },
        { name: 'e', url: '/e' },
      ]);

      const started = makeSignal();
      const interrupted = makeSignal();
      const reg = openScope();

      await reg.run(
        resolve(router, 'd', 'user', () =>
          Effect.gen(function* () {
            yield* started.trigger;
            yield* Effect.never;
          }).pipe(Effect.onInterrupt(() => interrupted.trigger)),
        ),
      );

      adapter.onBeforeRaw(router, { to: 'd' }, async (t) => {
        await t.injector().getAsync('user');
      });

      const navD = adapter.go(router, 'd');
      await started.wait();
      await tick();

      const navE = adapter.go(router, 'e');

      await expect(navE).resolves.toMatchObject({ name: 'e' });
      await expect(navD).rejects.toMatchObject({ type: RejectType.ABORTED });
      await interrupted.wait();
      expect(adapter.currentName(router)).toBe('e');
      await reg.close();
    });

    it('pins current behaviour for a plain dependent resolve on a cancelled WAIT Effect resolve', async () => {
      const router = adapter.createRouter([{ name: 'e', url: '/e' }]);
      const errors: any[] = [];
      adapter.onDefaultError(router, (err) => {
        errors.push(err);
      });

      const received: ({ readonly id: string } | undefined)[] = [];

      adapter.registerState(router, {
        name: 'c',
        url: '/c',
        resolve: [
          {
            token: 'profile',
            deps: ['user'],
            resolveFn: (u: { readonly id: string }) => {
              received.push(u);

              return u.id;
            },
          },
        ],
      });

      const started = makeSignal();
      const reg = openScope();

      await reg.run(
        resolve(router, 'c', 'user', () =>
          Effect.gen(function* () {
            yield* started.trigger;
            yield* Effect.never;
          }),
        ),
      );

      const navC = adapter.go(router, 'c');
      await started.wait();
      await tick();

      await routerGo(router, 'e');

      const rejection = await catchRejection(navC, adapter.isRejection);
      expect(received).toEqual([undefined]);
      expect(rejection).toMatchObject({ type: RejectType.ERROR });
      expect(rejection.detail).toBeInstanceOf(TypeError);
      expect(errors).toHaveLength(1);
      expect(errors[0]).toBe(rejection);
      expect(adapter.currentName(router)).toBe('e');
      await reg.close();
    });

    it('brands cancelled NOWAIT rejections on the prototype with toString not an own key', async () => {
      const router = adapter.createRouter([{ name: 'c', url: '/c' }]);
      const started = makeSignal();
      const reg = openScope();

      await reg.run(
        resolve(
          router,
          'a',
          'bg',
          () =>
            Effect.gen(function* () {
              yield* started.trigger;
              yield* Effect.never;
            }),
          { policy: { async: 'NOWAIT' } },
        ),
      );

      await routerGo(router, 'a');
      await started.wait();

      const viewP = adapter
        .lastSuccessful(router)
        .injector('a')
        .get<Promise<unknown>>('bg');

      await routerGo(router, 'c');

      const brand = Symbol.for('@uirouter/rejection');

      const rejection = await catchRejection(
        viewP,
        (err): err is RouterRejection =>
          err !== null && typeof err === 'object' && brand in err,
      );

      const proto = Reflect.getPrototypeOf(rejection);
      expect(proto).not.toBeNull();

      if (proto !== null) {
        expect(Object.hasOwn(proto, brand)).toBe(true);
      }

      expect(Object.hasOwn(rejection, brand)).toBe(false);
      expect(brand in rejection).toBe(true);
      expect(Object.hasOwn(rejection, 'toString')).toBe(false);
      expect(rejection).toMatchObject({
        type: RejectType.ABORTED,
        message: 'The transition has been aborted',
        detail: "State 'a' exited",
      });
      expect(String(rejection)).toContain("State 'a' exited");
      await reg.close();
    });

    it('lets the last resolve registration win for the same state and token with clean tracker bookkeeping', async () => {
      const router = adapter.createRouter([{ name: 'c', url: '/c' }]);
      const calls: string[] = [];
      const secondStarted = makeSignal();
      const secondInterrupted = makeSignal();
      const reg1 = openScope();
      const reg2 = openScope();

      await reg1.run(
        resolve(router, 'a', 'dup', () =>
          Effect.sync(() => {
            calls.push('first');

            return 'v1';
          }),
        ),
      );

      await reg2.run(
        resolve(
          router,
          'a',
          'dup',
          () =>
            Effect.gen(function* () {
              calls.push('second');
              yield* secondStarted.trigger;
              yield* Effect.never;
            }).pipe(Effect.onInterrupt(() => secondInterrupted.trigger)),
          { policy: { async: 'NOWAIT' } },
        ),
      );

      await routerGo(router, 'a');
      await secondStarted.wait();
      expect(calls).toEqual(['second']);

      const secondP = adapter
        .lastSuccessful(router)
        .injector('a')
        .get<Promise<unknown>>('dup');

      await routerGo(router, 'c');
      await secondInterrupted.wait();
      await expect(secondP).rejects.toMatchObject({ type: RejectType.ABORTED });

      await reg2.close();
      await routerGo(router, 'a');
      expect(calls).toEqual(['second', 'first']);
      expect(
        adapter.lastSuccessful(router).injector('a').get<string>('dup'),
      ).toBe('v1');
      await reg1.close();
    });
  });
}

defineResolveSuite(coreAdapter);

defineResolveSuite(runtimeAdapter);

describe('resolve compile-time types on both cores', () => {
  it('propagates R requirement into the scoped registration Effect type without casts', () => {
    const coreRouter = coreAdapter.createRouter();
    const runtimeRouter = runtimeAdapter.createRouter();

    const coreReg = resolve(coreRouter, 'a', 'data', () =>
      Effect.succeed('ok'),
    );

    expectTypeOf(coreReg).toEqualTypeOf<
      Effect.Effect<void, never, Scope.Scope>
    >();

    const runtimeReg = resolve(runtimeRouter, 'a', 'data', () =>
      Effect.succeed('ok'),
    );

    expectTypeOf(runtimeReg).toEqualTypeOf<
      Effect.Effect<void, never, Scope.Scope>
    >();

    type CustomSvc = { readonly _id: 'CustomSvc' };

    const needSvc: Effect.Effect<string, never, CustomSvc> =
      Effect.succeed('ok');

    const withSvc = resolve(runtimeRouter, 'a', 'data', () => needSvc);
    expectTypeOf(withSvc).toEqualTypeOf<
      Effect.Effect<void, never, Scope.Scope | CustomSvc>
    >();

    const dynamicState: string = 'a';

    const withDynamic = resolve(coreRouter, dynamicState, 'data', () =>
      Effect.succeed('ok'),
    );

    expectTypeOf(withDynamic).toEqualTypeOf<
      Effect.Effect<void, never, Scope.Scope>
    >();

    const _rejectRoot = () => {
      // @ts-expect-error -- root state '' is never entering
      resolve(coreRouter, '', 'rootData', () => Effect.succeed('nope'));
      // @ts-expect-error -- root state '' is never entering
      resolve(runtimeRouter, '', 'rootData', () => Effect.succeed('nope'));
    };

    expect(_rejectRoot).toBeInstanceOf(Function);
  });
});
