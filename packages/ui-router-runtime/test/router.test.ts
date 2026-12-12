import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  memoryLocationPlugin as coreMemoryLocationPlugin,
  servicesPlugin,
  UIRouter as CoreRouter,
} from '@uirouter/core';
import type { MemoryLocationConfig as CoreMemoryLocationConfig } from '@uirouter/core';

import { html5MemoryLocationPlugin } from '@tools/router-oracle/core-router';
import {
  MemoryLocationConfig,
  MemoryLocationService,
  memoryLocationPlugin,
} from '../src/memory-location.ts';
import { RejectType } from '../src/rejection.ts';
import { UIRouter } from '../src/router.ts';
import type { UIRouterPlugin } from '../src/router.ts';
import type { Transition } from '../src/transition.ts';
import { installLocation } from '../src/url-service.ts';
import { urlRulesPlugin } from '../src/rules.ts';

// What the router differential suite can't reach: the headless router, a
// url service without a location, and location configs core's memory
// location only reaches through its private fields.

describe('runtime router', () => {
  it('leaves url compilation off on a headless router', async () => {
    const router = new UIRouter();
    router.stateRegistry.register({
      name: 'a',
      url: '/a/:id',
      params: { tab: 'info' },
    });

    const state = router.stateRegistry.get('a')!.$$state!();

    assert.equal(router.urlService, undefined);
    assert.equal(router.urlMatcherFactory, undefined);
    assert.equal(router.stateRegistry.root().url, null);
    assert.equal(state.url, null);
    assert.equal(state.urlPattern, null);
    assert.equal(router.stateService.href('a', { id: 'x y' }), null);
    assert.equal(
      router.stateService.href('a', { id: 'x' }, { absolute: true }),
      null,
    );

    await router.stateService.go('a', { tab: 'details' });
    assert.equal(router.globals.$current.url, null);
    assert.deepEqual(router.globals.params, { '#': null, tab: 'details' });
  });

  it('compiles already-registered states when a url plugin installs later', async () => {
    for (const install of [
      (r: UIRouter) => r.plugin(memoryLocationPlugin, { html5Mode: true }),
      (r: UIRouter) => r.plugin(urlRulesPlugin),
    ]) {
      const router = new UIRouter();

      // Includes an integer-like child state name and a queued orphan flushed after plugin install.
      router.stateRegistry.register({ name: 'a', url: '/a?x' });
      router.stateRegistry.register({ name: 'a.mid' });
      router.stateRegistry.register({ name: 'a.mid.leaf', url: '/leaf?y' });
      router.stateRegistry.register({ name: 'a.abs', url: '^/top' });
      router.stateRegistry.register({ name: 'a.empty', url: '' });
      router.stateRegistry.register({ name: 'a.empty.kid', url: '/kid' });
      router.stateRegistry.register({
        name: '1',
        parent: 'a',
        url: '/item/:id',
      });
      router.stateRegistry.register({ name: 'late.child', url: '/child' });

      install(router);
      router.stateRegistry.register({ name: 'late', url: '/late' });

      const state = (name: string) =>
        router.stateRegistry.get(name)!.$$state!();

      assert.equal(router.stateRegistry.root().urlPattern, '');
      assert.equal(state('a').urlPattern, '/a?x');
      assert.equal(state('a.mid').urlPattern, null);
      assert.equal(state('a.mid.leaf').urlPattern, '/a/leaf?x&y');
      assert.equal(state('a.abs').urlPattern, '/top');
      assert.equal(state('a.empty').urlPattern, '/a?x');
      assert.equal(state('a.empty.kid').urlPattern, '/a/kid?x');
      assert.equal(state('1').urlPattern, '/a/item/:id?x');
      assert.equal(state('late.child').urlPattern, '/late/child');
      assert.equal(
        router.stateService.href('1', { id: 'x y', x: '2' }),
        '/a/item/x%20y?x=2',
      );
      assert.equal(router.stateService.href('late.child'), '/late/child');

      await router.stateService.go('1', { id: '42', x: 'ok' });
      assert.equal(
        router.globals.$current.url?.format({ id: '42', x: 'ok' }),
        '/a/item/42?x=ok',
      );
      assert.deepEqual(router.globals.params, {
        '#': null,
        id: '42',
        x: 'ok',
      });
    }
  });

  it('backfills only its own states when a declaration is registered in two routers', () => {
    const shared = { name: 'shared', url: '/shared/:id' };
    const routerA = new UIRouter();
    const routerB = new UIRouter();

    // Register into A first, then B so shared.$$state() points at B's StateObject.
    routerA.stateRegistry.register(shared);
    routerB.stateRegistry.register(shared);

    routerA.plugin(memoryLocationPlugin, { html5Mode: true });
    routerA.plugin(urlRulesPlugin);

    const stateA = routerA.stateRegistry.matcher.find('shared')!;
    const stateB = routerB.stateRegistry.matcher.find('shared')!;

    assert.notEqual(stateA, stateB);
    assert.equal(stateA.urlPattern, '/shared/:id');
    assert.equal(routerA.stateService.href('shared', { id: '7' }), '/shared/7');
    assert.equal(
      routerA.urlService?.match({ path: '/shared/7' })?.rule.state,
      stateA,
    );

    assert.equal(routerB.urlMatcherFactory, undefined);
    assert.equal(routerB.urlService, undefined);
    assert.equal(stateB.url, null);
    assert.equal(stateB.urlPattern, null);
  });

  it('rolls back partial state compilation when backfill throws during plugin install', () => {
    const router = new UIRouter();
    router.stateRegistry.register({ name: 'ok', url: '/ok/:id' });
    router.stateRegistry.register({ name: 'bad', url: '/bad/:dup/:dup' });

    const root = router.stateRegistry.root();
    const ok = router.stateRegistry.matcher.find('ok')!;
    const priorOkParams = ok.params;

    assert.throws(
      () => router.plugin(memoryLocationPlugin, { html5Mode: true }),
      { message: /Duplicate parameter name 'dup'/ },
    );

    assert.equal(router.urlMatcherFactory, undefined);
    assert.equal(router.urlService, undefined);
    assert.equal(router.locationService, undefined);
    assert.equal(router.locationConfig, undefined);
    assert.equal(root.url, null);
    assert.equal(root.urlPattern, null);
    assert.equal(ok.url, null);
    assert.equal(ok.urlPattern, null);
    assert.equal(ok.params, priorOkParams);

    router.stateRegistry.deregister('bad');
    router.plugin(memoryLocationPlugin, { html5Mode: true });
    assert.equal(router.stateService.href('ok', { id: '3' }), '/ok/3');
  });

  it('formats a bare path for href() with url rules and no location', () => {
    const router = new UIRouter();
    router.plugin(urlRulesPlugin);
    router.stateRegistry.register({ name: 'a', url: '/a/:id' });

    assert.equal(router.stateService.href('a', { id: 'x y' }), '/a/x%20y');
    assert.equal(
      router.stateService.href('a', { id: 'x' }, { absolute: true }),
      '/a/x',
    );
  });

  it('keeps disposing past a disposable that throws, and retries it next time', () => {
    const router = new UIRouter();
    const calls: string[] = [];
    let fail = true;

    router.disposable({
      dispose() {
        calls.push('flaky');

        if (fail) throw new Error('not yet');
      },
    });
    router.disposable({ dispose: () => calls.push('steady') });
    router.disposable({});

    router.dispose();
    fail = false;
    router.dispose();
    router.dispose();

    assert.deepEqual(calls, ['flaky', 'steady', 'flaky']);
  });

  it('compiles a pattern with core config forms', () => {
    const router = new UIRouter();
    router.plugin(memoryLocationPlugin);
    const urlMatcherFactory = router.urlMatcherFactory!;

    const matcher = urlMatcherFactory.compile('/x/:id', {
      state: { params: { id: { value: 'd' } } },
      params: { id: { value: 'ignored' } },
    });

    assert.equal(String(matcher), '/x/:id');
    // No values to check: both engines return true.
    assert.equal(matcher.validates(), true);
    assert.equal(matcher.format(), '/x/d');
    assert.throws(() => matcher.exec('/x/'), {
      message: 'No url rules plugin is installed',
    });

    // Installing urlRulesPlugin later upgrades already-compiled matchers.
    router.plugin(urlRulesPlugin);
    assert.deepEqual(matcher.exec('/x/'), { id: 'd' });

    assert.throws(
      () =>
        // SAFETY: an untyped caller may pass core's injected definition function.
        (urlMatcherFactory.type as (...args: unknown[]) => void)(
          'injected',
          {},
          () => ({}),
        ),
      {
        message:
          "Injected type definitions are not supported by the runtime (type 'injected')",
      },
    );
  });

  it('upgrades state and compiled matchers for exec() regardless of plugin install order', () => {
    // Location first, states + manual matcher compiled before urlRulesPlugin installs.
    const locationFirst = new UIRouter();
    locationFirst.plugin(memoryLocationPlugin, { html5Mode: true });
    locationFirst.stateRegistry.register({ name: 'a', url: '/a/:id' });
    locationFirst.stateRegistry.register({ name: 'a.b', url: '/b?q' });
    const manual = locationFirst.urlMatcherFactory!.compile('/m/{n:int}');

    const stateMatcher =
      locationFirst.stateRegistry.get('a.b')!.$$state!().url!;

    assert.equal(stateMatcher.format({ id: '7', q: 'ok' }), '/a/7/b?q=ok');
    assert.throws(() => stateMatcher.exec('/a/7/b', { q: 'ok' }), {
      message: 'No url rules plugin is installed',
    });
    assert.throws(() => manual.exec('/m/3'), {
      message: 'No url rules plugin is installed',
    });

    locationFirst.plugin(urlRulesPlugin);
    assert.deepEqual(stateMatcher.exec('/a/7/b', { q: 'ok' }), {
      id: '7',
      q: 'ok',
    });
    assert.deepEqual(manual.exec('/m/3'), { n: 3 });
    assert.equal(
      locationFirst.urlService?.match({ path: '/a/7/b', search: { q: 'ok' } })
        ?.rule.state?.name,
      'a.b',
    );

    // Rules first, then location installed afterwards.
    const rulesFirst = new UIRouter();
    rulesFirst.plugin(urlRulesPlugin);
    rulesFirst.stateRegistry.register({ name: 'a', url: '/a/:id' });
    rulesFirst.stateRegistry.register({ name: 'a.b', url: '/b?q' });
    rulesFirst.plugin(memoryLocationPlugin, { html5Mode: true });

    const rulesStateMatcher =
      rulesFirst.stateRegistry.get('a.b')!.$$state!().url!;

    assert.deepEqual(rulesStateMatcher.exec('/a/7/b', { q: 'ok' }), {
      id: '7',
      q: 'ok',
    });
    assert.equal(
      rulesFirst.stateService.href('a.b', { id: '7', q: 'ok' }),
      '/a/7/b?q=ok',
    );
  });

  it('runs url rules without a location, which only url reads need', async () => {
    const router = new UIRouter();
    const rules = router.plugin(urlRulesPlugin);
    router.stateRegistry.register({ name: 'a', url: '/a' });

    assert.equal(router.urlService?.rules, rules.rules);
    assert.equal(router.urlService?.match({ path: '/a' })?.rule.type, 'STATE');
    assert.throws(() => router.urlService?.url(), {
      message: 'No location plugin is installed',
    });
    assert.throws(() => router.urlService?.config.html5Mode(), {
      message: 'No location plugin is installed',
    });
    // Without a location there is no url shape, so href is the bare path.
    assert.equal(router.stateService.href('a', {}, { absolute: true }), '/a');

    await router.stateService.go('a');
    // The same target again is ignored, which would put back a url if there were one.
    await router.stateService.go('a');
    assert.equal(router.globals.current.name, 'a');

    router.dispose();
    assert.equal(router.urlService?.match({ path: '/a' }), undefined);
  });

  it('leaves the url alone for params that fail to format', () => {
    const router = new UIRouter();
    router.plugin(memoryLocationPlugin);
    const matcher = router.urlMatcherFactory!.compile('/n/{id:int}');
    const urlService = router.urlService!;

    urlService.url('/start');
    urlService._push(matcher, { id: 'x' }, { replace: false });
    assert.equal(urlService.url(), '/start');
    urlService._push(matcher, { id: 4 }, { replace: true });
    assert.equal(urlService.url(), '/n/4');
  });

  it('retries a disposable that failed, after another disposes the router from inside its own dispose', () => {
    const router = new UIRouter();
    let nested = false;
    let attempts = 0;

    router.disposable({
      dispose(owner: UIRouter) {
        if (nested) return;
        nested = true;
        owner.dispose();
      },
    });
    router.disposable({
      dispose() {
        attempts++;
        throw new Error('not yet');
      },
    });

    // Once inside the nested dispose, once more in the outer one.
    router.dispose();
    assert.equal(attempts, 2);
    router.dispose();
    assert.equal(attempts, 3);
  });
});

describe('built-in plugins in any install order', () => {
  type Install = (router: UIRouter, log: (line: string) => void) => void;

  const view = (router: UIRouter) =>
    `rules ${router.urlService?.rules?.rules().length ?? 'none'}, writes url ${String(router.urlService?._updateUrl !== undefined)}`;

  // Logs what each plugin's dispose sees before it runs.
  const watched = (
    router: UIRouter,
    log: (line: string) => void,
    plugin: UIRouterPlugin,
  ) => {
    const { dispose } = plugin;

    plugin.dispose = (owner: UIRouter) => {
      log(`dispose ${plugin.name}: ${view(router)}`);
      dispose?.call(plugin, owner);
    };
  };

  const INSTALLS = {
    location: (router, log) =>
      watched(
        router,
        log,
        router.plugin(memoryLocationPlugin, { html5Mode: true }),
      ),
    rules: (router, log) => watched(router, log, router.plugin(urlRulesPlugin)),
    spy: (router, log) =>
      watched(
        router,
        log,
        router.plugin(function spy() {
          return { name: 'spy' };
        }),
      ),
  } satisfies Record<string, Install>;

  type Name = keyof typeof INSTALLS;

  const permutations = (items: Name[]): Name[][] =>
    items.length <= 1
      ? [items]
      : items.flatMap((item) =>
          permutations(items.filter((each) => each !== item)).map((rest) => [
            item,
            ...rest,
          ]),
        );

  const run = async (order: Name[]) => {
    const router = new UIRouter();
    const lines: string[] = [];
    const log = (line: string) => lines.push(line);

    router.transitionService.onSuccess(
      {},
      () => {
        log(`user hook sees ${router.urlService?.path() ?? 'none'}`);
      },
      { priority: 9999 },
    );

    for (const name of order) INSTALLS[name](router, log);
    router.stateRegistry.register({ name: 'a', url: '/a' });
    await router.stateService.go('a');
    log(
      `url ${router.urlService?.url()}, match ${String(router.urlService?.match({ path: '/a' })?.rule.type)}`,
    );
    router.dispose();

    return lines;
  };

  it('hooks, url writes and dispose see the same thing whatever the order', async () => {
    const DISPOSED = {
      location: 'dispose vanilla.memoryLocation: rules 0, writes url true',
      spy: 'dispose spy: rules 0, writes url true',
    };

    // The url rules go first, as core's url service; other plugins follow in install order, as core's do.
    for (const order of permutations(['location', 'rules', 'spy']))
      assert.deepEqual(
        await run(order),
        [
          'user hook sees /a',
          'url /a, match STATE',
          'dispose runtime.urlRules: rules 0, writes url true',
          ...order
            .filter((name) => name !== 'rules')
            .map((name) => DISPOSED[name]),
        ],
        order.join(', '),
      );
  });

  it("disposes core's url rules before a plugin installed first, as the runtime does", () => {
    const core = new CoreRouter();
    let seen: number | undefined;

    core.plugin(function spy() {
      return {
        name: 'spy',
        dispose: () => {
          seen = core.urlService.rules.rules().length;
        },
      };
    });
    core.plugin(servicesPlugin);
    core.plugin(coreMemoryLocationPlugin);
    core.stateRegistry.register({ name: 'a', url: '/a' });
    assert.equal(core.urlService.rules.rules().length, 1);
    core.dispose();

    assert.equal(seen, 0);
  });
});

describe('differential: url writes and location listeners vs @uirouter/core', () => {
  it('writes the url before an earlier onSuccess hook at the same priority', async () => {
    const seen = async (
      router: CoreRouter | UIRouter,
      install: () => void,
    ): Promise<string[]> => {
      const urls: string[] = [];

      router.transitionService.onSuccess(
        {},
        () => {
          urls.push(router.urlService?.path() ?? 'none');
        },
        { priority: 9999 },
      );
      install();
      router.stateRegistry.register({ name: 'a', url: '/a' });
      await router.stateService.go('a');

      return urls;
    };

    const core = new CoreRouter();
    core.plugin(servicesPlugin);

    const runtime = new UIRouter();

    const expected = await seen(core, () =>
      core.plugin(coreMemoryLocationPlugin),
    );

    assert.deepEqual(expected, ['/a']);
    assert.deepEqual(
      await seen(runtime, () => runtime.plugin(memoryLocationPlugin)),
      expected,
    );
  });

  it('keeps writing urls after a location plugin is disposed, or installed again', async () => {
    const steps = async (
      router: CoreRouter | UIRouter,
      install: () => { dispose?(router: never): void },
    ): Promise<string[]> => {
      const urls: string[] = [];
      const first = install();

      for (const name of ['a', 'b', 'c'])
        router.stateRegistry.register({ name, url: `/${name}` });

      const go = async (name: string) => {
        await router.stateService.go(name);
        urls.push(`${name} ${router.urlService?.url() ?? 'none'}`);
      };

      await go('a');
      router.dispose(first);
      await go('b');
      install();
      await go('c');
      router.dispose(first);
      await go('a');

      return urls;
    };

    const core = new CoreRouter();
    core.plugin(servicesPlugin);

    const runtime = new UIRouter();

    const expected = await steps(core, () =>
      core.plugin(coreMemoryLocationPlugin),
    );

    assert.deepEqual(expected, ['a /a', 'b /b', 'c /c', 'a /a']);
    assert.deepEqual(
      await steps(runtime, () =>
        runtime.plugin(memoryLocationPlugin, { html5Mode: true }),
      ),
      expected,
    );
  });

  it('notifies the live listeners: one removed mid-notify is skipped', () => {
    type Location = {
      url(url?: string): string;
      onChange(callback: () => void): () => void;
    };

    const notify = (location: Location): string[] => {
      const calls: string[] = [];
      let removeB = () => {};

      location.onChange(() => {
        calls.push('a');
        removeB();
        location.onChange(() => calls.push('late'));
      });
      removeB = location.onChange(() => calls.push('b'));
      location.onChange(() => calls.push('c'));
      location.url('/x');

      return calls;
    };

    const core = new CoreRouter();
    core.plugin(servicesPlugin);
    core.plugin(coreMemoryLocationPlugin);

    const { locationService } = core;

    const expected = notify({
      url: (url) => locationService.url(url),
      // SAFETY: core's onChange returns its deregistration, typed as a plain Function.
      onChange: (callback) => locationService.onChange(callback) as () => void,
    });

    assert.deepEqual(expected, ['a', 'c', 'late']);
    assert.deepEqual(notify(new MemoryLocationService()), expected);
  });

  it('drops a bare trailing # when round-tripping urls, as core buildUrl does', () => {
    const core = new CoreRouter();
    core.plugin(servicesPlugin);
    core.plugin(coreMemoryLocationPlugin);

    const runtime = new UIRouter();
    runtime.plugin(memoryLocationPlugin);

    for (const [input, expected] of [
      ['/a#', '/a'],
      ['/a?x=1#', '/a?x=1'],
      ['/a#b', '/a#b'],
    ]) {
      assert.equal(core.urlService.url(input), expected);
      assert.equal(runtime.urlService!.url(input), expected);
    }
  });
});

// Core's memory location config keeps its base and port in private fields.
type CoreConfigFields = CoreMemoryLocationConfig & {
  _baseHref: string;
  _port: number;
};

class FixedLocationConfig extends MemoryLocationConfig {
  readonly #baseHref: string;
  readonly #port: number;

  constructor(html5Mode: boolean, baseHref: string, port: number) {
    super(html5Mode);
    this.#baseHref = baseHref;
    this.#port = port;
  }

  override baseHref(): string {
    return this.#baseHref;
  }

  override port(): number {
    return this.#port;
  }
}

describe('differential: href base and port vs @uirouter/core', () => {
  for (const html5Mode of [true, false]) {
    for (const baseHref of ['', '/', '/app/', '/app/index.html']) {
      for (const port of [80, 443, 8080]) {
        it(`html5 ${html5Mode}, base '${baseHref}', port ${port}`, () => {
          const core = new CoreRouter();
          core.plugin(servicesPlugin);
          core.plugin(
            html5Mode ? html5MemoryLocationPlugin : coreMemoryLocationPlugin,
          );
          // SAFETY: core's memory config holds these fields; the server one extends it.
          const fields = core.locationConfig as CoreConfigFields;
          fields._baseHref = baseHref;
          fields._port = port;

          const runtime = new UIRouter();
          installLocation(
            runtime,
            'shaped',
            new MemoryLocationService(),
            new FixedLocationConfig(html5Mode, baseHref, port),
          );

          for (const router of [core, runtime])
            router.stateRegistry.register({ name: 'a', url: '/a/:id' });

          for (const absolute of [false, true])
            assert.equal(
              runtime.stateService.href('a', { id: 1 }, { absolute }),
              core.stateService.href('a', { id: 1 }, { absolute }),
            );
        });
      }
    }
  }
});

describe("differential: StateObject's params vs @uirouter/core", () => {
  const STATES = [
    { name: 'a', url: '/a/:id?q', params: { cfg: 1 } },
    { name: 'a.b', url: '/b/:sub', params: { extra: { value: 'x' } } },
    { name: 'a.b.c', params: { own: null } },
    { name: 'a.abs', url: '^/abs/:x' },
    // Integer-like ids: core lists own params in values(params) order.
    { name: 'a.num', url: '/n/:b/:1/:0?z&2', params: { 9: 'x', c: 'y' } },
  ];

  const ids = (params: readonly { id: string }[]) => params.map(({ id }) => id);

  const runtime = new UIRouter();
  runtime.plugin(memoryLocationPlugin);
  const core = new CoreRouter();
  core.plugin(servicesPlugin);

  for (const state of STATES) {
    runtime.stateRegistry.register({ ...state });
    core.stateRegistry.register({ ...state });
  }

  for (const name of ['', 'a', 'a.b', 'a.b.c', 'a.abs', 'a.num'])
    it(`agrees for '${name || 'root'}'`, () => {
      const ours = runtime.stateRegistry.get(name)!.$$state!();
      const theirs = core.stateRegistry.get(name).$$state!();

      assert.deepEqual(ids(ours.parameters()), ids(theirs.parameters()));
      assert.deepEqual(
        ids(ours.parameters({ inherit: false })),
        ids(theirs.parameters({ inherit: false })),
      );
      assert.deepEqual(Object.keys(ours.params), Object.keys(theirs.params));
      assert.deepEqual(
        ids(ours.parameters({ inherit: undefined })),
        ids(theirs.parameters({ inherit: undefined })),
      );
      assert.deepEqual(
        ids(ours.parameters({ matchingKeys: null })),
        ids(theirs.parameters({ matchingKeys: null })),
      );
      assert.deepEqual(
        ids(ours.parameters({ matchingKeys: { id: 1, own: 1, none: 1 } })),
        ids(theirs.parameters({ matchingKeys: { id: 1, own: 1, none: 1 } })),
      );

      for (const id of [
        '#',
        'id',
        'q',
        'cfg',
        'sub',
        'extra',
        'own',
        'x',
        'none',
      ]) {
        assert.equal(ours.parameter(id)?.id, theirs.parameter(id)?.id, id);
        assert.equal(
          ours.parameter(id, { inherit: true })?.id,
          theirs.parameter(id, { inherit: true })?.id,
          `${id}, inherited`,
        );
      }
    });
});

describe('LocationServices.rollback hook', () => {
  class RecordingLocationService extends MemoryLocationService {
    readonly urlWrites: { url: string; replace?: boolean }[] = [];
    readonly rollbacks: { url: string; transition: Transition }[] = [];
    readonly #handle: (url: string, transition: Transition) => boolean | void;

    constructor(
      handle: (url: string, transition: Transition) => boolean | void,
    ) {
      super();
      this.#handle = handle;
    }

    override url(newUrl?: string, replace?: boolean): string {
      if (newUrl !== undefined) this.urlWrites.push({ url: newUrl, replace });

      return super.url(newUrl);
    }

    rollback(url: string, transition: Transition): boolean | void {
      this.rollbacks.push({ url, transition });

      return this.#handle(url, transition);
    }
  }

  const setup = (
    handle: (url: string, transition: Transition) => boolean | void,
  ) => {
    const router = new UIRouter();
    const service = new RecordingLocationService(handle);
    installLocation(
      router,
      'recording',
      service,
      new MemoryLocationConfig(true),
    );
    router.plugin(urlRulesPlugin);
    router.stateRegistry.register({ name: 'a', url: '/a' });
    router.stateRegistry.register({ name: 'b', url: '/b' });
    router.stateRegistry.register({ name: 'c', url: '/c' });

    return { router, service };
  };

  it('calls rollback(lastGoodUrl, rejectedTransition) on abort and skips replace when it returns true', async () => {
    const { router, service } = setup(() => true);

    await router.stateService.go('a');
    assert.equal(service.rollbacks.length, 0);

    router.transitionService.onBefore({ to: 'b' }, () => false);
    service.url('/b');
    service.urlWrites.length = 0;

    const promise = router.stateService.transitionTo(
      'b',
      {},
      { source: 'url' },
    );

    await assert.rejects(promise);

    assert.equal(service.rollbacks.length, 1);
    assert.equal(service.rollbacks[0].url, '/a');
    assert.equal(service.rollbacks[0].transition, promise.transition);
    assert.equal(
      service.rollbacks[0].transition.error()?.type,
      RejectType.ABORTED,
    );
    assert.deepEqual(service.urlWrites, []);
    assert.equal(service.url(), '/b');
  });

  it('falls back to url(lastGoodUrl, true) when rollback returns false or undefined', async () => {
    for (const outcome of [false, undefined] as const) {
      const { router, service } = setup(() => outcome);

      await router.stateService.go('a');
      router.transitionService.onBefore({ to: 'b' }, () => false);

      service.url('/b');
      service.urlWrites.length = 0;

      await assert.rejects(
        router.stateService.transitionTo('b', {}, { source: 'url' }),
      );

      assert.equal(service.rollbacks.length, 1);
      assert.equal(service.rollbacks[0].url, '/a');
      assert.deepEqual(service.urlWrites, [{ url: '/a', replace: true }]);
      assert.equal(service.url(), '/a');
    }
  });

  it('passes an ignored transition to rollback so a plugin can distinguish IGNORED from ABORTED', async () => {
    const { router, service } = setup(
      (_url, transition) => transition.error()?.type === RejectType.ABORTED,
    );

    await router.stateService.go('a');
    service.url('/a?extra=1');
    service.urlWrites.length = 0;

    const promise = router.stateService.transitionTo(
      'a',
      {},
      { source: 'url' },
    );

    await promise;

    assert.equal(service.rollbacks.length, 1);
    assert.equal(service.rollbacks[0].url, '/a');
    assert.equal(service.rollbacks[0].transition, promise.transition);
    assert.equal(
      service.rollbacks[0].transition.error()?.type,
      RejectType.IGNORED,
    );
    assert.deepEqual(service.urlWrites, [{ url: '/a', replace: true }]);
    assert.equal(service.url(), '/a');
  });

  it('passes the redirected transition whose originalTransition() keeps source url', async () => {
    const { router, service } = setup(() => true);

    await router.stateService.go('a');
    router.transitionService.onBefore({ to: 'b' }, (trans) =>
      trans.router.stateService.target('c'),
    );
    router.transitionService.onBefore({ to: 'c' }, () => false);

    service.url('/b');
    service.urlWrites.length = 0;

    await assert.rejects(
      router.stateService.transitionTo('b', {}, { source: 'url' }),
    );

    assert.equal(service.rollbacks.length, 1);
    const { url, transition } = service.rollbacks[0];
    assert.equal(url, '/a');
    assert.equal(transition.to().name, 'c');
    assert.equal(transition.originalTransition().options().source, 'url');
    assert.deepEqual(service.urlWrites, []);
  });

  it('does not call rollback on _update(true), unchanged urls, or direct _update(false)', async () => {
    const { router, service } = setup(() => true);

    await router.stateService.go('a');
    router.urlService!._update(true);
    assert.equal(service.rollbacks.length, 0);

    // Rejected transition where the url never diverged from '/a'.
    router.transitionService.onBefore({ to: 'b' }, () => false);
    await assert.rejects(router.stateService.go('b'));
    assert.equal(service.rollbacks.length, 0);

    // Direct _update(false) with no transition falls back to replace without calling rollback.
    service.url('/b');
    service.urlWrites.length = 0;
    router.urlService!._update(false);
    assert.equal(service.rollbacks.length, 0);
    assert.deepEqual(service.urlWrites, [{ url: '/a', replace: true }]);
  });
});
