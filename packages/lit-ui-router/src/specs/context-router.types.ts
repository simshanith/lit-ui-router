import type { UIRouter } from '@uirouter/core';

import type {
  ContextRouter,
  ContextType,
  getScopedRouter,
  ParentUiView,
  RouterContext,
  RouterContextTypes,
} from '../context.js';
import type { UIRouterLit } from '../index.js';
import type { UIRouterLit as RuntimeRouterLit } from '../runtime.js';

// Type-level pin of lit-ui-router/context with nothing filled in; the compile is the
// assertion. runtime-tag-map/runtime-context.types.ts pins the runtime tag map's side.

type Identical<A, B> =
  // oxlint-disable-next-line typescript/no-unnecessary-type-parameters -- comparing two deferred conditionals is how TypeScript tests type identity (#2842)
  (<G>() => G extends A ? 1 : 2) extends <G>() => G extends B ? 1 : 2
    ? true
    : false;

[true, true, true, true, true] satisfies [
  Identical<ContextRouter, UIRouterLit>,
  Identical<ContextType<RouterContext>, UIRouterLit>,
  Identical<ParentUiView['uiRouter'], UIRouterLit>,
  Identical<ReturnType<typeof getScopedRouter>, UIRouter | undefined>,
  Identical<keyof RouterContextTypes, never>,
];

// @ts-expect-error -- the documented app check fails until the runtime tag map is loaded
true satisfies ContextRouter extends RuntimeRouterLit ? true : false;
