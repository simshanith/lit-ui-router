/**
 * The types a program on `lit-ui-router/runtime` loads once, with
 * `import 'lit-ui-router/runtime/types'`. The module is empty at run time.
 *
 * - `HTMLElementTagNameMap` entries for `<ui-router>` and `<ui-view>`. Don't load the `.` entry's
 *   tag map in the same program: the two declare the same tags with different types.
 * - `lit-ui-router/context`'s `RouterContextTypes`, so `routerContext` carries the runtime
 *   `UIRouterLit`, whichever tag map is read first.
 *
 * `lit-ui-router/runtime/tag-map` is the earlier name for the same import.
 *
 * @experimental
 * @module runtime/types
 */
import type { UIRouter } from 'ui-router-runtime';

// tsc reports TS2664 on the augmentation unless the module is imported here; the emitted .d.ts drops the import and loads no core types.
import type {} from './context.js';
import type {
  UIRouterLit,
  UIRouterLitElement,
  UiView,
} from './runtime-pure.js';

interface RuntimeRouterContextTypes {
  router: UIRouterLit;
  baseRouter: UIRouter;
}

declare module './context.js' {
  // Inherited, so an app's own `router` narrows this one instead of colliding with it.
  interface RouterContextTypes extends RuntimeRouterContextTypes {}
}

declare global {
  interface HTMLElementTagNameMap {
    'ui-router': UIRouterLitElement;
    'ui-view': UiView;
  }
}

/**
 * `true` while the program's `<ui-router>` and `<ui-view>` tag-map entries are the
 * runtime's types, `false` once the `.` entry's tag map was declared first and won.
 *
 * @example
 * Not checked here: the doc-example program loads the `.` entry's tag map, so the check is `false`.
 * ```ts nocheck
 * import type { RuntimeTagMapCheck } from 'lit-ui-router/runtime/types';
 *
 * true satisfies RuntimeTagMapCheck;
 * ```
 *
 * @experimental
 */
export type RuntimeTagMapCheck = [
  HTMLElementTagNameMap['ui-router'],
  HTMLElementTagNameMap['ui-view'],
] extends [UIRouterLitElement, UiView]
  ? [UIRouterLitElement, UiView] extends [
      HTMLElementTagNameMap['ui-router'],
      HTMLElementTagNameMap['ui-view'],
    ]
    ? true
    : false
  : false;
