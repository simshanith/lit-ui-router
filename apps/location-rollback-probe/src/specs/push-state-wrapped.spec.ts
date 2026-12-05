import { pushStateWrapped } from './harness.js';
import { describeRollback } from './rollback-specs.js';

describeRollback(pushStateWrapped);
