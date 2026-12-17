import 'lit-ui-router/register';
import 'lit-ui-router/runtime/tag-map';

// Both tag maps type <ui-view> as LitUiRouterTagMapConflict, whose members name the clash.
document.createElement('ui-view').name = 'main';
