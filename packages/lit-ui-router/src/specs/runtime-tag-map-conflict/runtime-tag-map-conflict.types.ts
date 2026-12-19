import 'lit-ui-router/register';
import type {} from 'lit-ui-router/runtime/tag-map';

// Both tag maps in one program: the built .d.ts redeclare each tag, TS2717 under skipLibCheck: false.
export const view: HTMLElementTagNameMap['ui-view'] =
  document.createElement('ui-view');
