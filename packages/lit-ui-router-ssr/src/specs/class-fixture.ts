// Routed LitElement classes and the router that serves them, shared by the server and client lanes.
import { html, LitElement } from 'lit';
import type { TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { classMap } from 'lit/directives/class-map.js';
import {
  srefActiveClass,
  srefAriaCurrent,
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

/** A shadow-DOM routed class marking its own links, one named relative to its view, through router-discovering {@link SrefStatusController}s. */
export class NavCard extends RoutedCard {
  private readonly status = new SrefStatusController(this, { state: 'nav' });

  private readonly child = new SrefStatusController(this, { state: '.child' });

  override render(): TemplateResult {
    return html`${statusLink('Nav', 'nav', this.status)}
    ${statusLink('Child', '.child', this.child)}`;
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

/** A link written and marked by the sref directives alone. */
const directiveLink = (name: string, state: string): TemplateResult =>
  html`<a
    href=${srefHref(state)}
    class=${srefActiveClass({ state, activeClasses: ['active'] })}
    aria-current=${srefAriaCurrent({ state })}
    >${name}</a
  >`;

/** A parent template with a default and a named view, linking relative to its own state on both sides of them. */
export const LibView: RoutedLitTemplate = () =>
  html`${directiveLink('Book before', '.book')}
    <main>${uiView()}</main>
    <aside>${uiView('side')}</aside>
    ${directiveLink('Book after', '.book')}`;

/** The named view `lib.book` fills in its parent, linking relative to the state that declared it. */
export const BookSide: RoutedLitTemplate = () =>
  html`${directiveLink('Leaf', '.leaf')} ${directiveLink('Up', '^')}`;

/** What each {@link BookCard}'s relative controller read inside its constructor. */
export const bookLeafAtConstruct: boolean[] = [];

/** A nested routed class: a relative controller it reads in its constructor, and a container-mode one over a relative link. */
export class BookCard extends RoutedCard {
  readonly leaf = new SrefStatusController(this, { state: '.leaf' });

  readonly section = new SrefStatusController(this);

  constructor(props?: UIViewInjectedProps) {
    super(props);
    bookLeafAtConstruct.push(this.leaf.exact);
  }

  override render(): TemplateResult {
    return html`${statusLink('Book leaf', '.leaf', this.leaf)}
      <nav class=${classMap({ active: this.section.active })}>
        <a href=${srefHref('^')}>Lib</a>
      </nav>`;
  }
}

customElements.define('book-card', BookCard);

/** A nested routed class whose constructor throws while the server renders it. */
export class BrokenCard extends LitElement {
  constructor() {
    super();
    throw new Error('broken card');
  }
}

customElements.define('broken-card', BrokenCard);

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
    {
      name: 'light',
      url: '/light',
      component: LightClassCard,
      resolve: { detail: () => 'light leaf' },
    },
    { name: 'other', url: '/other', component: OtherView },
    { name: 'lib', url: '/lib', component: LibView },
    {
      name: 'lib.book',
      url: '/book',
      views: {
        $default: { component: BookCard },
        'side@lib': { component: BookSide },
      },
      resolve: { detail: () => 'book leaf' },
    },
    { name: 'lib.book.leaf', url: '/leaf' },
    { name: 'lib.broken', url: '/broken', component: BrokenCard },
  ];

  for (const state of states) router.stateRegistry.register(state);

  return router;
};
