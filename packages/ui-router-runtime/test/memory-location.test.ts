import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { memoryLocationPlugin } from '../src/memory-location.ts';
import { UIRouter } from '../src/router.ts';

describe('memoryLocationPlugin dispose', () => {
  it('drops the listeners without calling them, unlike core', () => {
    const router = new UIRouter();
    const { service } = router.plugin(memoryLocationPlugin);
    const calls: unknown[] = [];
    service.onChange((event) => calls.push(event));

    router.dispose();
    service.url('/b');

    assert.deepEqual(calls, []);
  });

  it('notifies no later listener once a listener disposes the router', () => {
    const router = new UIRouter();
    router.plugin(memoryLocationPlugin);
    const calls: string[] = [];

    router.urlService!.onChange(() => {
      calls.push('first');
      router.dispose();
    });

    router.urlService!.onChange(() => calls.push('second'));
    router.urlService!.url('/b');

    assert.deepEqual(calls, ['first']);
  });
});
