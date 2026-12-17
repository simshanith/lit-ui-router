// Defines <ui-view> and carries its tag-map entry; import for the side effect.
// The default router factory first, as index.js: <ui-router> mints its placeholder router.
import './core.js';
import { defineElement } from './define-element.js';
import { UiView } from './ui-view.js';

// Same shape as runtime-tag-map.ts: loading both carriers types the tag as the conflict.
declare global {
  interface LitUiRouterRootTags {
    'ui-view': UiView;
  }

  // oxlint-disable-next-line typescript/no-empty-object-type -- lit-ui-router/runtime/tag-map fills it
  interface LitUiRouterRuntimeTags {}

  /** The tag type when both `lit-ui-router` and `lit-ui-router/runtime/tag-map` declare it: import one. */
  interface LitUiRouterTagMapConflict {
    'lit-ui-router/runtime/tag-map and the lit-ui-router root entry are both loaded': never;
  }

  interface HTMLElementTagNameMap {
    'ui-view': LitUiRouterRootTags extends { 'ui-view': infer Root }
      ? LitUiRouterRuntimeTags extends { 'ui-view': unknown }
        ? LitUiRouterTagMapConflict
        : Root
      : LitUiRouterRuntimeTags extends { 'ui-view': infer Runtime }
        ? Runtime
        : never;
  }
}

defineElement('ui-view', UiView);
