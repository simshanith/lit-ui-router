import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';

import { Resolvable, resolvesPlugin } from '../src/resolve-context.ts';
import { UIRouter } from '../src/router.ts';
import type { StateDeclaration } from '../src/state-tree.ts';
import { Category, Trace, tracePlugin } from '../src/trace.ts';
import type { Transition } from '../src/transition.ts';
import { type ActiveUIView, viewsPlugin } from '../src/view-service.ts';

import { settle } from './engine-router.ts';
import { captureConsole, runtimeTrace } from './trace-cases.ts';

// What the plugin adds to core's trace, and how it installs; trace.differential.test.ts holds the lines it shares with core.

const routerWith = (...states: StateDeclaration[]): UIRouter => {
  const router = new UIRouter();

  for (const state of states) router.stateRegistry.register(state);

  return router;
};

const HOME_LINES = [
  `Transition #0-R: Started  -> "Transition#0( ''{} -> 'home'{} )"`,
  `Transition #0-R: <- Success  "Transition#0( ''{} -> 'home'{} )", final state: home`,
];

describe('tracePlugin', () => {
  it('returns its tracer, sets router.trace, and starts with every category off', () => {
    const router = new UIRouter();

    assert.equal(router.trace, undefined);

    const plugin = router.plugin(tracePlugin);

    assert.equal(plugin.name, 'runtime.trace');
    assert.ok(plugin.trace instanceof Trace);
    assert.equal(router.trace, plugin.trace);
    assert.equal(router.getPlugin('runtime.trace'), plugin);
    assert.deepEqual(
      Object.values(Category).map((category) => plugin.trace.enabled(category)),
      [false, false, false, false, false],
    );
    // Installing again returns the plugin already installed.
    assert.equal(router.plugin(tracePlugin), plugin);
  });

  it("keeps core's category numbers", () => {
    assert.deepEqual(Category, {
      RESOLVE: 0,
      TRANSITION: 1,
      HOOK: 2,
      UIVIEW: 3,
      VIEWCONFIG: 4,
    });
  });

  it('traces a headless router, and logs nothing for the plugins it lacks', async () => {
    const router = routerWith({ name: 'home' });
    const { trace } = router.plugin(tracePlugin);

    trace.enable();

    assert.deepEqual(
      await captureConsole(async () => {
        await router.stateService.go('home');
      }),
      HOME_LINES,
    );
  });

  it('logs nothing while every category is off, and stops when one is turned off', async () => {
    const router = routerWith({ name: 'home' }, { name: 'about' });
    const { trace } = router.plugin(tracePlugin);

    assert.deepEqual(
      await captureConsole(async () => {
        await router.stateService.go('about');
        trace.enable('TRANSITION');
        trace.disable(Category.TRANSITION);
        await router.stateService.go('home');
      }),
      [],
    );
  });

  it("leaves the order and the arguments of an app's onCreate hooks as they are", async () => {
    const calls = async (traced: boolean) => {
      const router = routerWith({ name: 'home' });
      const seen: unknown[] = [];

      const watch = (name: string, priority?: number) => {
        router.transitionService.onCreate(
          {},
          (...args) => {
            seen.push([name, args.length, args[0].$id, args[0].to().name]);
          },
          { priority },
        );
      };

      watch('before');
      watch('before, low', -10);

      if (traced) router.plugin(tracePlugin).trace.enable();

      watch('after');
      watch('after, high', 10);
      await router.stateService.go('home');

      return seen;
    };

    let traced: unknown[] = [];

    await captureConsole(async () => {
      traced = await calls(true);
    });

    assert.equal(traced.length, 4);
    assert.deepEqual(traced, await calls(false));
  });

  it('gives each router its own switches', async () => {
    const quiet = routerWith({ name: 'home' });
    const traced = routerWith({ name: 'home' });

    quiet.plugin(tracePlugin);
    traced.plugin(tracePlugin).trace.enable('TRANSITION');

    assert.equal(quiet.trace!.enabled('TRANSITION'), false);
    assert.deepEqual(
      await captureConsole(async () => {
        await quiet.stateService.go('home');
        await traced.stateService.go('home');
      }),
      HOME_LINES,
    );
  });

  it('shares a tracer between the routers it is given to', async () => {
    const trace = new Trace();
    const first = routerWith({ name: 'home' });
    const second = routerWith({ name: 'home' });

    assert.equal(first.plugin(tracePlugin, { trace }).trace, trace);
    assert.equal(second.plugin(tracePlugin, { trace }).trace, trace);
    trace.enable('TRANSITION');

    assert.deepEqual(
      await captureConsole(async () => {
        await first.stateService.go('home');
        await second.stateService.go('home');
      }),
      [...HOME_LINES, ...HOME_LINES],
    );
  });

  it('keeps the tracer of its first install, and warns when a later one names another', async () => {
    const router = new UIRouter();
    const shared = new Trace();
    const plugin = router.plugin(tracePlugin, { trace: shared });

    assert.deepEqual(
      await captureConsole(() => {
        assert.equal(router.plugin(tracePlugin), plugin);
        assert.equal(router.plugin(tracePlugin, { trace: shared }), plugin);
      }),
      [],
    );

    assert.deepEqual(
      await captureConsole(() => {
        assert.equal(
          router.plugin(tracePlugin, { trace: new Trace() }),
          plugin,
        );
      }),
      [
        'warn tracePlugin is already installed on this router: its tracer stays, and the `trace` option is ignored',
      ],
    );

    assert.equal(router.trace, shared);
    assert.equal(router.getPlugin().length, 1);
  });

  it('disposes once with its router, however often it was installed', async () => {
    const router = routerWith({ name: 'home' });
    const { trace } = router.plugin(tracePlugin);

    router.plugin(tracePlugin);
    router.stateService.defaultErrorHandler(() => undefined);
    trace.enable('TRANSITION');
    router.dispose();

    // As core's, the tracer stays on a disposed router.
    assert.equal(router.trace, trace);
    assert.deepEqual(
      await captureConsole(async () => {
        await router.stateService.go('home').catch(() => undefined);
      }),
      [],
    );
  });

  it('logs the rows of a sync where the console has no table()', async () => {
    const router = new UIRouter();
    const { viewService } = router.plugin(viewsPlugin);
    const { trace } = router.plugin(tracePlugin);

    trace.enable('VIEWCONFIG');

    assert.deepEqual(
      await captureConsole(() => {
        // SAFETY: a console without table(), as some hosts have.
        (console as { table?: unknown }).table = undefined;
        viewService.sync();
      }),
      [''],
    );
  });

  it('stops tracing when the plugin is disposed, and installs afresh after', async () => {
    const router = routerWith({ name: 'home' }, { name: 'about' });
    const { viewService } = router.plugin(viewsPlugin);
    const plugin = router.plugin(tracePlugin);

    plugin.trace.enable();
    router.dispose(plugin);

    // As core's, the tracer stays, with no hooks behind it; the next install replaces it.
    assert.equal(router.trace, plugin.trace);
    assert.deepEqual(
      await captureConsole(async () => {
        await router.stateService.go('home');
        viewService.sync();
      }),
      [],
    );

    const again = router.plugin(tracePlugin);

    assert.notEqual(again, plugin);
    assert.equal(router.trace, again.trace);
    again.trace.enable('TRANSITION');
    assert.deepEqual(
      await captureConsole(async () => {
        await router.stateService.go('about');
      }),
      [
        `Transition #1-R: Started  -> "Transition#1( 'home'{} -> 'about'{} )"`,
        `Transition #1-R: <- Success  "Transition#1( 'home'{} -> 'about'{} )", final state: about`,
      ],
    );
  });

  it('logs syncs of a views plugin installed after it, from the next transition on', async () => {
    const router = routerWith({ name: 'home' });
    const { trace } = router.plugin(tracePlugin);
    const { viewService } = router.plugin(viewsPlugin);

    trace.enable('VIEWCONFIG');

    assert.deepEqual(
      await captureConsole(async () => {
        // Not logged: the plugin hasn't met the view service yet.
        viewService.sync();
        await router.stateService.go('home');
        viewService.sync();
      }),
      ['table []'],
    );
  });

  it('logs no RESOLVE line without the resolves plugin', async () => {
    const router = routerWith({ name: 'home' });
    const { trace } = router.plugin(tracePlugin);

    trace.enable('RESOLVE');

    assert.deepEqual(
      await captureConsole(async () => {
        await router.stateService.go('home');
      }),
      [],
    );
  });

  it('leaves out a value a hook adds as data, which nothing resolved', async () => {
    const router = routerWith({ name: 'home' });

    router.plugin(resolvesPlugin);
    const { trace } = router.plugin(tracePlugin);

    trace.enable('RESOLVE');
    router.transitionService.onStart({}, (transition) => {
      transition.addResolvable(Resolvable.fromData('added', 1));
    });

    assert.deepEqual(
      await captureConsole(async () => {
        await router.stateService.go('home');
      }),
      [
        'Transition #0-R:         Resolving (root),home (EAGER)',
        'Transition #0-R:         Resolving (root),home (LAZY)',
        'Transition #0-R:         Resolving (root),home (LAZY)',
      ],
    );
  });

  it('logs nothing for a value still loading when its transition fails, if it then rejects', async () => {
    let fail = (_reason: Error): void => undefined;

    const router = new UIRouter();

    router.plugin(resolvesPlugin);
    const { trace } = router.plugin(tracePlugin);

    router.stateRegistry.register({
      name: 'home',
      resolve: [
        {
          token: 'fails',
          deps: [],
          resolveFn: () => Promise.reject(new Error('first')),
        },
        {
          token: 'slow',
          deps: [],
          resolveFn: () =>
            new Promise<string>((_resolve, reject) => {
              fail = reject;
            }),
        },
      ],
    });

    router.stateService.defaultErrorHandler(() => undefined);
    trace.enable('RESOLVE');

    assert.deepEqual(
      await captureConsole(async () => {
        await assert.rejects(router.stateService.go('home'));
        fail(new Error('later'));
      }),
      [
        'Transition #0-R:         Resolving (root),home (EAGER)',
        'Transition #0-R:         Resolving (root),home (LAZY)',
      ],
    );
  });

  for (const proceeds of [true, false])
    it(`logs a value the last hook fetches before it ${proceeds ? 'lets the transition succeed' : 'aborts it'}`, async () => {
      const router = routerWith({ name: 'home' });

      router.plugin(resolvesPlugin);
      const { trace } = router.plugin(tracePlugin);

      trace.enable('RESOLVE');
      router.transitionService.onFinish({}, async (transition) => {
        transition.addResolvable({
          token: 'added',
          deps: [],
          resolveFn: () => 'A',
        });
        await transition.injector().getAsync('added');

        return proceeds;
      });

      const lines = await captureConsole(async () => {
        await router.stateService.go('home').catch(() => undefined);
      });

      assert.equal(
        lines.at(-1),
        'Transition #0-R:               <- Resolved  Resolvable(token: "added", requires: []) to: "A"',
      );
    });

  it('logs a value still loading when its transition ends, once it resolves', async () => {
    let finish = (_value: string): void => undefined;

    const router = new UIRouter();

    router.plugin(resolvesPlugin);
    const { trace } = router.plugin(tracePlugin);

    router.stateRegistry.register({
      name: 'home',
      resolve: [
        {
          token: 'slow',
          deps: [],
          policy: { async: 'NOWAIT' },
          resolveFn: () =>
            new Promise<string>((resolve) => {
              finish = resolve;
            }),
        },
      ],
    });

    trace.enable('RESOLVE', 'TRANSITION');

    assert.deepEqual(
      await captureConsole(async () => {
        await router.stateService.go('home');
        console.log('settled');
        finish('S');
      }),
      [
        HOME_LINES[0],
        'Transition #0-R:         Resolving (root),home (EAGER)',
        'Transition #0-R:         Resolving (root),home (LAZY)',
        'Transition #0-R:         Resolving (root),home (LAZY)',
        HOME_LINES[1],
        'settled',
        'Transition #0-R:               <- Resolved  Resolvable(token: "slow", requires: []) to: "S"',
      ],
    );
  });
});

describe('tracePlugin, for an aborted transition', () => {
  const ABORTED_LINES = [
    `Transition #0-R: Started  -> "Transition#0( ''{} -> 'home'{} )"`,
    `Transition #0-R: <- Rejected "Transition#0( ''{} -> 'home'{} )", reason: Transition Rejection($id: N type: 3, message: The transition has been aborted, detail: undefined)`,
  ];

  /** A traced router whose transitions wait for `release` or `fail`. */
  const held = () => {
    let release!: () => void;
    let fail!: (reason: { toString(): string }) => void;

    const gate = new Promise<void>((resolve, reject) => {
      release = resolve;
      fail = reject;
    });

    const router = routerWith({ name: 'home' });
    const plugin = router.plugin(tracePlugin);

    plugin.trace.enable('TRANSITION');
    router.transitionService.onStart({}, () => gate);

    return { router, plugin, release, fail };
  };

  for (const priority of [0, 10])
    it(`logs the end of one an onCreate hook registered before the plugin aborts, at priority ${priority}`, async () => {
      const router = routerWith({ name: 'home' });

      router.transitionService.onCreate(
        {},
        (transition) => {
          transition.abort();
        },
        { priority },
      );
      router.plugin(tracePlugin).trace.enable('TRANSITION');

      assert.deepEqual(
        await captureConsole(() => {
          router.stateService.go('home').catch(() => undefined);
        }),
        // As core's, it never started.
        [ABORTED_LINES[1]],
      );
    });

  it('leaves no unhandled rejection, and calls no error handler', async () => {
    const { router, release } = held();
    const unhandled: unknown[] = [];
    const handled: unknown[] = [];
    const listener = (reason: Error) => unhandled.push(reason);

    router.stateService.defaultErrorHandler((error) => {
      handled.push(error);
    });
    process.on('unhandledRejection', listener);

    try {
      assert.deepEqual(
        await captureConsole(async () => {
          const { transition } = router.stateService.go('home');

          await settle();
          transition!.abort();
          release();
        }),
        ABORTED_LINES,
      );
      // Node reports one once the microtasks drain.
      await new Promise((resolve) => {
        setTimeout(resolve, 0);
      });
      assert.deepEqual(unhandled, []);
      assert.deepEqual(handled, []);
    } finally {
      process.off('unhandledRejection', listener);
    }
  });

  it('logs the end of one still running when the plugin is disposed', async () => {
    const { router, plugin, release } = held();

    assert.deepEqual(
      await captureConsole(async () => {
        const { transition } = router.stateService.go('home');

        await settle();
        router.dispose(plugin);
        transition!.abort();
        release();
      }),
      ABORTED_LINES,
    );
  });

  it('holds no aborted transition once it has ended', async () => {
    const { router, release } = held();
    const refs: WeakRef<Transition>[] = [];

    router.transitionService.onCreate({}, (transition) => {
      refs.push(new WeakRef(transition));
    });

    await captureConsole(async () => {
      for (let run = 0; run < 3; run++) {
        router.stateService.go('home').transition!.abort();
        await settle();
      }

      release();
    });
    setFlagsFromString('--expose-gc');
    // SAFETY: the flag defines gc() in a new context.
    (runInNewContext('gc') as () => void)();

    // The router's own globals keep the last one.
    assert.deepEqual(
      refs.map((ref) => ref.deref() === undefined),
      [true, true, false],
    );
  });

  it("hands the default error handler a throw from the reason's own toString()", async () => {
    const { router, fail } = held();
    const handled: unknown[] = [];

    router.stateService.defaultErrorHandler((error) => {
      // SAFETY: the handler gets a Rejection here.
      handled.push((error as { detail: unknown }).detail);
    });

    const unprintable = new Error('no');

    const reason = {
      toString(): string {
        throw unprintable;
      },
    };

    assert.deepEqual(
      await captureConsole(async () => {
        const { transition } = router.stateService.go('home');

        await settle();
        transition!.abort();
        fail(reason);
      }),
      [ABORTED_LINES[0]],
    );
    assert.deepEqual(handled, [unprintable, reason]);
  });
});

describe('Trace', () => {
  it('registers a category that enable() and disable() then cover', () => {
    const trace = new Trace();

    trace.registerCategory('HYDRATION');
    trace.registerCategory('HYDRATION');
    assert.equal(trace.enabled('HYDRATION'), false);

    trace.enable();
    assert.equal(trace.enabled('HYDRATION'), true);
    assert.equal(trace.enabled('TRANSITION'), true);

    trace.disable('HYDRATION');
    assert.equal(trace.enabled('HYDRATION'), false);
    assert.equal(trace.enabled('TRANSITION'), true);

    trace.enable('HYDRATION');
    trace.disable();
    assert.equal(trace.enabled('HYDRATION'), false);
  });

  it('switches an unregistered name alone, outside enable() with no argument', () => {
    const trace = new Trace();

    trace.enable('PRERENDER');
    assert.equal(trace.enabled('PRERENDER'), true);
    assert.equal(trace.enabled('HYDRATION'), false);

    trace.disable();
    assert.equal(trace.enabled('PRERENDER'), true);

    trace.disable('PRERENDER');
    trace.enable();
    assert.equal(trace.enabled('PRERENDER'), false);
  });

  it('warns that HOOK logs nothing when it is named, and keeps its switch', async () => {
    const { router, trace } = runtimeTrace.create();

    router.stateRegistry.register({ name: 'home' });
    router.transitionService.onStart({}, () => undefined);

    assert.deepEqual(
      await captureConsole(async () => {
        trace.enable();
        trace.disable();
        trace.enable('HOOK');
        trace.enable(Category.HOOK);
        await router.stateService.go('home');
      }),
      [
        'warn The HOOK trace category logs nothing on ui-router-runtime yet',
        'warn The HOOK trace category logs nothing on ui-router-runtime yet',
      ],
    );
    assert.equal(trace.enabled('HOOK'), true);
  });

  it("names a ui-view's creation context: a state or the root", async () => {
    const trace = new Trace();

    const uiView = (
      id: number,
      creationContext: ActiveUIView['creationContext'],
    ): ActiveUIView => ({
      $type: 'test',
      id,
      name: '$default',
      fqn: '$default',
      config: undefined,
      creationContext,
      configUpdated: () => undefined,
    });

    trace.enable('UIVIEW');

    assert.deepEqual(
      await captureConsole(() => {
        trace.traceUIViewEvent('Seen', uiView(0, { name: 'home' }));
        trace.traceUIViewEvent('Seen', uiView(1, { name: '' }));
      }),
      [
        'ui-view: Seen                           [ui-view#0 test:$default ($default@home)]',
        'ui-view: Seen                           [ui-view#1 test:$default ($default@(root))]',
      ],
    );
  });

  it('logs a ui-view event for a tracer derived from it that answers enabled() itself', async () => {
    const trace = new Trace();

    // SAFETY: an Object.create of a Trace inherits every member, as lit-ui-router-ssr's wrapper does.
    const derived = Object.create(trace, {
      enabled: { value: () => true },
    }) as Trace;

    assert.deepEqual(
      await captureConsole(() => {
        trace.traceUIViewEvent('Adopted', undefined);
        derived.traceUIViewEvent('Adopted', undefined, ', outcome: adopted');
        derived.traceUIViewConfigUpdated(undefined, 'home');
      }),
      [
        'ui-view: Adopted                        ui-view (defunct), outcome: adopted',
        "ui-view: Updating                       ui-view (defunct) with ViewConfig from context='home'",
      ],
    );
  });
});
