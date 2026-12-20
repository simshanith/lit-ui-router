/* oxlint-disable anti-slop/no-unknown-parameters, anti-slop/no-unknown-returns, anti-slop/no-unsafe-dictionary-type, anti-slop/no-runtime-typeof -- resolve tokens, values and params are core's untyped (`any`) values */
import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';

import {
  defaultResolvePolicy as coreDefaultPolicy,
  memoryLocationPlugin as coreMemoryLocationPlugin,
  Resolvable as CoreResolvable,
  ResolveContext as CoreResolveContext,
  services as coreServices,
  servicesPlugin,
  Transition as CoreTransition,
  UIRouter as CoreRouter,
} from '@uirouter/core';
import type { $InjectorLike } from '@uirouter/core';

import {
  defaultResolvePolicy,
  NATIVE_INJECTOR_TOKEN,
  Resolvable,
  ResolveContext,
  resolvesPlugin,
  services,
} from '../src/resolves.ts';
import type {
  IInjectable,
  ResolvePolicy,
  ResolveTypes,
  StateResolve,
  UIInjector,
} from '../src/resolves.ts';
import { memoryLocationPlugin } from '../src/memory-location.ts';
import { UIRouter } from '../src/router.ts';
import type { StateDeclaration } from '../src/state-tree.ts';
import { Transition } from '../src/transition.ts';
import { viewsPlugin } from '../src/views.ts';

// Differential suite comparing ui-router-runtime/resolves against @uirouter/core 6.1.x:
// each scenario runs on both routers, and their logs must match.

/** The slice of a transition both engines share, resolves included. */
interface Trans {
  readonly $id: number;
  injector(state?: string, pathName?: string): UIInjector;
  getResolveTokens(pathname?: string): unknown[];
  addResolvable(
    resolvable: {
      token: unknown;
      resolveFn: (...deps: never[]) => unknown;
      deps?: unknown[];
      policy?: ResolvePolicy;
    },
    state?: string,
  ): void;
  to(): StateDeclaration;
  params(): Record<string, unknown>;
  promise: Promise<unknown>;
}

type HookFn = (trans: Trans, state?: StateDeclaration) => unknown;

interface Declaration extends Omit<StateDeclaration, 'onEnter' | 'resolve'> {
  resolve?: StateResolve;
  onEnter?: HookFn;
}

interface Router {
  readonly stateRegistry: {
    register(state: Declaration): {
      readonly resolvables?: readonly { readonly deps: unknown }[];
    };
  };
  readonly stateService: {
    go(
      to: string,
      params?: Record<string, unknown>,
      options?: Record<string, unknown>,
    ): Promise<StateDeclaration>;
    defaultErrorHandler(handler: (error: unknown) => void): void;
    target(to: string): unknown;
  };
  readonly transitionService: Record<
    'onBefore' | 'onStart' | 'onFinish' | 'onSuccess' | 'onError' | 'onCreate',
    (
      criteria: Record<string, unknown>,
      callback: HookFn,
      options?: { priority?: number },
    ) => () => void
  > &
    Record<
      'onEnter' | 'onExit' | 'onRetain',
      (criteria: Record<string, unknown>, callback: HookFn) => () => void
    >;
  readonly globals: { readonly transition: Trans | null };
}

interface Engine {
  readonly name: string;
  readonly router: Router;
  readonly RouterClass: unknown;
  readonly TransitionClass: unknown;
  readonly defaultPolicy: ResolvePolicy;
  makeResolvable(token: unknown, value: unknown): unknown;
  context(trans: Trans): {
    getTokens(): unknown[];
    injector(): UIInjector;
  };
  strict(on: boolean): void;
  /** The engine's global `services`, whose `$injector` a test may swap. */
  readonly services: { $injector: $InjectorLike | undefined };
  decorate(name: string, builder: (state: unknown) => unknown): void;
}

const vanillaAnnotate = (): $InjectorLike => {
  // SAFETY: servicesPlugin installed the vanilla injector before any engine is made.
  const injector = coreServices.$injector as $InjectorLike | undefined;

  assert.ok(injector);

  return injector;
};

let vanilla: $InjectorLike | undefined;

const coreEngine = (): Engine => {
  const router = new CoreRouter();
  router.plugin(servicesPlugin);
  router.plugin(coreMemoryLocationPlugin);
  router.stateService.defaultErrorHandler(() => undefined);
  vanilla ??= vanillaAnnotate();
  const base = vanilla;

  return {
    name: '@uirouter/core',
    // SAFETY: core's router implements the harness slice structurally.
    // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- two distinct router classes through one harness
    router: router as unknown as Router,
    RouterClass: CoreRouter,
    TransitionClass: CoreTransition,
    defaultPolicy: coreDefaultPolicy,
    makeResolvable: (token, value) => CoreResolvable.fromData(token, value),
    // SAFETY: the harness's transitions are core's.
    context: (trans) =>
      new CoreResolveContext(
        // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- two distinct transition classes through one harness
        (trans as unknown as CoreTransition).treeChanges('to'),
      ),
    // Core's vanilla annotate ignores strictDi: Angular's, which core's builder passes it to, throws.
    strict(on) {
      coreServices.$injector = on
        ? {
            ...base,
            strictDi: true,
            annotate(fn: unknown, strictDi?: boolean) {
              if (
                strictDi &&
                typeof fn === 'function' &&
                fn.length &&
                !('$inject' in fn && fn.$inject)
              )
                throw new Error(
                  `${fn.name || 'function'} is not using explicit annotation and cannot be invoked in strict mode`,
                );

              // SAFETY: core's builder only passes functions and arrays.
              // oxlint-disable-next-line typescript/no-unsafe-return -- core's annotate returns `any[]`
              return base.annotate(fn as () => void);
            },
          }
        : base;
    },
    services: coreServices,
    decorate(name, builder) {
      router.stateRegistry.decorator(name, builder);
    },
  };
};

const runtimeEngine = (): Engine => {
  const router = new UIRouter();
  router.plugin(memoryLocationPlugin);
  router.plugin(resolvesPlugin);
  router.stateService.defaultErrorHandler(() => undefined);

  return {
    name: 'ui-router-runtime',
    // SAFETY: the runtime's router implements the harness slice structurally.
    // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- two distinct router classes through one harness
    router: router as unknown as Router,
    RouterClass: UIRouter,
    TransitionClass: Transition,
    defaultPolicy: defaultResolvePolicy,
    makeResolvable: (token, value) => Resolvable.fromData(token, value),
    // SAFETY: the harness's transitions are the runtime's.
    context: (trans) =>
      // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- two distinct transition classes through one harness
      new ResolveContext((trans as unknown as Transition).treeChanges('to')),
    strict(on) {
      services.$injector.strictDi = on;
    },
    services,
    decorate(name, builder) {
      router.plugin(viewsPlugin);
      router.stateRegistry.decorator(name, builder);
    },
  };
};

const ENGINES = [coreEngine, runtimeEngine] as const;

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

const settle = async (promise: Promise<unknown>): Promise<string> => {
  try {
    const state = await promise;

    // SAFETY: a transition settles with a declaration.
    return `ok ${String((state as StateDeclaration).name)}`;
  } catch (error) {
    // SAFETY: both engines reject with a Rejection, whose type and detail compare.
    const { type, detail } = error as { type: number; detail: unknown };

    return `rejected ${type} ${detail instanceof Error ? `Error(${detail.message})` : String(detail)}`;
  }
};

const describeError = (run: () => unknown): string => {
  try {
    run();

    return 'no error';
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
};

/** Runs the scenario on each engine and asserts the logs match. */
const differential = async (
  scenario: (
    engine: Engine,
    log: (entry: string) => void,
  ) => Promise<void> | void,
): Promise<string[]> => {
  const logs: string[][] = [];

  for (const make of ENGINES) {
    const engine = make();
    const log: string[] = [];

    // A hook's swallowed error reaches the handler: logged, it can't pass unseen.
    engine.router.stateService.defaultErrorHandler((error) => {
      // SAFETY: a Rejection carries its type; anything else logs as an error.
      const { type } = error as { type?: number };

      log.push(
        type === undefined
          ? `handler ${String(error)}`
          : `handler rejection ${type}`,
      );
    });

    await scenario(engine, (entry) => log.push(entry));
    logs.push(log);
  }

  assert.deepEqual(logs[1], logs[0]);

  return logs[0];
};

const show = (value: unknown): string =>
  value instanceof Promise ? 'Promise' : JSON.stringify(value);

afterEach(() => {
  coreEngine().strict(false);
  runtimeEngine().strict(false);
  Object.assign(coreDefaultPolicy, { when: 'LAZY', async: 'WAIT' });
  Object.assign(defaultResolvePolicy, { when: 'LAZY', async: 'WAIT' });
});

describe('resolves (differential)', () => {
  it('resolves the object form: inference, array notation, $inject and aliases', async () => {
    const log = await differential(async ({ router }, log) => {
      const annotated = (first: number, second: number) => first + second;
      annotated.$inject = ['one', 'two'];

      router.stateRegistry.register({
        name: 'app',
        resolve: {
          one: () => 1,
          two: (one: number) => one + 1,
          three: ['two', (value: number) => value + 1],
          sum: annotated,
          // SAFETY: core's types leave out the string alias its builder accepts.
          // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- a string is no IInjectable
          alias: 'three' as unknown as IInjectable,
          // A comment between the parens is stripped before inference.
          commented: (/* first */ one: number, /* second */ two: number) =>
            one * 10 + two,
        },
      });

      router.transitionService.onSuccess({}, (trans) => {
        const injector = trans.injector();

        for (const token of trans.getResolveTokens())
          if (typeof token === 'string' && !token.startsWith('$'))
            log(`${token}=${show(injector.get(token))}`);
      });

      log(await settle(router.stateService.go('app')));
    });

    assert.ok(log.includes('alias=3'));
    assert.ok(log.includes('commented=12'));
  });

  it('resolves the array form: literals, providers and resolvables', async () => {
    await differential(async (engine, log) => {
      const { router } = engine;

      class Service {
        readonly kind = 'service';
      }

      router.stateRegistry.register({
        name: 'app',
        resolve: [
          { token: 'base', resolveFn: () => 'b' },
          {
            token: 'derived',
            deps: ['base'],
            resolveFn: (base: string) => `${base}!`,
          },
          { provide: 'value', useValue: 42 },
          {
            provide: 'factory',
            useFactory: (value: number) => value * 2,
            deps: ['value'],
          },
          { provide: 'klass', useClass: Service },
          { provide: 'existing', useExisting: 'derived' },
          // SAFETY: each engine's own Resolvable class.
          engine.makeResolvable('ready', 'pre') as ResolveTypes,
        ],
      });

      router.transitionService.onSuccess({}, (trans) => {
        const injector = trans.injector();

        for (const token of [
          'base',
          'derived',
          'value',
          'factory',
          'existing',
          'ready',
        ])
          log(`${token}=${show(injector.get(token))}`);

        log(`klass=${injector.get<Service>('klass').kind}`);
      });

      log(await settle(router.stateService.go('app')));
    });
  });

  it('throws for a resolve value it cannot read', async () => {
    await differential(({ router }, log) => {
      log(
        describeError(() =>
          router.stateRegistry.register({
            name: 'bad',
            // SAFETY: an invalid value on purpose.
            // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- a number is no injectable
            resolve: { bad: 5 as unknown as () => number },
          }),
        ),
      );
    });
  });

  for (const strict of [false, true])
    it(`infers dependencies from parameter names ${strict ? 'only outside strict mode' : 'by default'}`, async () => {
      await differential(async (engine, log) => {
        const { router } = engine;
        engine.strict(strict);

        log(
          describeError(() =>
            router.stateRegistry.register({
              name: 'inferred',
              resolve: {
                one: () => 1,
                two: (one: number) => one + 1,
              },
            }),
          ),
        );

        const annotated = (one: number) => one + 1;
        annotated.$inject = ['one'];

        log(
          describeError(() =>
            router.stateRegistry.register({
              name: 'explicit',
              resolve: {
                one: () => 1,
                two: annotated,
                three: ['two', (two: number) => two + 1],
              },
            }),
          ),
        );

        router.transitionService.onSuccess({}, (trans) => {
          log(`three=${show(trans.injector().get('three'))}`);
        });

        log(await settle(router.stateService.go('explicit')));
      });
    });

  const WHENS = ['LAZY', 'EAGER'] as const;
  const ASYNCS = ['WAIT', 'NOWAIT'] as const;
  const PLACES = ['resolvable', 'state', 'default'] as const;

  for (const when of WHENS)
    for (const async of ASYNCS)
      for (const place of PLACES)
        it(`times a ${when}/${async} resolve set on the ${place}`, async () => {
          await differential(async (engine, log) => {
            const { router } = engine;
            const policy: ResolvePolicy = { when, async };

            if (place === 'default')
              Object.assign(engine.defaultPolicy, policy);

            const fetched = (name: string) => () => {
              log(`fetch ${name}`);

              return new Promise((resolve) => {
                setTimeout(() => {
                  log(`settle ${name}`);
                  resolve(name);
                }, 0);
              });
            };

            router.stateRegistry.register({ name: 'parent' });
            router.stateRegistry.register({
              name: 'parent.child',
              resolvePolicy: place === 'state' ? policy : undefined,
              resolve: [
                {
                  token: 'data',
                  deps: [],
                  resolveFn: fetched('data'),
                  policy: place === 'resolvable' ? policy : undefined,
                },
              ],
            });

            const hooks = router.transitionService;
            hooks.onBefore({}, () => {
              log('onBefore');
            });
            hooks.onStart({}, () => {
              log('onStart');
            });
            hooks.onEnter({ entering: '**' }, (_trans, state) => {
              log(`onEnter ${String(state?.name)}`);
            });
            hooks.onFinish({}, () => {
              log('onFinish');
            });

            hooks.onSuccess({}, (trans) => {
              log(`onSuccess data=${show(trans.injector().get('data'))}`);
            });

            log(await settle(router.stateService.go('parent.child')));
          });
        });

  it('injects with get and getAsync, from onBefore on', async () => {
    await differential(async ({ router }, log) => {
      router.stateRegistry.register({
        name: 'app',
        resolve: [
          {
            token: 'lazy',
            deps: [],
            resolveFn: () => Promise.resolve('lazy value'),
          },
          {
            token: 'later',
            deps: ['lazy'],
            resolveFn: (lazy: string) => `${lazy}+later`,
            policy: { async: 'NOWAIT' },
          },
        ],
      });

      router.transitionService.onBefore({}, (trans) => {
        const injector = trans.injector();
        log(describeError(() => injector.get('lazy')));
        log(`nowait=${show(injector.get('later'))}`);
        log(`missing=${show(injector.get('missing'))}`);
        log(`native=${show(injector.getNative('lazy'))}`);

        return injector.getAsync('lazy').then((value) => {
          log(`getAsync=${show(value)}`);
          log(`get=${show(injector.get('lazy'))}`);
        });
      });

      log(await settle(router.stateService.go('app')));
    });
  });

  it('injects the transition, state, params, router and transition class tokens', async () => {
    await differential(async (engine, log) => {
      const { router } = engine;

      router.stateRegistry.register({
        name: 'user',
        params: { id: null },
      });

      router.transitionService.onSuccess({}, (trans) => {
        const injector = trans.injector();
        log(`$transition$ ${String(injector.get('$transition$') === trans)}`);
        log(
          `Transition ${String(injector.get(engine.TransitionClass) === trans)}`,
        );
        log(`UIRouter ${String(injector.get(engine.RouterClass) === router)}`);
        log(`$state$ ${String(injector.get('$state$') === trans.to())}`);
        log(`$stateParams ${show(injector.get('$stateParams'))}`);
        log(
          `tokens ${trans
            .getResolveTokens()
            .filter((token) => typeof token === 'string')
            .join(',')}`,
        );
        log(`from tokens ${trans.getResolveTokens('from').length}`);
      });

      log(await settle(router.stateService.go('user', { id: 7 })));
    });
  });

  it('keeps resolved values for retained states, and refetches on a param change', async () => {
    await differential(async ({ router }, log) => {
      let fetches = 0;

      router.stateRegistry.register({
        name: 'parent',
        params: { group: 'a' },
        resolve: {
          parentData: [
            '$stateParams',
            (params: { group: string }) => {
              fetches += 1;

              return { group: params.group, fetches };
            },
          ],
        },
      });
      router.stateRegistry.register({ name: 'parent.one' });
      router.stateRegistry.register({ name: 'parent.two' });

      const seen: unknown[] = [];

      router.transitionService.onSuccess({}, (trans) => {
        const value = trans.injector().get<unknown>('parentData');
        log(
          `${String(trans.to().name)} ${show(value)} same=${String(seen.includes(value))}`,
        );
        seen.push(value);
      });

      log(await settle(router.stateService.go('parent.one')));
      log(await settle(router.stateService.go('parent.two')));
      log(await settle(router.stateService.go('parent.one', { group: 'b' })));
    });
  });

  it('reads a resolve from onEnter, and from the state injector of a retained state', async () => {
    await differential(async ({ router }, log) => {
      router.stateRegistry.register({
        name: 'parent',
        resolve: { shared: () => 'parent' },
      });
      router.stateRegistry.register({
        name: 'parent.child',
        resolve: {
          shared: () => 'child',
          own: (shared: string) => `${shared}-own`,
        },
        onEnter(trans) {
          log(`onEnter own=${show(trans.injector().get('own'))}`);
          log(`onEnter shared=${show(trans.injector().get('shared'))}`);
          log(
            `onEnter parent's=${show(trans.injector('parent').get('shared'))}`,
          );
        },
      });

      log(await settle(router.stateService.go('parent.child')));
    });
  });

  for (const how of ['throws', 'rejects'] as const)
    it(`rejects the transition when a resolve ${how}`, async () => {
      await differential(async ({ router }, log) => {
        router.stateRegistry.register({
          name: 'broken',
          resolve: {
            bad: () => {
              if (how === 'throws') throw new Error('resolve failed');

              return Promise.reject(new Error('resolve failed'));
            },
          },
        });
        router.transitionService.onError({}, () => {
          log('onError');
        });
        router.transitionService.onSuccess({}, () => {
          log('onSuccess');
        });

        log(await settle(router.stateService.go('broken')));
      });
    });

  it('fails on a dependency no resolvable or native injector provides', async () => {
    await differential(async ({ router }, log) => {
      router.stateRegistry.register({
        name: 'app',
        resolve: { needs: ['nowhere', (value: unknown) => value] },
      });

      log(await settle(router.stateService.go('app')));
    });
  });

  it('adds a resolvable from a hook, scoped to a state', async () => {
    await differential(async ({ router }, log) => {
      router.stateRegistry.register({ name: 'parent' });
      router.stateRegistry.register({ name: 'parent.child' });

      router.transitionService.onBefore({}, (trans) => {
        trans.addResolvable(
          {
            token: 'added',
            deps: ['$stateParams'],
            resolveFn: () => {
              log('fetch added');

              return 'added value';
            },
          },
          'parent',
        );
      });

      router.transitionService.onEnter({ entering: '**' }, (trans, state) => {
        log(
          `enter ${String(state?.name)}: ${describeError(() => trans.injector().get('added'))}`,
        );
      });

      router.transitionService.onSuccess({}, (trans) => {
        log(
          `tokens include it: ${String(trans.getResolveTokens().includes('added'))}`,
        );
        log(`child sees ${show(trans.injector().get('added'))}`);
      });

      log(await settle(router.stateService.go('parent.child')));
    });
  });

  it('reuses the original transition’s resolves across a redirect', async () => {
    await differential(async ({ router }, log) => {
      let fetches = 0;

      router.stateRegistry.register({
        name: 'parent',
        resolve: {
          user: () => {
            fetches += 1;

            return { admin: true };
          },
        },
        redirectTo: (trans: Trans) =>
          trans
            .injector()
            .getAsync<{ admin: boolean }>('user')
            .then((user) => (user.admin ? 'parent.admin' : undefined)),
      });
      router.stateRegistry.register({ name: 'parent.admin' });

      log(await settle(router.stateService.go('parent')));
      log(`fetches=${fetches}`);
    });
  });

  it('releases an evicted transition from its paths', async () => {
    await differential(async ({ router }, log) => {
      router.stateRegistry.register({ name: 'a' });
      router.stateRegistry.register({ name: 'b' });

      const transitions: Trans[] = [];
      router.transitionService.onSuccess(
        {},
        (trans) => void transitions.push(trans),
      );

      log(await settle(router.stateService.go('a')));
      log(await settle(router.stateService.go('b')));

      const [first] = transitions;
      log(`$transition$ ${show(first.injector().get('$transition$'))}`);
      log(`$stateParams ${show(first.injector().get('$stateParams'))}`);
    });
  });

  it('builds a ResolveContext over a path, as a view renderer does', async () => {
    const log = await differential(async (engine, log) => {
      const { router } = engine;

      router.stateRegistry.register({
        name: 'app',
        resolve: [
          { token: 'now', deps: [], resolveFn: () => 'value' },
          {
            token: 'later',
            deps: [],
            resolveFn: () => new Promise(() => undefined),
            policy: { async: 'NOWAIT' },
          },
        ],
      });

      router.transitionService.onSuccess({}, (trans) => {
        const context = engine.context(trans);

        log(
          context
            .getTokens()
            .filter(
              (token): token is string =>
                typeof token === 'string' && !token.startsWith('$'),
            )
            .map((token) => `${token}:${show(context.injector().get(token))}`)
            .join(' '),
        );
      });

      log(await settle(router.stateService.go('app')));
      await tick();
    });

    assert.deepEqual(log, ['now:"value" later:Promise', 'ok app']);
  });

  it('invokes and annotates with the vanilla $injector', async () => {
    await differential(({ services: { $injector: injector } }, log) => {
      assert.ok(injector);

      const annotated = (first: string, second: string) => first + second;
      annotated.$inject = ['b', 'a'];
      const locals = { a: 'A', b: 'B' };

      log(
        `inferred ${show(injector.invoke((a: string, b: string) => a + b, null, locals))}`,
      );
      log(
        `array ${show(
          injector.invoke(
            [
              'a',
              function (this: { prefix: string }, value: string) {
                return this.prefix + value;
              },
            ],
            { prefix: '>' },
            locals,
          ),
        )}`,
      );
      log(`$inject ${show(injector.invoke(annotated, null, locals))}`);
      log(
        `annotate array ${show(injector.annotate(['a', 'b', () => undefined]))}`,
      );
      log(
        describeError(() =>
          injector.invoke(['missing', (value: unknown) => value]),
        ),
      );
      log(
        describeError(() => {
          // SAFETY: a number on purpose, which annotate rejects.
          // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- a number is no injectable
          injector.annotate(5 as unknown as () => void);
        }),
      );
      log(
        `has ${String(injector.has('missing'))} get ${show(injector.get('missing'))}`,
      );
    });
  });

  it('prints a resolvable with its token and dependencies', () => {
    const print = (Class: typeof Resolvable | typeof CoreResolvable) =>
      String(new Class('token', () => undefined, ['first', 'second']));

    assert.equal(print(Resolvable), print(CoreResolvable));
    assert.equal(
      print(Resolvable),
      'Resolvable(token: "token", requires: ["first","second"])',
    );
  });

  it('reads tokens from a native injector the path provides, as dependencies and with getAsync', async () => {
    assert.equal(NATIVE_INJECTOR_TOKEN, 'Native Injector');

    const log = await differential(async (engine, log) => {
      const { router } = engine;

      const native = {
        get: (token: unknown) => (token === 'nat' ? 'native value' : undefined),
      };

      router.stateRegistry.register({
        name: 'app',
        resolve: [
          // SAFETY: each engine's own Resolvable class.
          engine.makeResolvable(NATIVE_INJECTOR_TOKEN, native) as ResolveTypes,
          {
            token: 'uses',
            deps: ['nat'],
            resolveFn: (value: string) => `uses ${value}`,
          },
        ],
      });

      router.transitionService.onSuccess({}, (trans) => {
        const injector = trans.injector();
        log(`uses=${show(injector.get('uses'))}`);
        log(`nat=${show(injector.get('nat'))}`);

        return injector.getAsync('nat').then((value) => {
          log(`getAsync nat=${show(value)}`);
        });
      });

      log(await settle(router.stateService.go('app')));
    });

    assert.deepEqual(log, [
      'uses="uses native value"',
      'nat="native value"',
      'getAsync nat="native value"',
      'ok app',
    ]);
  });

  it('runs a custom async policy on the resolved value', async () => {
    const log = await differential(async ({ router }, log) => {
      router.stateRegistry.register({
        name: 'app',
        resolve: [
          {
            token: 'data',
            deps: [],
            resolveFn: () => 'raw',
            policy: {
              async: (value: string) => Promise.resolve(`${value}!`),
            },
          },
        ],
      });

      router.transitionService.onSuccess({}, (trans) => {
        log(`data=${show(trans.injector().get('data'))}`);
      });

      log(await settle(router.stateService.go('app')));
    });

    assert.deepEqual(log, ['data="raw!"', 'ok app']);
  });

  it('reads a factory provider’s dependencies from `dependencies`', async () => {
    await differential(async ({ router }, log) => {
      router.stateRegistry.register({
        name: 'app',
        resolve: [
          { provide: 'value', useValue: 2 },
          // SAFETY: core's builder reads `dependencies`, which its ProviderLike type leaves out.
          {
            provide: 'doubled',
            useFactory: (value: number) => value * 2,
            dependencies: ['value'],
          } as ResolveTypes,
        ],
      });

      router.transitionService.onSuccess({}, (trans) => {
        log(`doubled=${show(trans.injector().get('doubled'))}`);
      });

      log(await settle(router.stateService.go('app')));
    });
  });

  it('prints the functions of a resolve literal it cannot read', async () => {
    const log = await differential(({ router }, log) => {
      log(
        describeError(() =>
          router.stateRegistry.register({
            name: 'bad',
            resolve: [
              // SAFETY: an invalid literal on purpose.
              // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- an unknown shape is no resolve literal
              { token: 'bad', other: () => 1 } as unknown as ResolveTypes,
            ],
          }),
        ),
      );
    });

    assert.deepEqual(log, [
      'Invalid resolve value: {"token":"bad","other":"() => 1"}',
    ]);
  });

  it('defers a function’s dependencies when no injector is set', async () => {
    await differential(({ router, services: engineServices }, log) => {
      const saved = engineServices.$injector;
      const annotated = (one: number) => one;
      annotated.$inject = ['one'];

      try {
        engineServices.$injector = undefined;

        const state = router.stateRegistry.register({
          name: 'app',
          resolve: { one: () => 1, inferred: (one: number) => one, annotated },
        });

        log(show(state.resolvables?.map(({ deps }) => deps)));
      } finally {
        engineServices.$injector = saved;
      }
    });
  });

  it('reads a decorated resolvePolicy over the declared one', async () => {
    await differential(async (engine, log) => {
      const { router } = engine;
      engine.decorate('resolvePolicy', () => ({ async: 'NOWAIT' }));

      router.stateRegistry.register({
        name: 'app',
        resolvePolicy: { async: 'WAIT' },
        resolve: { data: () => 'value' },
      });

      router.transitionService.onSuccess({}, (trans) => {
        log(`data=${show(trans.injector().get('data'))}`);
      });

      log(await settle(router.stateService.go('app')));
    });
  });

  for (const reload of [false, true])
    it(`refetches across a redirect only for the states a reload ${reload ? 'covers' : 'leaves'}`, async () => {
      await differential(async ({ router }, log) => {
        let fetches = 0;

        router.stateRegistry.register({
          name: 'parent',
          resolve: {
            data: () => {
              fetches += 1;

              return fetches;
            },
          },
        });
        router.stateRegistry.register({
          name: 'parent.child',
          redirectTo: 'parent.child.grandchild',
        });
        router.stateRegistry.register({ name: 'parent.child.grandchild' });

        router.transitionService.onSuccess({}, (trans) => {
          log(
            `${String(trans.to().name)} data=${show(trans.injector().get('data'))}`,
          );
        });

        log(await settle(router.stateService.go('parent')));
        log(
          await settle(
            router.stateService.go(
              'parent.child',
              {},
              reload ? { reload: 'parent' } : {},
            ),
          ),
        );
        log(`fetches=${fetches}`);
      });
    });
});

describe('resolves with views', () => {
  it('builds resolvables before a resolvables decorator, which chains onto them', () => {
    const router = new UIRouter();
    router.plugin(resolvesPlugin);
    router.plugin(viewsPlugin);

    router.stateRegistry.decorator('resolvables', (state, parent) => {
      // SAFETY: the built-in builder returns the resolvables the plugin built.
      const built = parent(state) as Resolvable[];

      return [...built, Resolvable.fromData('decorated', true)];
    });

    const state = router.stateRegistry.register({
      name: 'app',
      resolve: { own: () => 1 },
    });

    assert.deepEqual(
      state.resolvables?.map(({ token }) => String(token)),
      ['own', 'decorated'],
    );
  });
});
