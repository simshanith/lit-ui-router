// Routed LitElement classes and the router that serves them, shared by the server and client lanes.
import { html, LitElement } from 'lit';
import type { TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { classMap } from 'lit/directives/class-map.js';
import {
  SrefStatusController,
  srefHref,
  UIRouterLit,
} from 'lit-ui-router/pure';
import type {
  LitStateDeclaration,
  RoutedLitTemplate,
  UIViewInjectedProps,
} from 'lit-ui-router/pure';
import { installServerLocation } from 'ui-router-server/location';
import { OtherView, uiView } from './fixture.js';

/** What each constructor call was handed, in order, across every routed card. */
export const constructed: (UIViewInjectedProps | undefined)[] = [];

/**
 * A shadow-DOM routed class taking its props both ways core hands them.
 *
 * Without props it renders another template, so a hydrate that reaches the
 * element before its props throws a mismatch instead of passing silently.
 */
abstract class PropsCard extends LitElement {
  /** The props the router last assigned, under whichever member the class declares. */
  abstract readonly props: UIViewInjectedProps | undefined;

  constructor(props?: UIViewInjectedProps) {
    super();
    constructed.push(props);
  }

  override render(): TemplateResult {
    const props = this.props;

    return props
      ? html`<p class="card">${props.resolves.detail}</p>`
      : html`<span class="unrouted">no props</span>`;
  }
}

/** A {@link PropsCard} declaring `uiViewProps`. */
export class RoutedCard extends PropsCard {
  @property({ attribute: false })
  uiViewProps?: UIViewInjectedProps;

  override get props(): UIViewInjectedProps | undefined {
    return this.uiViewProps;
  }
}

customElements.define('routed-card', RoutedCard);

/** A {@link PropsCard} declaring only `_uiViewProps`, the member's name before lit-ui-router 1.20. */
export class UnderscoreCard extends PropsCard {
  @property({ attribute: false })
  _uiViewProps?: UIViewInjectedProps;

  override get props(): UIViewInjectedProps | undefined {
    return this._uiViewProps;
  }
}

customElements.define('underscore-card', UnderscoreCard);

/** The same card, bound once in its declaration and reused across visits. */
export class StickyCard extends RoutedCard {
  static sticky = true;
}

customElements.define('sticky-card', StickyCard);

/** Clicks on any {@link BoundCard}'s button, so a spec can see its listener survived the hydrate. */
export const boundClicks: string[] = [];

/** A shadow-DOM routed class whose render binds an attribute and a listener on an inner element. */
export class BoundCard extends RoutedCard {
  override render(): TemplateResult {
    const detail = String(this.uiViewProps?.resolves.detail);

    return html`<button
      class="bound"
      title=${detail}
      @click=${() => boundClicks.push(detail)}
    >
      ${detail}
    </button>`;
  }
}

customElements.define('bound-card', BoundCard);

/** A link marked by a router-discovering {@link SrefStatusController}. */
const statusLink = (
  name: string,
  state: string,
  status: SrefStatusController,
): TemplateResult =>
  html`<a
    href=${srefHref(state)}
    class=${classMap({ active: status.active })}
    aria-current=${status.ariaCurrent()}
    >${name}</a
  >`;

/** A shadow-DOM routed class marking its own links through router-discovering {@link SrefStatusController}s. */
export class NavCard extends RoutedCard {
  private readonly status = new SrefStatusController(this, { state: 'nav' });

  private readonly child = new SrefStatusController(this, {
    state: 'nav.child',
  });

  override render(): TemplateResult {
    return html`${statusLink('Nav', 'nav', this.status)}
    ${statusLink('Child', 'nav.child', this.child)}`;
  }
}

customElements.define('nav-card', NavCard);

/** A sticky parent view marking its child states, so one instance serves every child path. */
export class ShelfCard extends RoutedCard {
  static sticky = true;

  private readonly a = new SrefStatusController(this, { state: 'shelf.a' });

  private readonly b = new SrefStatusController(this, { state: 'shelf.b' });

  override render(): TemplateResult {
    return html`${statusLink('A', 'shelf.a', this.a)}
    ${statusLink('B', 'shelf.b', this.b)}`;
  }
}

customElements.define('shelf-card', ShelfCard);

/** {@link ShelfCard} watching its child states by relative name, against the view that routes it. */
export class RelativeShelfCard extends RoutedCard {
  static sticky = true;

  readonly a = new SrefStatusController(this, { state: '.a' });

  readonly b = new SrefStatusController(this, { state: '.b' });

  override render(): TemplateResult {
    return html`${statusLink('A', '.a', this.a)}
    ${statusLink('B', '.b', this.b)}`;
  }
}

customElements.define('relative-shelf-card', RelativeShelfCard);

/** A shadow-DOM routed class linking out through `srefHref`, under a container-mode controller its link reports to. */
export class LinkCard extends RoutedCard {
  readonly section = new SrefStatusController(this);

  override render(): TemplateResult {
    return html`<a href=${srefHref('other')}>Other</a>`;
  }
}

customElements.define('link-card', LinkCard);

/** A parent template whose only child view is the nested {@link LinkCard}. */
const NestView: RoutedLitTemplate = () => html`<div>${uiView()}</div>`;

/** The sample apps' shape: light DOM, props through the constructor. */
export class LightClassCard extends LitElement {
  uiViewProps?: UIViewInjectedProps;

  constructor(props?: UIViewInjectedProps) {
    super();
    this.uiViewProps = props;
  }

  override createRenderRoot(): this {
    return this;
  }

  override render(): TemplateResult {
    return html`<p class="light">
      ${String(this.uiViewProps?.resolves.detail)}
    </p>`;
  }
}

customElements.define('light-class-card', LightClassCard);

/** One state per card, each resolving `detail`, and a template state to leave for. */
export const makeClassRouter = (): UIRouterLit => {
  const router = installServerLocation(new UIRouterLit(), {
    urlConfig: { strict: false },
  });

  const states: LitStateDeclaration[] = [
    {
      name: 'card',
      url: '/card?rev',
      params: { rev: { dynamic: true } },
      component: RoutedCard,
      resolve: { detail: () => 'card leaf' },
    },
    {
      name: 'underscore',
      url: '/underscore?rev',
      params: { rev: { dynamic: true } },
      component: UnderscoreCard,
      resolve: { detail: () => 'underscore leaf' },
    },
    {
      name: 'sticky',
      url: '/sticky',
      component: StickyCard,
      resolve: { detail: () => 'sticky leaf' },
    },
    {
      name: 'bound',
      url: '/bound',
      component: BoundCard,
      resolve: { detail: () => 'bound leaf' },
    },
    {
      name: 'nav',
      url: '/nav',
      component: NavCard,
      resolve: { detail: () => 'nav leaf' },
    },
    { name: 'nav.child', url: '/child' },
    { name: 'shelf', url: '/shelf', component: ShelfCard },
    { name: 'shelf.a', url: '/a' },
    { name: 'shelf.b', url: '/b' },
    { name: 'rshelf', url: '/rshelf', component: RelativeShelfCard },
    { name: 'rshelf.a', url: '/a' },
    { name: 'rshelf.b', url: '/b' },
    {
      name: 'light',
      url: '/light',
      component: LightClassCard,
      resolve: { detail: () => 'light leaf' },
    },
    { name: 'link', url: '/link', component: LinkCard },
    { name: 'nest', url: '/nest', component: NestView },
    { name: 'nest.link', url: '/link', component: LinkCard },
    { name: 'other', url: '/other', component: OtherView },
  ];

  for (const state of states) router.stateRegistry.register(state);

  return router;
};
