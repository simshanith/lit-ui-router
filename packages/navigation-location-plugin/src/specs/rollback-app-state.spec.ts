/// <reference types="vitest/globals" />

import {
  type Probe,
  createProbe,
  navigationVariant,
  pushStateVariant,
  settle,
} from './rollback-harness.js';

// Structured clone keeps these types; a spread or a schema parse would not.
const appState = () => ({
  list: ['app-owned'],
  map: new Map([['key', 1]]),
  date: new Date(0),
});

describe.each([pushStateVariant, navigationVariant])(
  'history.state under $name',
  (variant) => {
    let probe: Probe;

    beforeEach(async () => {
      probe = await createProbe(variant);
    });

    afterEach(() => probe.dispose());

    it.each([
      ['an object of arrays, Maps and Dates', appState()],
      ['a string', 'app-owned'],
      ['an array', ['app-owned']],
    ])(
      'leaves %s on the entry a rollback returns to untouched',
      async (_, state) => {
        history.replaceState(state, '');
        probe.router.urlService.url('/probe/locked', false);
        await vi.waitFor(() => expect(probe.started).toContain('locked'));
        await settle(probe.router);

        expect(window.location.pathname).toBe('/probe/a');
        expect(history.state).toEqual(state);
      },
    );
  },
);
