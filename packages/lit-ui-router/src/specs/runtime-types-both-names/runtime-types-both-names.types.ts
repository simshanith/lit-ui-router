import 'lit-ui-router/runtime/tag-map';
import 'lit-ui-router/runtime/types';
import type { ContextRouter } from 'lit-ui-router/context';
import type { UIRouterLit, UiView } from 'lit-ui-router/runtime';
import type { RuntimeTagMapCheck } from 'lit-ui-router/runtime/tag-map';
import type { RuntimeTagMapCheck as RuntimeTypesCheck } from 'lit-ui-router/runtime/types';

// One declaration under two names: loading both redeclares nothing, so no TS2717.

type Identical<A, B> =
  // oxlint-disable-next-line typescript/no-unnecessary-type-parameters -- comparing two deferred conditionals is how TypeScript tests type identity (#2842)
  (<G>() => G extends A ? 1 : 2) extends <G>() => G extends B ? 1 : 2
    ? true
    : false;

[true, true] satisfies [RuntimeTagMapCheck, RuntimeTypesCheck];

[true, true] satisfies [
  Identical<HTMLElementTagNameMap['ui-view'], UiView>,
  Identical<ContextRouter, UIRouterLit>,
];
