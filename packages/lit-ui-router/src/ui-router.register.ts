// Defines <ui-router> and carries its tag-map entry; import for the side effect.
import { defineElement } from './define-element.js';
import { UIRouterLitElement } from './ui-router.js';

declare global {
  interface HTMLElementTagNameMap {
    'ui-router': UIRouterLitElement;
  }
}

defineElement('ui-router', UIRouterLitElement);
