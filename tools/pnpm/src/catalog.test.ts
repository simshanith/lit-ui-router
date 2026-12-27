import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { catalogOf, resolveCatalogSpec } from './catalog.ts';

describe('catalogOf', () => {
  it('reads bare catalog: as the default catalog', () => {
    assert.equal(catalogOf('catalog:'), 'default');
  });

  it('reads catalog:default as the default catalog', () => {
    assert.equal(catalogOf('catalog:default'), 'default');
  });

  it('reads a named catalog', () => {
    assert.equal(catalogOf('catalog:publishedPeer'), 'publishedPeer');
  });

  it('reads a hyphenated catalog name whole', () => {
    assert.equal(catalogOf('catalog:devtools-floor'), 'devtools-floor');
  });

  it('trims whitespace around a catalog name', () => {
    assert.equal(catalogOf('catalog: publishedPeer '), 'publishedPeer');
  });

  it('reads a whitespace-only catalog name as the default catalog', () => {
    assert.equal(catalogOf('catalog:   '), 'default');
  });

  it('names no catalog for another protocol, a range or an absent spec', () => {
    assert.equal(catalogOf('workspace:*'), undefined);
    assert.equal(catalogOf('npm:lit@3.0.0'), undefined);
    assert.equal(catalogOf('^3.0.0'), undefined);
    assert.equal(catalogOf(undefined), undefined);
  });
});

describe('resolveCatalogSpec', () => {
  const catalogs = {
    default: { lit: '^3.3.0' },
    publishedPeer: { lit: '^3.0.0' },
    'devtools-floor': { lit: '3.0.0' },
  };

  it('resolves bare catalog: and catalog:default through the default catalog', () => {
    assert.equal(resolveCatalogSpec('catalog:', 'lit', catalogs), '^3.3.0');

    assert.equal(
      resolveCatalogSpec('catalog:default', 'lit', catalogs),
      '^3.3.0',
    );
  });

  it('resolves named and hyphenated catalogs', () => {
    assert.equal(
      resolveCatalogSpec('catalog:publishedPeer', 'lit', catalogs),
      '^3.0.0',
    );

    assert.equal(
      resolveCatalogSpec('catalog:devtools-floor', 'lit', catalogs),
      '3.0.0',
    );
  });

  it('looks a whitespace-padded catalog name up trimmed', () => {
    assert.equal(
      resolveCatalogSpec('catalog: publishedPeer ', 'lit', catalogs),
      '^3.0.0',
    );
    assert.equal(resolveCatalogSpec('catalog:   ', 'lit', catalogs), '^3.3.0');
  });

  it('returns any other spec unchanged', () => {
    assert.equal(resolveCatalogSpec('^2.0.0', 'lit', catalogs), '^2.0.0');
    assert.equal(
      resolveCatalogSpec('workspace:*', 'lit', catalogs),
      'workspace:*',
    );
    assert.equal(resolveCatalogSpec(undefined, 'lit', catalogs), undefined);
  });

  it('resolves to nothing when the catalog or its entry is missing', () => {
    assert.equal(
      resolveCatalogSpec('catalog:missing', 'lit', catalogs),
      undefined,
    );
    assert.equal(resolveCatalogSpec('catalog:', 'mobx', catalogs), undefined);
  });
});
