import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { catalogsOf } from './workspace.ts';

describe('catalogsOf', () => {
  const packages = ['packages/*'];

  it('has an empty default catalog without a manifest', () => {
    assert.deepEqual(catalogsOf(undefined), { default: {} });
  });

  it('keys the unnamed catalog as default', () => {
    assert.deepEqual(catalogsOf({ packages, catalog: { lit: '^3.3.0' } }), {
      default: { lit: '^3.3.0' },
    });
  });

  it('keeps an empty default catalog beside named ones', () => {
    assert.deepEqual(
      catalogsOf({
        packages,
        catalogs: { 'devtools-floor': { lit: '3.0.0' } },
      }),
      { default: {}, 'devtools-floor': { lit: '3.0.0' } },
    );
  });

  it('merges the unnamed catalog with named ones', () => {
    assert.deepEqual(
      catalogsOf({
        packages,
        catalog: { lit: '^3.3.0' },
        catalogs: { publishedPeer: { lit: '^3.0.0' } },
      }),
      { default: { lit: '^3.3.0' }, publishedPeer: { lit: '^3.0.0' } },
    );
  });
});
