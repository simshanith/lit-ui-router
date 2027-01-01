import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { coreRouter } from '@tools/router-oracle/core-router';
import type { MemoryLocationConfig as CoreMemoryLocationConfig } from '@uirouter/core';

import { memoryLocationPlugin as compatMemoryLocationPlugin } from '../src/compat.ts';
import { memoryLocationPlugin } from '../src/memory-location.ts';
import { UIRouter } from '../src/router.ts';
import { urlRulesPlugin } from '../src/rules.ts';

describe('differential: a repeated query key in memory', () => {
  it('reads as one flat list, and writes back in order', () => {
    const runtime = new UIRouter();
    runtime.plugin(memoryLocationPlugin);

    for (const { urlService } of [coreRouter(), runtime]) {
      assert.equal(urlService!.url('/p?a=1&b=x&a=2&a=3'), '/p?a=1&a=2&a=3&b=x');
      assert.deepEqual(
        { ...urlService!.search() },
        { a: ['1', '2', '3'], b: 'x' },
      );
    }
  });
});

describe('memoryLocationPlugin dispose', () => {
  it('drops the listeners without calling them, unlike core', () => {
    const router = new UIRouter();
    const { service } = router.plugin(memoryLocationPlugin);
    const calls: unknown[] = [];
    service.onChange((event) => calls.push(event));

    router.dispose();
    service.url('/b');

    assert.deepEqual(calls, []);
  });

  it('notifies no later listener once a listener disposes the router', () => {
    const router = new UIRouter();
    router.plugin(memoryLocationPlugin);
    const calls: string[] = [];

    router.urlService!.onChange(() => {
      calls.push('first');
      router.dispose();
    });

    router.urlService!.onChange(() => calls.push('second'));
    router.urlService!.url('/b');

    assert.deepEqual(calls, ['first']);
  });
});

describe('differential: memoryLocationPlugin baseHref vs @uirouter/core', () => {
  for (const html5Mode of [true, false])
    for (const baseHref of [undefined, '', '/', '/app/', '/app', '/a/b/'])
      it(`html5 ${html5Mode}, base ${baseHref ?? 'unset'}`, async () => {
        const core = coreRouter(html5Mode);

        if (baseHref !== undefined)
          // SAFETY: coreRouter's config extends core's memory config, whose base is this private field.
          (core.locationConfig as CoreMemoryLocationConfig)._baseHref =
            baseHref;

        const root = new UIRouter();
        root.plugin(memoryLocationPlugin, { html5Mode, baseHref });
        root.plugin(urlRulesPlugin);

        const compat = new UIRouter();
        compat.plugin(compatMemoryLocationPlugin, { html5Mode, baseHref });

        const traces = await Promise.all(
          [core, root, compat].map(async (router) => {
            router.stateRegistry.register({ name: 'sheet', url: '/s/:id?q' });

            const href = (absolute: boolean) =>
              router.stateService.href(
                'sheet',
                { id: '7B', q: 'x' },
                { absolute },
              );

            await router.stateService.go('sheet', { id: '7B' });

            return {
              base: router.urlService!.config.baseHref(),
              href: href(false),
              absolute: href(true),
              // The held url is relative to the base, so it matches without it.
              url: router.urlService!.url(),
            };
          }),
        );

        assert.deepEqual(traces[1], traces[0]);
        assert.deepEqual(traces[2], traces[0]);
        assert.equal(traces[1].url, '/s/7B');
      });

  it('puts path hrefs under the base', () => {
    const router = new UIRouter();
    router.plugin(memoryLocationPlugin, {
      html5Mode: true,
      baseHref: '/docs/',
    });
    router.plugin(urlRulesPlugin);
    router.stateRegistry.register({ name: 'sheet', url: '/sheet/:num' });

    assert.equal(
      router.stateService.href('sheet', { num: '7B' }),
      '/docs/sheet/7B',
    );
  });
});
