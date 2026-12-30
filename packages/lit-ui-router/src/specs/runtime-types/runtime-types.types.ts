import { html, type TemplateResult } from 'lit';

import 'lit-ui-router/runtime/types';
import {
  requestRouter,
  type ContextRouter,
  type getScopedRouter,
} from 'lit-ui-router/context';
import type { RuntimeTagMapCheck } from 'lit-ui-router/runtime/types';
import type {
  UIRouterLit,
  UIRouterLitElement,
  UiView,
} from 'lit-ui-router/runtime';
import type { UIRouter } from 'ui-router-runtime';

// Type-level pin of lit-ui-router/runtime/types, the only entry here that types the tags and the
// context's router; the compile and //#lint:templates are the assertion.

type Identical<A, B> =
  // oxlint-disable-next-line typescript/no-unnecessary-type-parameters -- comparing two deferred conditionals is how TypeScript tests type identity (#2842)
  (<G>() => G extends A ? 1 : 2) extends <G>() => G extends B ? 1 : 2
    ? true
    : false;

[true, true, true, true] satisfies [
  Identical<HTMLElementTagNameMap['ui-router'], UIRouterLitElement>,
  Identical<HTMLElementTagNameMap['ui-view'], UiView>,
  Identical<ContextRouter, UIRouterLit>,
  Identical<ReturnType<typeof getScopedRouter>, UIRouter | undefined>,
];

true satisfies RuntimeTagMapCheck;

export const requested: UIRouterLit | undefined = requestRouter(document.body);

export const shell = (router: UIRouterLit): TemplateResult =>
  html`<ui-router .uiRouter=${router}>
    <ui-view name="main"></ui-view>
  </ui-router>`;

export const misbound = (name: number): TemplateResult =>
  html`<ui-router>
    <!-- @ts-expect-error -->
    <ui-view .name=${name}></ui-view>
  </ui-router>`;
