import { html, type TemplateResult } from 'lit';

import 'lit-ui-router/register';
import 'lit-ui-router/runtime/tag-map';
import type { UIRouterLit } from 'lit-ui-router/runtime';

// The `.` entry's tag map and lit-ui-router/runtime/tag-map in one program type both tags as the conflict.

type Equal<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;

declare function accepts<T>(value: T): T;

accepts<
  [
    Equal<HTMLElementTagNameMap['ui-router'], LitUiRouterTagMapConflict>,
    Equal<HTMLElementTagNameMap['ui-view'], LitUiRouterTagMapConflict>,
  ] extends true[]
    ? true
    : false
>(true);

// @ts-expect-error -- the conflict type has no element members
document.createElement('ui-view').name = 'main';

export const shell = (router: UIRouterLit): TemplateResult =>
  html`<!-- @ts-expect-error -->
    <ui-router .uiRouter=${router}></ui-router>`;
