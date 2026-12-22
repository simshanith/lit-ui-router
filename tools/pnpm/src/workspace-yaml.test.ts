import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { parseWorkspaceManifest } from './workspace-yaml.ts';

const FILE = 'abc123:pnpm-workspace.yaml';

describe('parseWorkspaceManifest', () => {
  it('reads the members and catalogs', () => {
    assert.deepEqual(
      parseWorkspaceManifest(
        [
          'packages:',
          "  - 'packages/*'",
          'catalog:',
          '  lit: ^3.3.0',
          'catalogs:',
          '  devtools-floor:',
          '    lit: 3.0.0',
        ].join('\n'),
        FILE,
      ),
      {
        packages: ['packages/*'],
        catalog: { lit: '^3.3.0' },
        catalogs: { 'devtools-floor': { lit: '3.0.0' } },
      },
    );
  });

  it('reads empty text as no manifest', () => {
    assert.equal(parseWorkspaceManifest('', FILE), undefined);
    assert.equal(parseWorkspaceManifest('# only a comment\n', FILE), undefined);
  });

  it('names the file when the YAML does not parse', () => {
    assert.throws(() => parseWorkspaceManifest('packages: [', FILE), {
      message: /^abc123:pnpm-workspace\.yaml: /,
    });
  });

  it('names the file when a catalog entry is not a string', () => {
    assert.throws(() => parseWorkspaceManifest('catalog:\n  lit: 3', FILE), {
      message: /^abc123:pnpm-workspace\.yaml: .*lit/,
    });
  });

  it('names the file when packages is not a list', () => {
    assert.throws(() => parseWorkspaceManifest('packages: apps/*', FILE), {
      message: 'abc123:pnpm-workspace.yaml: packages field is not an array',
    });
  });
});
