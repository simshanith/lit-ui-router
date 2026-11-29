/// <reference types="vitest/globals" />

import { ROLLBACK_INDEX_KEY } from '../location-rollback.js';
import {
  type Probe,
  createProbe,
  pushStateCore,
  pushStateWrapped,
  settle,
} from './harness.js';

describe.each([pushStateCore, pushStateWrapped])(
  'history.state under $name',
  (variant) => {
    let probe: Probe;
    const wrapped = variant === pushStateWrapped;
    // Core writes null state on every push and replace.
    const keepsIt = wrapped ? it : it.fails;

    beforeEach(async () => {
      probe = await createProbe(variant.install);
      history.replaceState({ ...history.state, app: 1 }, '');
    });

    afterEach(() => probe.dispose());

    keepsIt('keeps app state on the entry a rollback returns to', async () => {
      probe.router.urlService.url('/probe/locked', false);
      await vi.waitFor(() => expect(probe.started).toContain('locked'));
      await settle(probe.router);

      expect(window.location.pathname).toBe('/probe/a');
      expect(history.state).toMatchObject({ app: 1 });
    });

    keepsIt('keeps app state through a router replace', async () => {
      await probe.router.stateService.go('b', {}, { location: 'replace' });
      await settle(probe.router);

      expect(window.location.pathname).toBe('/probe/b');
      expect(history.state).toMatchObject({ app: 1 });
    });

    it.runIf(wrapped)('namespaces its index beside app state', () => {
      expect(history.state).toEqual({ app: 1, [ROLLBACK_INDEX_KEY]: 1 });
    });
  },
);
