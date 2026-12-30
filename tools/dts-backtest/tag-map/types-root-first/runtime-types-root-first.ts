// Order-dependent: the first declaration of each tag wins, so the `.` entry's import comes first.
import 'lit-ui-router';
import 'lit-ui-router/runtime/types';
import type { RuntimeTagMapCheck } from 'lit-ui-router/runtime/types';

// skipLibCheck hides the .d.ts TS2717; RuntimeTagMapCheck is false, TS1360 here.
true satisfies RuntimeTagMapCheck;
