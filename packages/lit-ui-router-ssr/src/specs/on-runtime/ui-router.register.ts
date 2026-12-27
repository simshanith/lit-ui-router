// What a spec's `lit-ui-router/ui-router.register` import becomes in the runtime lanes: `<ui-router>` alone, from the runtime entry.
import { defineElement } from '../../../../lit-ui-router/src/define-element.ts';
import { UIRouterLitElement } from '../../../../lit-ui-router/src/runtime-pure.ts';

defineElement('ui-router', UIRouterLitElement);
