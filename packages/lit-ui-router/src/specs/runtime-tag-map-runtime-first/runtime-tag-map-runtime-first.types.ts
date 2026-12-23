// Order-dependent: the first declaration of each tag wins, so the runtime tag map comes first.
import 'lit-ui-router/runtime/tag-map';
import 'lit-ui-router';
import type { ContextRouter } from 'lit-ui-router/context';
import type { UIRouterLit } from 'lit-ui-router/runtime';
import type { RuntimeTagMapCheck } from 'lit-ui-router/runtime/tag-map';

// The limit: the runtime entries won, so the check passes; only code typed against the `.`
// entry sees the wrong types, and skipLibCheck: false reports TS2717.
true satisfies RuntimeTagMapCheck;

type Identical<A, B> =
  // oxlint-disable-next-line typescript/no-unnecessary-type-parameters -- comparing two deferred conditionals is how TypeScript tests type identity (#2842)
  (<G>() => G extends A ? 1 : 2) extends <G>() => G extends B ? 1 : 2
    ? true
    : false;

// The tags depend on the order; the context entry's router doesn't.
true satisfies Identical<ContextRouter, UIRouterLit>;
