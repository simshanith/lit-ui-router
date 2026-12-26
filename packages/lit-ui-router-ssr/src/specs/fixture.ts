// The one router and the one template set both halves of the seam render.
import { LitElementRenderer } from '@lit-labs/ssr/lib/lit-element-renderer.js';
import { html, LitElement } from 'lit';
import type { TemplateResult } from 'lit';
import type { Transition } from '@uirouter/core';
import { UIRouterLit } from 'lit-ui-router/pure';
import type {
  LitStateDeclaration,
  RoutedLitTemplate,
  UIRouterLit as Router,
} from 'lit-ui-router/pure';
import { installServerLocation } from 'ui-router-server/location';
import { uiViewSlot } from '../client.js';
import '../register.js';
import './tags.js';

/** The routed shell: a heading, and the nested `<ui-view>` its children fill. */
export const ShellView: RoutedLitTemplate = (props) => html`
  <h1>shell ${String(props.resolves.greeting ?? '')}</h1>
  ${uiView()}
`;

/** A second leaf, so a spec can route one view while the document was drawn for the other. */
export const OtherView: RoutedLitTemplate = () =>
  html`<p class="other">other</p>`;

/** A leaf whose template opens on a part, so its served interior starts with a nested pair. */
export const LeadView: RoutedLitTemplate = () =>
  html`${'lead'}
    <p class="plate" id="plate">plate</p>`;

/** A leaf holding a bindingless custom element, which the server defers and writes no marker for. */
export const MarkView: RoutedLitTemplate = () =>
  html`<plain-mark class="routed"></plain-mark>
    <section><plain-mark class="wrapped"></plain-mark></section>`;

/** A leaf drawn from its url parameter, on a state that also declares a config parameter the url never carries. */
export const ItemView: RoutedLitTemplate = (props) =>
  html`<p class="item">${String(props.resolves.item ?? '')}</p>`;

/** A leaf drawn from a query parameter, as a search page is: the same template for every query. */
export const SearchView: RoutedLitTemplate = (props) =>
  html`<p class="search">${String(props.resolves.query ?? '')}</p>`;

/** A leaf with two inputs drawn with the same value: one bound as an attribute, one as a property. */
export const FormView: RoutedLitTemplate = () =>
  html`<input class="by-attribute" value=${'drawn'} />
    <input class="by-property" .value=${'drawn'} />`;

/** A routed view whose one node is a shadow-DOM element, so the reveal has to reach into its shadow root. */
export const BadgeView: RoutedLitTemplate = () =>
  html`<shadow-badge></shadow-badge>`;

/** A parent holding its default view and a named one. */
export const SplitView: RoutedLitTemplate = () =>
  html`<main>${uiView()}</main>
    <aside>${uiView('aside')}</aside>`;

/** A leaf view, drawn from a resolve so the spec can see the resolve arrive. */
export const DetailView: RoutedLitTemplate = (props) =>
  html`<p class="detail">${String(props.resolves.detail ?? '')}</p>`;

/** One `<ui-view>`, with the slot the renderer fills on the server. */
export const uiView = (name = ''): TemplateResult =>
  name
    ? html`<ui-view name=${name}>${uiViewSlot()}</ui-view>`
    : html`<ui-view>${uiViewSlot()}</ui-view>`;

/** A shadow-DOM element, the half `@lit-labs/ssr-client`'s own hydrate support arms. */
export class ShadowBadge extends LitElement {
  override render(): TemplateResult {
    return html`<span class="badge">badge</span>`;
  }
}

customElements.define('shadow-badge', ShadowBadge);

/** `LitElementRenderer`, narrowed to the badge so every other element renders as it does in the other lane. */
export class ShadowBadgeRenderer extends LitElementRenderer {
  static override matchesClass(ctor: typeof HTMLElement): boolean {
    return ctor === ShadowBadge;
  }
}

/** A custom element with nothing bound to it: `@lit-labs/ssr` defers it and writes no marker that would wake it. */
export class PlainMark extends HTMLElement {}

customElements.define('plain-mark', PlainMark);

/** The root both sides render: one `<ui-router>` around one `<ui-view>`. */
export const rootTemplate = (router: Router): TemplateResult =>
  html`<ui-router .uiRouter=${router}>${uiView()}</ui-router>`;

/** The same root with a binding standing after the view in the same template. */
export const tailRootTemplate = (
  router: Router,
  tail: string,
): TemplateResult =>
  html`<ui-router .uiRouter=${router}
    >${uiView()}<span class="tail">${tail}</span></ui-router
  >`;

/** A root whose view carries authored fallback content and no slot for the server to fill. */
export const fallbackRootTemplate = (router: Router): TemplateResult =>
  html`<ui-router .uiRouter=${router}
    ><ui-view><p class="loading">loading</p></ui-view></ui-router
  >`;

/** A root whose view carries authored fallback content ahead of the slot the server fills. */
export const slottedFallbackRootTemplate = (router: Router): TemplateResult =>
  html`<ui-router .uiRouter=${router}
    ><ui-view
      ><p class="loading">loading</p>
      ${uiViewSlot()}</ui-view
    ></ui-router
  >`;

/** A root with a bindingless custom element standing before the router. */
export const plainRootTemplate = (router: Router): TemplateResult =>
  html`<plain-mark></plain-mark
    ><ui-router .uiRouter=${router}>${uiView()}</ui-router>`;

/** The same root with one shadow-DOM element beside the view. */
export const badgeRootTemplate = (router: Router): TemplateResult =>
  html`<ui-router .uiRouter=${router}
    ><shadow-badge></shadow-badge>${uiView()}</ui-router
  >`;

/** Two states: `shell`, and `shell.detail` filling the nested view from `detail`. */
export const makeRouter = (
  detail: () => string | Promise<string> = () => 'leaf',
): Router => {
  const router = installServerLocation(new UIRouterLit(), {
    urlConfig: { strict: false },
  });

  const states: LitStateDeclaration[] = [
    {
      name: 'shell',
      url: '/shell',
      component: ShellView,
      resolve: { greeting: () => 'hello' },
    },
    {
      name: 'shell.detail',
      url: '/detail',
      component: DetailView,
      resolve: { detail },
    },
    {
      name: 'shell.other',
      url: '/other',
      component: OtherView,
    },
    { name: 'shell.lead', url: '/lead', component: LeadView },
    { name: 'shell.mark', url: '/mark', component: MarkView },
    {
      name: 'shell.item',
      url: '/item/:id',
      params: { mode: 'list' },
      component: ItemView,
      resolve: [
        {
          token: 'item',
          deps: ['$transition$'],
          resolveFn: (transition: Transition) => String(transition.params().id),
        },
      ],
    },
    {
      name: 'shell.search',
      url: '/search?q',
      component: SearchView,
      resolve: [
        {
          token: 'query',
          deps: ['$transition$'],
          resolveFn: (transition: Transition) =>
            String(transition.params().q ?? ''),
        },
      ],
    },
    { name: 'shell.form', url: '/form', component: FormView },
    { name: 'badge', url: '/badge', component: BadgeView },
    { name: 'split', url: '/split', component: SplitView },
    {
      name: 'split.both',
      url: '/both',
      views: {
        $default: { component: DetailView },
        aside: { component: OtherView },
      },
      resolve: { detail },
    },
    { name: 'bare', url: '/bare' },
  ];

  for (const state of states) router.stateRegistry.register(state);

  return router;
};
