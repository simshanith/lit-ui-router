import {
  UIRouterDevtools,
  type DevtoolsChrome,
  type DevtoolsSelection,
  type DevtoolsView,
  type PlayOptions,
} from './ui-router-devtools.ts';

export {
  UIRouterDevtools,
  type DevtoolsChrome,
  type DevtoolsSelection,
  type DevtoolsView,
  type PlayOptions,
};

if (!customElements.get('ui-router-devtools'))
  customElements.define('ui-router-devtools', UIRouterDevtools);

declare global {
  interface HTMLElementTagNameMap {
    'ui-router-devtools': UIRouterDevtools;
  }
}
