import assert from 'node:assert/strict';
import { describe, it, vi } from 'vitest';

type UrlMatcherModule = typeof import('../url-matcher.ts');

// Each consumer's dist inlines its own copy; a fresh module graph stands in for the second one.
const loadCopy = async (): Promise<UrlMatcherModule> => {
  vi.resetModules();

  return import('../url-matcher.ts');
};

describe('two inlined copies', () => {
  it('load as separate module instances', async () => {
    const [server, runtime] = [await loadCopy(), await loadCopy()];

    assert.notEqual(server.paramValue, runtime.paramValue);
  });

  it("agree on an 'auto' array param's value whichever copy compiled it", async () => {
    const [server, runtime] = [await loadCopy(), await loadCopy()];
    const [param] = server.urlMatcherFactory().compile('/p?q').searchParams;

    assert.ok(param);
    assert.equal(server.paramValue(param, ['x']), 'x');
    assert.equal(runtime.paramValue(param, ['x']), 'x');
    assert.deepEqual(runtime.paramValue(param, ['x', 'y']), ['x', 'y']);
  });

  it('agree on exec and format across copies', async () => {
    const [server, runtime] = [await loadCopy(), await loadCopy()];
    const matcher = server.urlMatcherFactory().compile('/p?q');

    assert.deepEqual(runtime.exec(matcher, '/p', { q: ['x'] }), { q: 'x' });
    assert.equal(runtime.format(matcher, { q: ['x', 'y'] }), '/p?q=x&q=y');
  });
});
