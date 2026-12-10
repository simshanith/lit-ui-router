import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  memoryLocationPlugin as coreMemoryLocationPlugin,
  servicesPlugin,
  UIRouter as CoreRouter,
} from '@uirouter/core';
import type { MemoryLocationConfig as CoreMemoryLocationConfig } from '@uirouter/core';

import { serverLocationPlugin } from '../src/location.ts';
import {
  MemoryLocationConfig,
  MemoryLocationService,
  memoryLocationPlugin,
} from '../src/runtime-location.ts';
import { UIRouter } from '../src/runtime-router.ts';
import { installLocation } from '../src/runtime-url-service.ts';
import { urlRulesPlugin } from '../src/runtime-url-rules.ts';

// What the router differential suite can't reach: the headless router, a
// url service without a location, and location configs core's memory
// location only reaches through its private fields.

describe('runtime router', () => {
  it('formats a bare path for href() without a location', () => {
    const router = new UIRouter();
    router.stateRegistry.register({ name: 'a', url: '/a/:id' });

    assert.equal(router.urlService, undefined);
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
    const { urlMatcherFactory } = new UIRouter();

    const matcher = urlMatcherFactory.compile('/x/:id', {
      state: { params: { id: { value: 'd' } } },
      params: { id: { value: 'ignored' } },
    });

    assert.equal(String(matcher), '/x/:id');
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
    // As core: an href needs the location's url shape.
    assert.throws(() => router.stateService.href('a'), {
      message: 'No location plugin is installed',
    });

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
    const matcher = router.urlMatcherFactory.compile('/n/{id:int}');
    const urlService = router.urlService!;

    urlService.url('/start');
    urlService._push(matcher, { id: 'x' }, { replace: false });
    assert.equal(urlService.url(), '/start');
    urlService._push(matcher, { id: 4 }, { replace: true });
    assert.equal(urlService.url(), '/n/4');
  });

  it('stops writing urls once its location plugin is disposed', async () => {
    const router = new UIRouter();
    const location = router.plugin(memoryLocationPlugin, { html5Mode: true });
    router.stateRegistry.register({ name: 'a', url: '/a' });
    router.stateRegistry.register({ name: 'b', url: '/b' });

    await router.stateService.go('a');
    assert.equal(router.urlService?.url(), '/a');
    router.dispose(location);
    router.locationService = new MemoryLocationService();
    await router.stateService.go('b');
    assert.equal(router.urlService?.url(), '');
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
            html5Mode ? serverLocationPlugin : coreMemoryLocationPlugin,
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
