import 'lit-ui-router/register';
import type {} from 'lit-ui-router/runtime/tag-map';

// Both tag maps redeclare <ui-router> and <ui-view>: TS2717 in the built .d.ts.
export const view: HTMLElementTagNameMap['ui-view'] =
  document.createElement('ui-view');
