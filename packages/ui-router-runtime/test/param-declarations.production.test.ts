import assert from 'node:assert/strict';
import { it } from 'node:test';

import { memoryLocationPlugin, UIRouter } from '../src/compat.ts';

// Compat's own code, apart from error-codes.production.test.ts, whose root codes need a process without compat.

it('throws UIR20 for a function default that declares parameters', () => {
  const router = new UIRouter();
  router.plugin(memoryLocationPlugin);

  for (const url of ['/s', '/s/:p', '/s?p'])
    assert.throws(
      () =>
        router.stateRegistry.register({
          name: 's',
          url,
          params: { p: (x: string) => x },
        }),
      { message: 'UIR20 p' },
    );
});
