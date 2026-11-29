import { patchedCore } from './harness.js';
import { describeRollback } from './rollback-specs.js';

describeRollback(patchedCore);
