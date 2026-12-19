/**
 * `HTMLElementTagNameMap` entries for `<ui-router>` and `<ui-view>`, typed for `lit-ui-router/runtime`.
 * An empty module: `import 'lit-ui-router/runtime/tag-map'` once. Don't load the `.` entry's
 * tag map in the same program: the two declare the same tags with different types.
 *
 * @experimental
 * @module runtime/tag-map
 */
import type { UIRouterLitElement, UiView } from './runtime-pure.js';

declare global {
  interface HTMLElementTagNameMap {
    'ui-router': UIRouterLitElement;
    'ui-view': UiView;
  }
}

/**
 * `true` while the program's `<ui-router>` and `<ui-view>` tag-map entries are this subpath's
 * runtime types, `false` once the `.` entry's tag map was declared first and won.
 *
 * @example
 * Not checked here: the doc-example program loads the `.` entry's tag map, so the check is `false`.
 * ```ts nocheck
 * import type { RuntimeTagMapCheck } from 'lit-ui-router/runtime/tag-map';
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
