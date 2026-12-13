// Defines <ui-view> and carries its tag-map entry; import for the side effect.
// The default router factory first, as index.js: <ui-router> mints its placeholder router.
import './core.js';
import { defineElement } from './define-element.js';
import { UiView } from './ui-view.js';

declare global {
  interface HTMLElementTagNameMap {
    'ui-view': UiView;
  }
}

defineElement('ui-view', UiView);
