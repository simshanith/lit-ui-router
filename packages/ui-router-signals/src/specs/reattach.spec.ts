import { describe, expect, it } from 'vitest';

import { RouterSignals } from '../router-signals.js';
import { createTestRouter, testStates } from './test-utils.js';

describe('RouterSignals attached again', () => {
  it('ignores a second call of an earlier deregistration function', async () => {
    const router = createTestRouter(testStates);
    const mirror = new RouterSignals();
    const first = mirror.attach(router);
    first();
    const second = mirror.attach(router);

    first();
    expect(mirror.attach(router)).toBe(second);

    await router.stateService.go('a');
    expect(mirror.current.get()?.name).toBe('a');

    second();
    await router.stateService.go('b', { id: '1' });
    expect(mirror.current.get()?.name).toBe('a');
  });
});
