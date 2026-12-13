// Defines <ui-router> and carries its tag-map entry; import for the side effect.
// The default router factory first, as index.js: <ui-router> mints its placeholder router.
import './core.js';
import { defineElement } from './define-element.js';
import { UIRouterLitElement } from './ui-router.js';

declare global {
  interface HTMLElementTagNameMap {
    'ui-router': UIRouterLitElement;
  }
}

defineElement('ui-router', UIRouterLitElement);
