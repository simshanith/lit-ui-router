import { urlParametersOf } from '@repo/state-params';
import {
  DefType,
  memoryLocationPlugin,
  servicesPlugin,
  UIRouter,
} from '@uirouter/core';
import { UIRouter as RuntimeRouter } from 'ui-router-runtime';
import { customUrlMatchersPlugin } from 'ui-router-runtime/custom-url-matchers';
import { memoryLocationPlugin as runtimeMemoryLocationPlugin } from 'ui-router-runtime/location/memory';
import { urlRulesPlugin } from 'ui-router-runtime/url-rules';
import { viewsPlugin } from 'ui-router-runtime/views';
import { urlPattern } from 'ui-router-server/url-pattern';
import { urlPatternPlugin } from 'ui-router-server/url-pattern/client';
import { describe, expect, it } from 'vitest';

import { routeOf } from '../signature.js';

const states = () => [
  { name: 'org', url: '/org/:org?tab', params: { theme: 'dark' } },
  { name: 'org.item', url: '/item/:id', params: { from: 'nav' } },
  { name: 'org.abs', url: '^/abs/:id?q', params: { from: 'nav' } },
  { name: 'org.abs.leaf', params: { depth: 1 } },
  { name: 'org.digits', url: '/digits/:b/:2/:a/:1' },
  { name: 'pattern', url: urlPattern('/pattern/:org'), params: { theme: 'x' } },
  { name: 'pattern.item', url: urlPattern('/item/:id'), params: { from: 'y' } },
];

const values = {
  org: 'acme',
  tab: 'all',
  id: '7',
  q: 'a b',
  a: 'A',
  b: 'B',
  1: 'one',
  2: 'two',
};

const coreRouter = (): UIRouter => {
  const router = new UIRouter();

  router.plugin(servicesPlugin);
  router.plugin(memoryLocationPlugin);
  router.plugin(urlPatternPlugin);

  for (const state of states()) router.stateRegistry.register(state);

  return router;
};

const runtimeRouter = () => {
  const router = new RuntimeRouter();

  router.plugin(urlRulesPlugin);
  router.plugin(viewsPlugin);
  router.plugin(customUrlMatchersPlugin);
  router.plugin(urlPatternPlugin);
  router.plugin(runtimeMemoryLocationPlugin);

  for (const state of states()) router.stateRegistry.register(state);

  return router;
};

// What core's own `parameters()` spells, config params left out.
const signatures: [state: string, signature: string][] = [
  ['org', '["org",{"org":"acme","tab":"all"}]'],
  ['org.item', '["org.item",{"org":"acme","tab":"all","id":"7"}]'],
  ['org.abs', '["org.abs",{"org":"acme","tab":"all","id":"7","q":"a b"}]'],
  [
    'org.abs.leaf',
    '["org.abs.leaf",{"org":"acme","tab":"all","id":"7","q":"a b"}]',
  ],
  [
    'org.digits',
    '["org.digits",{"1":"one","2":"two","org":"acme","tab":"all","b":"B","a":"A"}]',
  ],
  ['pattern', '["pattern",{"org":"acme"}]'],
  ['pattern.item', '["pattern.item",{"org":"acme","id":"7"}]'],
];

describe('the signature of a state', () => {
  it.each(signatures)('spells %s on core', async (name, signature) => {
    const router = coreRouter();

    await router.stateService.go(name, values);

    expect(JSON.stringify(routeOf(router.globals))).toBe(signature);
  });

  it.each(signatures)(
    'spells %s the same way on ui-router-runtime, with no "#"',
    async (name, signature) => {
      const router = runtimeRouter();

      await router.stateService.go(name, values);

      // SAFETY: `routeOf` reads `$current`'s path and each param's id, location and type, which both routers carry.
      expect(JSON.stringify(routeOf(router.globals as never))).toBe(signature);
    },
  );
});

// Core's ParamType supplies an identity `encode`; ui-router-runtime leaves the type without one.
describe('a url param type registered without `encode`', () => {
  const slug = { pattern: /[a-z-]+/, is: () => true };
  const state = { name: 'post', url: '/post/{slug:slug}?{tag:slug}' };
  const slugged = { slug: 'on-lit', tag: 'a-b' };
  const signature = '["post",{"slug":"on-lit","tag":"a-b"}]';

  it('signs the value itself on core', async () => {
    const router = coreRouter();

    // SAFETY: core's ParamType supplies every member a definition leaves out.
    router.urlService.config.type('slug', slug as never);
    router.stateRegistry.register(state);
    await router.stateService.go('post', slugged);

    expect(JSON.stringify(routeOf(router.globals))).toBe(signature);
  });

  it('signs the value itself on ui-router-runtime', async () => {
    const router = runtimeRouter();

    router.urlService?.config.type('slug', slug);
    router.stateRegistry.register(state);
    await router.stateService.go('post', slugged);

    const type = router.urlService?.config.type('slug');

    expect(type?.pattern).toBe(slug.pattern);
    expect(type?.encode).toBeUndefined();
    // SAFETY: `routeOf` reads `$current`'s path and each param's id, location and type, which both routers carry.
    expect(JSON.stringify(routeOf(router.globals as never))).toBe(signature);
  });
});

describe('urlParametersOf', () => {
  it("matches core's parameters() without its config params, in order", () => {
    const { stateRegistry } = coreRouter();

    for (const { $$state } of stateRegistry.get()) {
      const state = $$state?.();

      if (!state) throw new Error('a registered state has its StateObject');

      const expected = state
        .parameters()
        .filter(({ location }) => location !== DefType.CONFIG);

      const walked = urlParametersOf(state);

      expect(walked).toHaveLength(expected.length);
      expect(walked.every((param, index) => param === expected[index])).toBe(
        true,
      );
    }
  });
});
