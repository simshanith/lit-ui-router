import { pushStateCore } from './harness.js';
import { describeRollback } from './rollback-specs.js';

describeRollback(pushStateCore);
