/// <reference types="vitest/globals" />
/// <reference types="@types/dom-navigation" />

import {
  type Probe,
  createProbe,
  memoryVariant,
  pushStateVariant,
  settle,
  trail,
} from './rollback-harness.js';

describe(`${pushStateVariant.name} without the Navigation API`, () => {
  let probe: Probe | undefined;

  afterEach(() => {
    vi.unstubAllGlobals();
    probe?.dispose();
    probe = undefined;
  });

  it('resolves no strategy and keeps core’s replace', async () => {
    const startKey = window.navigation.currentEntry?.key;
    vi.stubGlobal('navigation', undefined);
    probe = await createProbe(pushStateVariant);

    expect(probe.router.getPlugin('locationRollback')).toMatchObject({
      strategy: 'none',
    });

    probe.router.urlService.url('/probe/locked', false);
    await vi.waitFor(() => expect(probe!.started).toContain('locked'));
    await settle(probe.router);
    vi.unstubAllGlobals();

    expect(probe.router.globals.current.name).toBe('a');
    expect(trail({ ...probe, startKey })).toEqual([
      '/',
      '/probe/a',
      '*/probe/a',
    ]);
  });
});

describe(`${memoryVariant.name} with the Navigation API`, () => {
  it('resolves no strategy', async () => {
    const probe = await createProbe(memoryVariant);

    try {
      expect(probe.router.getPlugin('locationRollback')).toMatchObject({
        strategy: 'none',
      });
    } finally {
      probe.dispose();
    }
  });
});
