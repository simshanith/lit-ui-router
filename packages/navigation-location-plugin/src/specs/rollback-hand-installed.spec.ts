/// <reference types="vitest/globals" />
/// <reference types="@types/dom-navigation" />

import {
  BrowserLocationConfig,
  PushStateLocationService,
  type UIRouter,
} from '@uirouter/core';

import {
  type Probe,
  type Variant,
  createProbe,
  settle,
  trail,
} from './rollback-harness.js';

// Wires the service as core's locationPluginFactory does, without registering a plugin; the router disposes both on teardown.
function installPushState(router: UIRouter): object {
  const service = (router.locationService = new PushStateLocationService(
    router,
  ));

  const configuration = (router.locationConfig = new BrowserLocationConfig(
    router,
    true,
  ));

  router.disposable(service);
  router.disposable(configuration);

  return service;
}

const detected: Variant = {
  name: 'hand-installed PushStateLocationService + locationRollbackPlugin',
  location: installPushState,
  strategy: 'none',
  syncsNavigate: false,
};

const forced: Variant = {
  ...detected,
  name: `${detected.name} { strategy: 'navigation' }`,
  strategy: 'navigation',
  rollback: { strategy: 'navigation' },
};

describe.skipIf(!('navigation' in window))(detected.name, () => {
  let probe: Probe | undefined;

  afterEach(() => {
    probe?.dispose();
    probe = undefined;
  });

  it('resolves no strategy by default', async () => {
    probe = await createProbe(detected);

    expect(probe.router.getPlugin('locationRollback')).toMatchObject({
      strategy: 'none',
    });
  });

  it('a forced navigation strategy keeps the entry a rejected back landed on', async () => {
    probe = await createProbe(forced);
    const router = probe.router;

    expect(router.getPlugin('locationRollback')).toMatchObject({
      strategy: 'navigation',
    });

    await router.stateService.go('b');
    await settle(router);
    probe.lockedFrom.add('b');

    history.back();
    await vi.waitFor(() => expect(probe!.started).toContain('a'));
    await settle(router);

    expect(router.globals.current.name).toBe('b');
    expect(trail(probe)).toEqual(['/', '/probe/a', '*/probe/b']);
  });
});
