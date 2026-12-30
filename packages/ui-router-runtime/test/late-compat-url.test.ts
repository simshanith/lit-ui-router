import assert from 'node:assert/strict';
import { it } from 'node:test';

import { memoryLocationPlugin, UIRouter } from '../src/compat.ts';

// A file of its own: the case needs a process in which no compat location has installed.

it("the first compat location compiles the function defaults and replace lists of states registered before it, a frozen declaration's included", () => {
  const router = new UIRouter();

  const states = [
    Object.freeze({
      since: () => 'today',
      status: { value: 'all', replace: [{ from: 'none', to: 'open' }] },
    }),
    {
      since: () => 'today',
      status: { value: 'all', replace: [{ from: 'none', to: 'open' }] },
    },
  ].map((params, index) =>
    router.stateRegistry.register({
      name: `s${index}`,
      url: `/s${index}/:since?status`,
      params,
    }),
  );

  router.plugin(memoryLocationPlugin);

  for (const { name } of states) {
    assert.equal(
      router.stateService.href(name, { status: 'none' }),
      `#/${name}/today?status=open`,
    );
    assert.deepEqual(
      router.stateRegistry.get(name)!.$$state!().url!.exec(`/${name}/`, {
        status: 'none',
      }),
      { since: 'today', status: 'open' },
    );
  }
});
