import { describe } from 'vitest';

import { SrefStatusController } from '../index.js';
import { describeConnectedHost } from './sref-status-connected-host.js';
import { createTestRouter } from './test-utils.js';

describe('SrefStatusController from lit-ui-router', () => {
  describeConnectedHost({
    createRouter: () => createTestRouter(),
    SrefStatusController,
  });
});
