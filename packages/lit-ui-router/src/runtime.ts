/**
 * lit-ui-router on `ui-router-runtime` instead of `@uirouter/core`, with `<ui-router>` and `<ui-view>` defined.
 * Its JS and `.d.ts` import no `@uirouter/core`.
 *
 * @experimental
 * @module runtime
 */
import { defineElement } from './define-element.js';
import { UIRouterLitElement, UiView } from './runtime-pure.js';

defineElement('ui-router', UIRouterLitElement);

defineElement('ui-view', UiView);

export * from './runtime-pure.js';
