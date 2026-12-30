// Order-dependent: the first declaration of each tag wins, so the runtime tag map comes first.
import 'lit-ui-router/runtime/types';
import 'lit-ui-router';
import type { RuntimeTagMapCheck } from 'lit-ui-router/runtime/types';

// The limit: the runtime entries won, so the check passes; only code typed against the `.`
// entry sees the wrong types, and skipLibCheck: false reports TS2717.
true satisfies RuntimeTagMapCheck;
