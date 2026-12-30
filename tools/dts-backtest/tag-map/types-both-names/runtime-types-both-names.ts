import 'lit-ui-router/runtime/tag-map';
import 'lit-ui-router/runtime/types';
import type { ContextRouter } from 'lit-ui-router/context';
import type { UIRouterLit, UiView } from 'lit-ui-router/runtime';
import type { RuntimeTagMapCheck } from 'lit-ui-router/runtime/tag-map';
import type { RuntimeTagMapCheck as RuntimeTypesCheck } from 'lit-ui-router/runtime/types';

// The two names can't disagree: different types for a tag would be TS2717.
true satisfies RuntimeTagMapCheck;

true satisfies RuntimeTypesCheck;

export const view: UiView = document.createElement('ui-view');

export const provided = (value: ContextRouter): UIRouterLit => value;
