import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, it } from 'node:test';

import { entryStatsDir } from './upload-entry-bundles.ts';

describe('entryStatsDir', () => {
  it('assigns disjoint flat directories for nested entry labels', () => {
    const root = '/repo/packages/ui-router-server/.cache/bundle-stats';

    const labels = [
      'ssr',
      'ssr/client',
      'url-pattern',
      'url-pattern/client',
      'url-pattern/server',
    ];

    const dirs = labels.map((label, index) =>
      entryStatsDir(root, index, label),
    );

    assert.equal(new Set(dirs).size, labels.length);

    for (const dir of dirs) {
      assert.equal(path.dirname(dir), root);
    }

    for (const a of dirs) {
      for (const b of dirs) {
        if (a === b) continue;

        assert.equal(
          b.startsWith(`${a}${path.sep}`),
          false,
          `${b} must not nest under ${a}`,
        );
      }
    }
  });
});
