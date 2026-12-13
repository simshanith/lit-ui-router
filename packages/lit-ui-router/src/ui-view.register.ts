// Defines <ui-view> and carries its tag-map entry; import for the side effect.
import { defineElement } from './define-element.js';
import { UiView } from './ui-view.js';

declare global {
  interface HTMLElementTagNameMap {
    'ui-view': UiView;
  }
}

defineElement('ui-view', UiView);
