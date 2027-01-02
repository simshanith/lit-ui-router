import assert from 'node:assert/strict';
import { it } from 'node:test';

import { startPath } from './main.ts';

it('starts at the list, or at the one path given', () => {
  assert.equal(startPath([]), '/');
  assert.equal(startPath(['/ui-router-effect']), '/ui-router-effect');
});

it('has no start for a flag or a second path', () => {
  for (const argv of [['--help'], ['-h'], ['/a', '--nope'], ['/a', '/b']]) {
    assert.equal(startPath(argv), undefined);
  }
});
