import { html, type TemplateResult } from 'lit';

// bare, not `import type`: lit-analyzer's no-missing-import, which //#lint:templates mirrors, follows runtime imports
import 'lit-ui-router/runtime/tag-map';
import {
  type UIRouterLit,
  type UIRouterLitElement,
  type UiView,
} from 'lit-ui-router/runtime';

// Type-level pin of lit-ui-router/runtime/tag-map, through the built exports as an app sees them;
// the compile and //#lint:templates are the assertion.

type Equal<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;

declare function accepts<T>(value: T): T;

accepts<
  [
    Equal<HTMLElementTagNameMap['ui-router'], UIRouterLitElement>,
    Equal<HTMLElementTagNameMap['ui-view'], UiView>,
    Equal<
      HTMLElementTagNameMap['ui-router']['uiRouter'],
      UIRouterLit | undefined
    >,
    Equal<HTMLElementTagNameMap['ui-view']['uiRouter'], UIRouterLit>,
  ] extends true[]
    ? true
    : false
>(true);

export const shell = (router: UIRouterLit): TemplateResult =>
  html`<ui-router .uiRouter=${router}>
    <ui-view name="main"></ui-view>
  </ui-router>`;

export const misbound = (name: number): TemplateResult =>
  html`<ui-router>
    <!-- @ts-expect-error -->
    <ui-view .name=${name}></ui-view>
  </ui-router>`;
