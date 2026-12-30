import 'lit-ui-router/runtime/tag-map';
import 'lit-ui-router/runtime/types';
import type { ContextRouter } from 'lit-ui-router/context';
import type { UIRouterLit, UiView } from 'lit-ui-router/runtime';
import type { RuntimeTagMapCheck } from 'lit-ui-router/runtime/tag-map';
import type { RuntimeTagMapCheck as RuntimeTypesCheck } from 'lit-ui-router/runtime/types';

// One declaration under two names: loading both redeclares nothing.
true satisfies RuntimeTagMapCheck;

true satisfies RuntimeTypesCheck;

export const view: UiView = document.createElement('ui-view');

export const provided = (value: ContextRouter): UIRouterLit => value;
