// register declares no tag types; the specs and the vite-build fixture are core apps on lit-ui-router/pure alone.
import type { UIRouterLitElement, UiView } from 'lit-ui-router/pure';

/** @attr name */
export interface UiViewTag extends UiView {
  name: string;
}

declare global {
  interface HTMLElementTagNameMap {
    'ui-router': UIRouterLitElement;
    'ui-view': UiViewTag;
  }
}
