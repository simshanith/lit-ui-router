import { afterEach, describe, expect, it } from 'vitest';
import { UIRouter } from 'ui-router-runtime';
import { hashLocationPlugin } from 'ui-router-runtime/location/hash';
import { hashHistoryLocationPlugin } from 'ui-router-runtime/location/hash-history';
import { hashNavigationLocationPlugin } from 'ui-router-runtime/location/hash-navigation';
import { memoryLocationPlugin } from 'ui-router-runtime/location/memory';
import { navigationLocationPlugin } from 'ui-router-runtime/location/navigation';
import { navigationPrecommit } from 'ui-router-runtime/location/navigation-precommit';
import { pushStateLocationPlugin } from 'ui-router-runtime/location/push-state';

import type { LocationInfo } from '../event-schema.ts';
import { observe } from '../router-events.ts';

const routers: UIRouter[] = [];

afterEach(() => routers.splice(0).forEach((router) => router.dispose()));

const noop = () => {};

// The members the location plugins read at install; no spec navigates.
const page = {
  location: {
    href: 'https://example.test/',
    pathname: '/',
    search: '',
    hash: '',
    protocol: 'https:',
    hostname: 'example.test',
    port: '',
    replace: noop,
  },
  history: { pushState: noop, replaceState: noop },
  document: { getElementsByTagName: () => [] },
  addEventListener: noop,
  removeEventListener: noop,
};

const navigation = {
  currentEntry: null,
  entries: () => [],
  navigate: () => ({}),
  traverseTo: () => ({}),
  addEventListener: noop,
  removeEventListener: noop,
};

const window = { ...page, navigation };

const locationOf = (install: (router: UIRouter) => void) => {
  const router = new UIRouter();
  routers.push(router);
  install(router);

  const locations: LocationInfo[] = [];

  observe(router, (event) => {
    if (event.type === 'config') locations.push(event.location);
  })();

  return locations[0];
};

describe("the location kind of ui-router-runtime's location plugins", () => {
  it.each<[string, LocationInfo['kind'], string, (router: UIRouter) => void]>([
    [
      'navigation',
      'navigation',
      'vanilla.navigationLocation',
      (router) => router.plugin(navigationLocationPlugin, { window }),
    ],
    [
      'navigation with precommit',
      'navigation',
      'vanilla.navigationLocation',
      (router) =>
        router.plugin(navigationLocationPlugin, {
          window,
          precommit: navigationPrecommit,
        }),
    ],
    [
      'hash-navigation',
      'navigation',
      'vanilla.navigationLocation',
      (router) => router.plugin(hashNavigationLocationPlugin, { window }),
    ],
    [
      'navigation on its push-state fallback',
      'pushState',
      'vanilla.pushStateLocation',
      (router) =>
        router.plugin(navigationLocationPlugin, {
          window: page,
          fallback: (host) => pushStateLocationPlugin(host, { window: page }),
        }),
    ],
    [
      'push-state',
      'pushState',
      'vanilla.pushStateLocation',
      (router) => router.plugin(pushStateLocationPlugin, { window }),
    ],
    [
      'hash',
      'hash',
      'vanilla.hashBangLocation',
      (router) => router.plugin(hashLocationPlugin, { window }),
    ],
    [
      'hash-history',
      'hash',
      'vanilla.hashHistoryLocation',
      (router) => router.plugin(hashHistoryLocationPlugin, { window }),
    ],
    [
      'memory',
      'memory',
      'vanilla.memoryLocation',
      (router) => router.plugin(memoryLocationPlugin),
    ],
  ])('reads %s as %s', (_name, kind, plugin, install) => {
    expect(locationOf(install)).toMatchObject({ kind, plugin });
  });
});
