import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { UIRouter } from '../src/index.ts';
import {
  requireUrlRules,
  requireUrlService,
  withPlugins,
} from '../src/installed.ts';
import { memoryLocationPlugin } from '../src/location-memory.ts';
import { navigationLocationPlugin } from '../src/location-navigation.ts';
import { resolvesPlugin } from '../src/resolves.ts';
import { urlRulesPlugin } from '../src/url-rules.ts';
import { viewsPlugin } from '../src/views.ts';

describe('plugin instances', () => {
  it('carry the services they installed', () => {
    const router = new UIRouter();
    const location = router.plugin(memoryLocationPlugin);

    assert.ok(router.urlService);
    assert.equal(location.urlService, router.urlService);

    const url = router.plugin(urlRulesPlugin);

    assert.equal(url.urlService, router.urlService);
    assert.equal(url.rules, router.urlService.rules);
    assert.equal(router.plugin(viewsPlugin).viewService, router.viewService);
  });

  it('share one url service in either install order', () => {
    const router = new UIRouter();
    const { urlService } = router.plugin(urlRulesPlugin);

    assert.equal(router.plugin(memoryLocationPlugin).urlService, urlService);
    urlService.url('/x');
    assert.equal(urlService.path(), '/x');
  });
});

describe("a navigation fallback of the app's own", () => {
  it('gets the url service from the plugin', () => {
    const router = new UIRouter();
    const { service, configuration } = memoryLocationPlugin(new UIRouter());

    const plugin = router.plugin(navigationLocationPlugin, {
      fallback: () => ({ name: 'mine', service, configuration }),
    });

    assert.ok(router.urlService);
    assert.equal(plugin.urlService, router.urlService);
  });

  it('gets its service and configuration installed, as withPlugins types them', () => {
    const { service, configuration } = memoryLocationPlugin(new UIRouter());

    const router = withPlugins(new UIRouter(), [
      navigationLocationPlugin,
      { fallback: () => ({ name: 'mine', service, configuration }) },
    ]);

    assert.equal(router.locationService, service);
    assert.equal(router.locationConfig, configuration);
    router.urlService.url('/x');
    assert.equal(router.urlService.path(), '/x');
    assert.equal(service.path(), '/x');
  });
});

describe('withPlugins', () => {
  it('returns the router it was given, with each plugin installed in order', () => {
    const router = new UIRouter();

    const installed = withPlugins(
      router,
      [memoryLocationPlugin, { html5Mode: true, baseHref: '/docs/' }],
      urlRulesPlugin,
      [resolvesPlugin, {}],
    );

    assert.equal(installed, router);
    assert.deepEqual(
      router.getPlugin().map(({ name }) => name),
      ['vanilla.memoryLocation', 'runtime.urlRules', 'runtime.resolves'],
    );

    router.stateRegistry.register({ name: 'home', url: '/home' });
    assert.equal(router.stateService.href('home'), '/docs/home');
    assert.ok(
      installed.urlService.match({ path: '/home' }),
      'the rules are live',
    );
  });

  it('adds to a router that already has plugins, and takes none', () => {
    const located = withPlugins(new UIRouter(), memoryLocationPlugin);

    assert.equal(withPlugins(located), located);
    assert.equal(
      withPlugins(located, urlRulesPlugin).urlService,
      located.urlService,
    );
  });
});

describe('requireUrlService and requireUrlRules', () => {
  it('throw on a router without the plugin', () => {
    const router = new UIRouter();

    assert.throws(() => requireUrlService(router), {
      message:
        'No url service is installed: install a location plugin or urlRulesPlugin',
    });
    assert.throws(() => requireUrlRules(router), {
      message: 'No url rules plugin is installed',
    });

    router.plugin(memoryLocationPlugin);
    assert.equal(requireUrlService(router), router.urlService);
    assert.throws(() => requireUrlRules(router), {
      message: 'No url rules plugin is installed',
    });
  });

  it('return the installed service and rules', () => {
    const router = new UIRouter();
    const { urlService, rules } = router.plugin(urlRulesPlugin);

    assert.equal(requireUrlService(router), urlService);
    assert.equal(requireUrlRules(router), rules);
  });
});
