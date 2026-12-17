/**
 * `HTMLElementTagNameMap` entries for `<ui-router>` and `<ui-view>`, typed for `lit-ui-router/runtime`.
 * Types only: import it once for the side effect. A program that also loads the `.` entry's
 * entries types both tags as `LitUiRouterTagMapConflict`, so either side fails to check.
 *
 * @experimental
 * @module runtime/tag-map
 */
import type { UIRouterLitElement, UiView } from './runtime-pure.js';

// Each tag-map carrier declares every interface below with identical member types, so loading both
// carriers merges into the conflict type instead of a silent first-declaration-wins under skipLibCheck.
declare global {
  // oxlint-disable-next-line typescript/no-empty-object-type -- the `.` entry's register modules fill it
  interface LitUiRouterRootTags {}

  interface LitUiRouterRuntimeTags {
    'ui-router': UIRouterLitElement;
    'ui-view': UiView;
  }

  /** The tag type when both `lit-ui-router` and `lit-ui-router/runtime/tag-map` declare it: import one. */
  interface LitUiRouterTagMapConflict {
    'lit-ui-router/runtime/tag-map and the lit-ui-router root entry are both loaded': never;
  }

  interface HTMLElementTagNameMap {
    'ui-router': LitUiRouterRootTags extends { 'ui-router': infer Root }
      ? LitUiRouterRuntimeTags extends { 'ui-router': unknown }
        ? LitUiRouterTagMapConflict
        : Root
      : LitUiRouterRuntimeTags extends { 'ui-router': infer Runtime }
        ? Runtime
        : never;
    'ui-view': LitUiRouterRootTags extends { 'ui-view': infer Root }
      ? LitUiRouterRuntimeTags extends { 'ui-view': unknown }
        ? LitUiRouterTagMapConflict
        : Root
      : LitUiRouterRuntimeTags extends { 'ui-view': infer Runtime }
        ? Runtime
        : never;
  }
}

export {};
