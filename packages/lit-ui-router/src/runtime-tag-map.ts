/**
 * `HTMLElementTagNameMap` entries for `<ui-router>` and `<ui-view>`, typed for `lit-ui-router/runtime`.
 * Types only: `import type {} from 'lit-ui-router/runtime/tag-map'` once. Don't load the `.` entry's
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

export {};
