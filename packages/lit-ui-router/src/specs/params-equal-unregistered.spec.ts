import { describe, it, expect, vi, afterEach } from 'vitest';

// A fresh module graph with no router entry loaded, so nothing has registered a compare.

describe('paramsEqual with no registered compare', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('reads every pair as changed and warns once', async () => {
    vi.resetModules();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { paramsEqual } = await import('../router-hooks.js');

    expect(paramsEqual({ id: 1 }, { id: 1 })).toBe(false);
    expect(paramsEqual({}, {})).toBe(false);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]?.[0]).toMatch(
      /^lit-ui-router: no router entry registered a params compare/,
    );
  });
});
