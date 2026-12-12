// Runtime entry = pure runtime API + element registration side effect (zero `@uirouter/core` imports in JS or `.d.ts`).
import { defineElement } from './define-element.js';
import { UIRouterLitElement, UiView } from './runtime-pure.js';

defineElement('ui-router', UIRouterLitElement);

defineElement('ui-view', UiView);

export * from './runtime-pure.js';
