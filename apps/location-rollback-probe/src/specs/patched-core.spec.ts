import { UrlRouter as PatchedUrlRouter } from '@tools/uirouter-core-patched';
import { UrlRouter } from '@uirouter/core';

import { patchedCore } from './harness.js';
import { describeRollback } from './rollback-specs.js';

describe('core copies', () => {
  it('loads stock and patched core side by side', () => {
    expect(PatchedUrlRouter).not.toBe(UrlRouter);
    expect(UrlRouter.prototype.update.length).toBe(1);
    expect(PatchedUrlRouter.prototype.update.length).toBe(2);
  });
});

describeRollback(patchedCore);
