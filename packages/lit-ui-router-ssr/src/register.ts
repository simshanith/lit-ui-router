// Defines <ui-router> and the served <ui-view>; import for the side effect, in place of `lit-ui-router/register` or `lit-ui-router/runtime`.
// Loads neither router, so an app on either one can import it.
import { UIRouterLitElement, UiView } from 'lit-ui-router/view';

import { isServedViewClass, withServedRender } from './served-view.js';

// No tag-map entries: core's and the runtime's element types differ, so an app's tag types come with its router.
const host = customElements.get('ui-router');

if (!host) {
  customElements.define('ui-router', UIRouterLitElement);
} else if (
  host !== UIRouterLitElement &&
  !(host.prototype instanceof UIRouterLitElement)
) {
  // The wording of lit-ui-router's own registration warning.
  console.warn(
    `lit-ui-router: <ui-router> is already defined by ${host.name || 'an anonymous class'}; lit-ui-router did not register its own. ` +
      'Import names from lit-ui-router/pure if another package is meant to own the tag, otherwise two copies of lit-ui-router may be loaded.',
  );
}

const defined = customElements.get('ui-view');

if (!defined) {
  customElements.define('ui-view', withServedRender(UiView));
} else if (!isServedViewClass(defined)) {
  throw new Error(
    'lit-ui-router-ssr: <ui-view> is already defined by another class, so this page cannot serve a prerendered render into it. ' +
      'Import lit-ui-router-ssr/register in place of lit-ui-router, lit-ui-router/register or lit-ui-router/runtime, and import it before anything that registers <ui-view>. ' +
      'To keep both, import lit-ui-router/pure or lit-ui-router/runtime/pure — which register nothing — and define withServedRender(UiView) under a tag of your own.',
  );
}
