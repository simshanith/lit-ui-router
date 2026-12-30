import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  memoryLocationPlugin as coreMemoryLocationPlugin,
  servicesPlugin,
  UIRouter as CoreRouter,
} from '@uirouter/core';
import type { MemoryLocationConfig as CoreMemoryLocationConfig } from '@uirouter/core';

import {
  coreRouter,
  html5MemoryLocationPlugin,
} from '@tools/router-oracle/core-router';
import {
  MemoryLocationConfig,
  MemoryLocationService,
  memoryLocationPlugin,
} from '../src/memory-location.ts';
// Also puts core's StateObject.parameters()/parameter() back, for the params differential.
import { memoryLocationPlugin as compatMemoryLocationPlugin } from '../src/compat.ts';
import { UIRouter } from '../src/router.ts';
import type { UIRouterPlugin } from '../src/router.ts';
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

  it('keeps url compilation off with memoryLocationPlugin alone, while exposing location operations', async () => {
    const router = new UIRouter();
    router.plugin(memoryLocationPlugin, { html5Mode: true });
    router.stateRegistry.register({
      name: 'a',
      url: '/a/:id',
      params: { tab: 'info' },
    });

    const state = router.stateRegistry.get('a')!.$$state!();
    const urlService = router.urlService!;
    const seen: (string | undefined)[] = [];
    const off = urlService.onChange((event) => seen.push(event.url));

    assert.equal(router.urlMatcherFactory, undefined);
    assert.equal(router.stateRegistry.root().url, null);
    assert.equal(state.url, null);
    assert.equal(state.urlPattern, null);
    assert.equal(router.stateService.href('a', { id: 'x y' }), null);
    assert.equal(
      router.stateService.href('a', { id: 'x' }, { absolute: true }),
      null,
    );

    assert.equal(urlService.url('/notes/1?q=2#top'), '/notes/1?q=2#top');
    assert.equal(urlService.path(), '/notes/1');
    assert.deepEqual(urlService.search(), { q: '2' });
    assert.equal(urlService.hash(), 'top');
    assert.deepEqual(urlService.parts(), {
      path: '/notes/1',
      search: { q: '2' },
      hash: 'top',
    });
    assert.deepEqual(seen, ['/notes/1?q=2#top']);
    off();

    assert.equal(urlService.config.host(), 'localhost');
    assert.equal(urlService.config.port(), 80);
    assert.equal(urlService.config.protocol(), 'http');
    assert.equal(urlService.config.baseHref(), '');
    assert.equal(urlService.config.html5Mode(), true);
    assert.equal(urlService.config.hashPrefix('!'), '!');
    assert.equal(urlService.match({ path: '/a/1' }), undefined);
    urlService.sync();

    for (const call of [
      () => urlService.config.type('int'),
      () => urlService.config.type('custom', {}),
      () => urlService.config.caseInsensitive(),
      () => urlService.config.strictMode(),
      () => urlService.config.defaultSquashPolicy(),
    ])
      assert.throws(call, { message: 'No url rules plugin is installed' });

    await router.stateService.go('a', { tab: 'details' });
    assert.equal(router.globals.$current.url, null);
    assert.deepEqual(router.globals.params, { '#': null, tab: 'details' });
    // Without urlRulesPlugin, transitions leave the manually-set memory url untouched.
    assert.equal(urlService.url(), '/notes/1?q=2#top');

    // Ignored and aborted transitions stay safe with no rollback hook installed.
    await router.stateService.go('a', { tab: 'details' });
    const cancel = router.transitionService.onBefore({}, () => false);
    await assert.rejects(() => router.stateService.go('a', { tab: 'other' }));
    cancel();
    assert.equal(urlService.url(), '/notes/1?q=2#top');

    router.dispose();
  });

  it('listens through the location, and stops on dispose before the location disposes', () => {
    const router = new UIRouter();
    router.plugin(memoryLocationPlugin);
    const urlService = router.urlService!;
    const location = router.locationService!;
    const { onChange } = location;
    const log: string[] = [];
    location.onChange = (callback) => {
      log.push('onChange');
      const off = onChange.call(location, callback);

      return () => {
        log.push('off');
        off();
      };
    };

    const { sync } = urlService;
    urlService.sync = (event) => {
      log.push(`sync ${event?.url}`);
      sync.call(urlService, event);
    };

    const stop = urlService.listen();
    assert.equal(urlService.listen(), stop);
    // Without urlRulesPlugin, sync has no rules to apply.
    urlService.url('/a');
    router.dispose();
    assert.deepEqual(log, ['onChange', 'sync /a', 'off']);

    urlService.listen(false);
    assert.deepEqual(log, ['onChange', 'sync /a', 'off']);
  });

  it("stops listening before compat's location calls its listeners on dispose", () => {
    const router = new UIRouter();
    router.plugin(compatMemoryLocationPlugin);
    const urlService = router.urlService!;
    const synced: (string | undefined)[] = [];
    const { sync } = urlService;
    urlService.sync = (event) => {
      synced.push(event?.url);
      sync.call(urlService, event);
    };

    urlService.listen();
    urlService.url('/a');
    router.dispose();

    assert.deepEqual(synced, ['/a']);
  });

  it('drops params declared only in the url with memoryLocationPlugin alone', async () => {
    const router = new UIRouter();
    router.plugin(memoryLocationPlugin);
    router.stateRegistry.register({ name: 'user', url: '/user/:id?q' });

    await router.stateService.go('user', { id: '5', q: 'x' });
    assert.equal(router.globals.current.name, 'user');
    assert.deepEqual(router.globals.params, { '#': null });
    assert.equal(router.stateService.is('user', { id: '9' }), true);
    router.dispose();

    const withRules = new UIRouter();
    withRules.plugin(memoryLocationPlugin);
    withRules.plugin(urlRulesPlugin);
    withRules.stateRegistry.register({ name: 'user', url: '/user/:id?q' });

    await withRules.stateService.go('user', { id: '5', q: 'x' });
    assert.deepEqual(withRules.globals.params, { '#': null, id: '5', q: 'x' });
    assert.equal(withRules.stateService.is('user', { id: '9' }), false);
    withRules.dispose();
  });

  it('compiles already-registered states when urlRulesPlugin installs later', async () => {
    for (const withLocationFirst of [false, true]) {
      const router = new UIRouter();

      if (withLocationFirst)
        router.plugin(memoryLocationPlugin, { html5Mode: true });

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

      router.plugin(urlRulesPlugin);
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

      if (withLocationFirst)
        assert.equal(router.urlService?.url(), '/a/item/42?x=ok');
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

    assert.throws(() => router.plugin(urlRulesPlugin), {
      message: /Duplicate parameter name 'dup'/,
    });

    assert.equal(router.urlMatcherFactory, undefined);
    assert.equal(router.urlService, undefined);
    assert.equal(root.url, null);
    assert.equal(root.urlPattern, null);
    assert.equal(ok.url, null);
    assert.equal(ok.urlPattern, null);
    assert.equal(ok.params, priorOkParams);

    router.stateRegistry.deregister('bad');
    router.plugin(urlRulesPlugin);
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

  it('returns the installed url rules on a second install, and builds fresh ones after a dispose', () => {
    const router = new UIRouter();
    const first = router.plugin(urlRulesPlugin);
    router.stateRegistry.register({ name: 'a', url: '/a' });

    assert.equal(router.plugin(urlRulesPlugin), first);
    assert.equal(router.urlService?.rules, first.rules);

    router.dispose(first);
    assert.equal(router.urlService?.match({ path: '/a' }), undefined);

    const second = router.plugin(urlRulesPlugin);
    assert.notEqual(second, first);
    assert.equal(router.getPlugin('runtime.urlRules'), second);
    assert.equal(router.urlService?.rules, second.rules);
    assert.equal(router.urlService?.match({ path: '/a' })?.rule.type, 'STATE');

    // Disposing the dead instance again leaves the fresh rules in place.
    router.dispose(first);
    assert.equal(router.urlService?.rules, second.rules);
    router.dispose();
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
    router.plugin(urlRulesPlugin);
    const urlMatcherFactory = router.urlMatcherFactory!;

    const matcher = urlMatcherFactory.compile('/x/:id', {
      state: { params: { id: { value: 'd' } } },
      params: { id: { value: 'ignored' } },
    });

    assert.equal(String(matcher), '/x/:id');
    // No values to check: both engines return true.
    assert.equal(matcher.validates(), true);
    assert.equal(matcher.format(), '/x/d');
    assert.deepEqual(matcher.exec('/x/'), { id: 'd' });
  });

  it('throws for a definition function from either type() entry point, and registers without one', () => {
    const router = new UIRouter();
    router.plugin(memoryLocationPlugin, { html5Mode: false });
    router.plugin(urlRulesPlugin);

    const entryPoints = {
      factory: router.urlMatcherFactory!,
      config: router.urlService!.config,
    };

    for (const [name, target] of Object.entries(entryPoints)) {
      assert.throws(
        () =>
          // SAFETY: an untyped caller may pass core's injected definition function.
          (target.type as (...args: unknown[]) => void)(name, {}, () => ({})),
        {
          name: 'Error',
          message: `Injected type definitions are not supported by the runtime: pass the finished definition as the second argument (type '${name}')`,
        },
      );

      // The refused call left the name free.
      assert.equal(target.type(name), undefined);
      assert.equal(
        target.type(name, { encode: (value) => `v${value}` }),
        target,
      );

      router.stateRegistry.register({ name, url: `/${name}/{id:${name}}` });
      assert.equal(router.stateService.href(name, { id: '1' }), `#/${name}/v1`);
    }
  });

  it('takes a falsy definition function as none, from either type() entry point', () => {
    const router = new UIRouter();
    router.plugin(memoryLocationPlugin, { html5Mode: false });
    router.plugin(urlRulesPlugin);

    const entryPoints = {
      factory: router.urlMatcherFactory!,
      config: router.urlService!.config,
    };

    for (const [entryPoint, target] of Object.entries(entryPoints))
      for (const falsy of [null, false]) {
        const name = `${entryPoint}-${falsy}`;

        // SAFETY: an untyped caller may pass any third argument.
        (target.type as (...args: unknown[]) => void)(
          name,
          { encode: (value: string) => `v${value}` },
          falsy,
        );

        router.stateRegistry.register({ name, url: `/${name}/{id:${name}}` });
        assert.equal(
          router.stateService.href(name, { id: '1' }),
          `#/${name}/v1`,
        );
      }
  });

  it('wires url compilation, href and location updates in either plugin install order', async () => {
    // Location first, states registered before urlRulesPlugin installs.
    const locationFirst = new UIRouter();
    locationFirst.plugin(memoryLocationPlugin, { html5Mode: false });
    const locationFirstUrlService = locationFirst.urlService!;
    locationFirst.stateRegistry.register({ name: 'a', url: '/a/:id' });
    locationFirst.stateRegistry.register({ name: 'a.b', url: '/b?q' });

    assert.equal(locationFirst.stateService.href('a.b', { id: '7' }), null);

    locationFirst.plugin(urlRulesPlugin);
    assert.equal(locationFirst.urlService, locationFirstUrlService);

    const stateMatcher =
      locationFirst.stateRegistry.get('a.b')!.$$state!().url!;

    assert.equal(stateMatcher.format({ id: '7', q: 'ok' }), '/a/7/b?q=ok');
    assert.deepEqual(stateMatcher.exec('/a/7/b', { q: 'ok' }), {
      id: '7',
      q: 'ok',
    });
    assert.equal(
      locationFirst.stateService.href('a.b', { id: '7', q: 'ok' }),
      '#/a/7/b?q=ok',
    );
    assert.equal(
      locationFirst.urlService?.match({ path: '/a/7/b', search: { q: 'ok' } })
        ?.rule.state?.name,
      'a.b',
    );
    assert.equal(locationFirstUrlService.config.type('int')?.name, 'int');

    await locationFirst.stateService.go('a.b', { id: '7', q: 'ok' });
    assert.equal(locationFirstUrlService.url(), '/a/7/b?q=ok');

    // Rules first, then location installed afterwards.
    const rulesFirst = new UIRouter();
    rulesFirst.plugin(urlRulesPlugin);
    const rulesFirstUrlService = rulesFirst.urlService!;
    rulesFirst.stateRegistry.register({ name: 'a', url: '/a/:id' });
    rulesFirst.stateRegistry.register({ name: 'a.b', url: '/b?q' });
    assert.equal(
      rulesFirst.stateService.href('a.b', { id: '7', q: 'ok' }),
      '/a/7/b?q=ok',
    );

    rulesFirst.plugin(memoryLocationPlugin, { html5Mode: false });
    assert.equal(rulesFirst.urlService, rulesFirstUrlService);

    const rulesStateMatcher =
      rulesFirst.stateRegistry.get('a.b')!.$$state!().url!;

    assert.deepEqual(rulesStateMatcher.exec('/a/7/b', { q: 'ok' }), {
      id: '7',
      q: 'ok',
    });
    assert.equal(
      rulesFirst.stateService.href('a.b', { id: '7', q: 'ok' }),
      '#/a/7/b?q=ok',
    );

    await rulesFirst.stateService.go('a.b', { id: '7', q: 'ok' });
    assert.equal(rulesFirstUrlService.url(), '/a/7/b?q=ok');

    // Re-installing urlRulesPlugin keeps existing compilation and url hooks intact.
    rulesFirst.plugin(urlRulesPlugin);
    assert.equal(rulesFirst.urlService, rulesFirstUrlService);
    assert.equal(
      rulesFirst.stateService.href('a.b', { id: '8', q: 'ok' }),
      '#/a/8/b?q=ok',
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
    router.plugin(urlRulesPlugin);
    const matcher = router.urlMatcherFactory!.compile('/n/{id:int}');
    const urlService = router.urlService!;

    urlService.url('/start');
    urlService._push!(matcher, { id: 'x' }, { replace: false });
    assert.equal(urlService.url(), '/start');
    urlService._push!(matcher, { id: 4 }, { replace: true });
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
      await seen(runtime, () => {
        runtime.plugin(memoryLocationPlugin);
        runtime.plugin(urlRulesPlugin);
      }),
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
    runtime.plugin(urlRulesPlugin);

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
  readonly #port: number;

  constructor(html5Mode: boolean, baseHref: string, port: number) {
    super(html5Mode, baseHref);
    this.#port = port;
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
          runtime.plugin(urlRulesPlugin);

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

describe("differential: compat's StateObject params vs @uirouter/core", () => {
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
  runtime.plugin(urlRulesPlugin);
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

describe('TransitionPromise', () => {
  it("resolves with the declaration, and carries no transition for an unknown state, as core's does", async () => {
    // SAFETY: core's router has the members this reads; its own TransitionPromise type says otherwise.
    // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- core's router and the runtime's share no declared type
    const core = coreRouter() as unknown as UIRouter;

    for (const router of [core, new UIRouter()]) {
      const { stateRegistry, stateService } = router;
      const home = stateRegistry.register({ name: 'home' });
      stateService.defaultErrorHandler(() => undefined);

      const going = stateService.go('home');

      assert.equal(await going, home.self);
      assert.equal(going.transition?.to(), home.self);

      const lost = stateService.go('nowhere');

      assert.equal(lost.transition, undefined);
      await assert.rejects(lost);
    }
  });
});
