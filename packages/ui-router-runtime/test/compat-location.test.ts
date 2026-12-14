import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  memoryLocationPlugin as coreMemoryLocationPlugin,
  servicesPlugin,
  UIRouter as CoreRouter,
} from '@uirouter/core';

import {
  memoryLocationPlugin,
  UIRouter,
  urlRulesPlugin,
} from '../src/compat.ts';
import { urlRulesPlugin as rootUrlRulesPlugin } from '../src/url-rules.ts';

// Core builds url rules into every router; compat's memoryLocationPlugin installs them, so core's recipe works unchanged.

const trace = async (router: UIRouter): Promise<unknown[]> => {
  router.stateRegistry.register({ name: 'user', url: '/user/:id?q' });

  const lines: unknown[] = [
    router.stateService.href('user', { id: '5', q: 'x' }),
  ];

  await router.stateService.go('user', { id: '5', q: 'x' });
  lines.push(
    router.urlService!.url(),
    { ...router.globals.params },
    router.stateService.is('user', { id: '9' }),
    router.stateService.is('user', { id: '5' }),
  );

  return lines;
};

const coreTrace = () => {
  const router = new CoreRouter();
  router.plugin(servicesPlugin);
  router.plugin(coreMemoryLocationPlugin);

  // SAFETY: core's router has every member the trace reads.
  // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- core's router and the runtime's share no declared type
  return trace(router as unknown as UIRouter);
};

describe('./compat memoryLocationPlugin', () => {
  it("follows core's recipe: urls compile, hrefs format and url params resolve", async () => {
    const router = new UIRouter();
    router.plugin(memoryLocationPlugin);

    const runtime = await trace(router);

    assert.deepEqual(runtime, [
      '#/user/5?q=x',
      '/user/5?q=x',
      { '#': null, id: '5', q: 'x' },
      false,
      true,
    ]);
    assert.deepEqual(runtime, await coreTrace());
    router.dispose();
  });

  it('keeps the first url rules when urlRulesPlugin installs again, from either entry', () => {
    for (const second of [urlRulesPlugin, rootUrlRulesPlugin]) {
      const router = new UIRouter();
      router.plugin(memoryLocationPlugin);
      const { rules } = router.urlService!;
      const installed = router.getPlugin('runtime.urlRules');

      assert.equal(router.plugin(second), installed);
      assert.equal(router.urlService!.rules, rules);
      router.dispose();
    }

    const router = new UIRouter();
    const installed = router.plugin(urlRulesPlugin);
    router.plugin(memoryLocationPlugin);
    assert.equal(router.getPlugin('runtime.urlRules'), installed);
    assert.equal(router.urlService!.rules, installed.rules);
    router.dispose();
  });
});
