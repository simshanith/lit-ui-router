/// <reference types="vitest/globals" />

import { createProbe, memoryVariant, settle } from './rollback-harness.js';

describe(memoryVariant.name, () => {
  it('is a no-op that keeps core’s rollback', async () => {
    const probe = await createProbe(memoryVariant);

    try {
      probe.router.urlService.url('/probe/locked', false);
      await vi.waitFor(() => expect(probe.started).toContain('locked'));
      await settle(probe.router);

      expect(probe.router.urlService.url()).toBe('/probe/a');
      expect(probe.router.getPlugin('locationRollback')).toMatchObject({
        strategy: 'none',
      });
    } finally {
      probe.dispose();
    }
  });
});
