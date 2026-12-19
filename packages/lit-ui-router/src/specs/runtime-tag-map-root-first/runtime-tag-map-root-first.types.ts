// Order-dependent: the first declaration of each tag wins, so the `.` entry's import comes first.
import 'lit-ui-router';
import 'lit-ui-router/runtime/tag-map';
import type { RuntimeTagMapCheck } from 'lit-ui-router/runtime/tag-map';

// skipLibCheck hides the .d.ts TS2717; the check reports here instead.
// @ts-expect-error -- the `.` entry's tag map won, so RuntimeTagMapCheck is false
true satisfies RuntimeTagMapCheck;
