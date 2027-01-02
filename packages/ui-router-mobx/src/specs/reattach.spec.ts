import { describe, expect, it } from 'vitest';

import { RouterStore } from '../router-store.js';
import { createTestRouter, testStates } from './test-utils.js';

describe('RouterStore attached again', () => {
  it('ignores a second call of an earlier deregistration function', async () => {
    const router = createTestRouter(testStates);
    const mirror = new RouterStore();
    const first = mirror.attach(router);
    first();
    const second = mirror.attach(router);

    first();
    expect(mirror.attach(router)).toBe(second);

    await router.stateService.go('a');
    expect(mirror.current?.name).toBe('a');

    second();
    await router.stateService.go('b', { id: '1' });
    expect(mirror.current?.name).toBe('a');
  });
});
