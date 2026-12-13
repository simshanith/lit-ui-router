import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  memoryLocationPlugin,
  servicesPlugin,
  UIRouter,
  type Transition,
  type ViewConfig,
} from '@uirouter/core';

import { resetRouter } from '../src/ssr.ts';

const pageRouter = (): UIRouter => {
  const router = new UIRouter();
  router.plugin(servicesPlugin);
  router.plugin(memoryLocationPlugin);
  router.stateRegistry.register({
    name: 'page',
    url: '/page/:n',
    params: { n: { dynamic: true } },
    resolve: [
      {
        token: 'label',
        deps: ['$transition$'],
        resolveFn: (transition: Transition) => `page ${transition.params().n}`,
      },
    ],
  });

  return router;
};

const labelAfter = async (router: UIRouter, n: string): Promise<string> => {
  await router.stateService.go('page', { n });

  // SAFETY: the `label` resolve returns a string.
  return router.globals.successfulTransitions
    .peekTail()
    .injector()
    .get('label') as string;
};

describe('resetRouter', () => {
  it('leaves the globals a new router starts with', async () => {
    const router = pageRouter();
    await router.stateService.go('page', { n: '1' });

    resetRouter(router);

    const { globals } = router;
    assert.equal(globals.successfulTransitions.size(), 0);
    assert.equal(globals.transitionHistory.size(), 0);
    assert.equal(globals.$current, router.stateRegistry.root());
    assert.equal(globals.current, router.stateRegistry.root().self);
    assert.deepEqual(Object.keys(globals.params), []);
  });

  it('deactivates every view the router drew', () => {
    const router = pageRouter();
    const { viewService } = router;
    const root = router.stateRegistry.root();

    const config: ViewConfig = {
      $id: 1,
      path: [],
      loaded: true,
      viewDecl: {
        $context: root,
        $uiViewName: '$default',
        $uiViewContextAnchor: '',
      },
      load: () => Promise.resolve(config),
    };

    viewService.activateViewConfig(config);
    assert.deepEqual(viewService._pluginapi._activeViewConfigs(), [config]);

    resetRouter(router);

    assert.deepEqual(viewService._pluginapi._activeViewConfigs(), []);
  });

  it('runs the resolves of a state a dynamic param change would retain', async () => {
    const router = pageRouter();
    await labelAfter(router, '1');

    assert.equal(await labelAfter(router, '2'), 'page 1');

    resetRouter(router);

    assert.equal(await labelAfter(router, '3'), 'page 3');
  });
});
