import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { mergeVary, variesWith } from '../src/vary-header.ts';
import { createServerRouter } from './server-router.ts';

describe('mergeVary', () => {
  it('appends the names a header lacks, in order', () => {
    assert.equal(
      mergeVary('Accept-Encoding', ['Cookie']),
      'Accept-Encoding, Cookie',
    );
    assert.equal(
      mergeVary(undefined, ['Cookie', 'Authorization']),
      'Cookie, Authorization',
    );
    assert.equal(mergeVary(null, ['Cookie']), 'Cookie');
  });

  it('repeats no name, comparing case-insensitively', () => {
    assert.equal(
      mergeVary('accept-encoding, cookie', ['Cookie']),
      'accept-encoding, cookie',
    );
    assert.equal(mergeVary(undefined, ['Cookie', 'cookie']), 'Cookie');
    assert.equal(
      mergeVary(['Origin, Cookie', 'cookie'], ['Cookie']),
      'Origin, Cookie',
    );
  });

  it('reads a header Node keeps as a list', () => {
    assert.equal(
      mergeVary(['Accept-Encoding', 'Origin'], ['Cookie']),
      'Accept-Encoding, Origin, Cookie',
    );
  });

  it('keeps * as it is', () => {
    assert.equal(mergeVary('*', ['Cookie']), '*');
  });
});

describe('variesWith', () => {
  const routes = [{ name: 'home', url: '/' }];

  it('varies only the mounts with setup', () => {
    const router = createServerRouter({
      mounts: {
        '/app': { routes, strategy: 'simulate', setup: () => {} },
        '/docs': { routes },
      },
    });

    const varies = variesWith(router, ['Cookie']);

    assert.equal(varies('/app'), true);
    assert.equal(varies('/docs'), false);
    assert.equal(varies(undefined), false);
  });

  it('varies nothing without a list', () => {
    const router = createServerRouter({
      mounts: { '/app': { routes, strategy: 'simulate', setup: () => {} } },
    });

    assert.equal(variesWith(router, undefined)('/app'), false);
    assert.equal(variesWith(router, [])('/app'), false);
  });

  it("varies every mount of a router createServerRouter didn't build", () => {
    const structural = {
      resolve: () => Promise.resolve({ kind: 'shell' as const, mount: '/' }),
    };

    assert.equal(variesWith(structural, ['Cookie'])('/'), true);
  });
});
