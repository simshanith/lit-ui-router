// The app the browser lane serves: nested shadow-DOM routed classes linking to each other by relative names, drawn by the server worker and booted by the browser spec.
import { css, html, LitElement } from 'lit';
import type { TemplateResult } from 'lit';
import {
  SrefStatusController,
  srefActiveClass,
  srefAriaCurrent,
  srefHref,
  uiSref,
  UIRouterLit,
} from 'lit-ui-router/pure';
import type {
  LitStateDeclaration,
  UIViewInjectedProps,
} from 'lit-ui-router/pure';
import { installServerLocation } from 'ui-router-server/location';
import { uiViewSlot } from '../client.js';
import '../register.js';

const active = ['active'];

/** A routed class: shadow DOM, its content in one `<article>` so a role query has an element to search. */
class RoutedCard extends LitElement {
  static override properties = { uiViewProps: { attribute: false } };
  static override styles = css`
    a.active {
      font-weight: bold;
    }
  `;

  declare uiViewProps?: UIViewInjectedProps;
}

/** `parent`: links down to its children and holds their view. */
export class ParentCard extends RoutedCard {
  readonly child = new SrefStatusController(this, { state: '.child' });

  override render(): TemplateResult {
    return html`<article>
      <h2>Parent</h2>
      <nav aria-label="parent">
        <a
          href=${srefHref('.child')}
          class=${srefActiveClass({ state: '.child', activeClasses: active })}
          aria-current=${srefAriaCurrent({ state: '.child' })}
          >child</a
        >
        <a
          href=${srefHref('.sibling')}
          class=${srefActiveClass({ state: '.sibling', activeClasses: active })}
          aria-current=${srefAriaCurrent({ state: '.sibling' })}
          >sibling</a
        >
        <a ${uiSref('.sibling')}>go to sibling</a>
      </nav>
      <output
        aria-label="child status"
        data-active=${this.child.active ? 'yes' : 'no'}
        aria-current=${this.child.ariaCurrent()}
        >${this.child.active ? 'child active' : 'child inactive'}</output
      >
      <ui-view>${uiViewSlot()}</ui-view>
    </article>`;
  }
}

/** `parent.child`: links up to its parent and across to its sibling. */
export class ChildCard extends RoutedCard {
  readonly up = new SrefStatusController(this, { state: '^' });

  override render(): TemplateResult {
    return html`<article>
      <h3>Child</h3>
      <a
        href=${srefHref('^')}
        class=${srefActiveClass({ state: '^', activeClasses: active })}
        aria-current=${srefAriaCurrent({
          state: '^',
          value: { exact: 'page', active: 'location' },
        })}
        >up</a
      >
      <a
        href=${srefHref('^.sibling')}
        class=${srefActiveClass({ state: '^.sibling', activeClasses: active })}
        aria-current=${srefAriaCurrent({ state: '^.sibling' })}
        >across</a
      >
      <a ${uiSref('^')}>go up</a>
      <output
        aria-label="parent status"
        aria-current=${this.up.ariaCurrent({ active: 'true' })}
        >${this.up.active ? 'parent active' : 'parent inactive'}</output
      >
    </article>`;
  }
}

/** `parent.sibling`: links across to the child. */
export class SiblingCard extends RoutedCard {
  override render(): TemplateResult {
    return html`<article>
      <h3>Sibling</h3>
      <a
        href=${srefHref('^.child')}
        class=${srefActiveClass({ state: '^.child', activeClasses: active })}
        aria-current=${srefAriaCurrent({ state: '^.child' })}
        >back to child</a
      >
      <a ${uiSref('^.child')}>go to child</a>
    </article>`;
  }
}

/** The shell: top-level links and the root view, in its own shadow root as hellosolarsystem lays it out. */
export class HydrateApp extends LitElement {
  override render(): TemplateResult {
    return html`<article>
      <nav aria-label="top">
        <a
          href=${srefHref('parent')}
          class=${srefActiveClass({ state: 'parent', activeClasses: active })}
          aria-current=${srefAriaCurrent({ state: 'parent' })}
          >parent</a
        >
      </nav>
      <ui-view>${uiViewSlot()}</ui-view>
    </article>`;
  }
}

for (const [tag, element] of [
  ['parent-card', ParentCard],
  ['child-card', ChildCard],
  ['sibling-card', SiblingCard],
  ['hydrate-app', HydrateApp],
] as const) {
  customElements.define(tag, element);
}

declare global {
  interface HTMLElementTagNameMap {
    'parent-card': ParentCard;
    'child-card': ChildCard;
    'sibling-card': SiblingCard;
    'hydrate-app': HydrateApp;
  }
}

const states: LitStateDeclaration[] = [
  { name: 'home', url: '/', component: () => html`<p>home</p>` },
  { name: 'parent', url: '/parent', component: ParentCard },
  { name: 'parent.child', url: '/child', component: ChildCard },
  { name: 'parent.sibling', url: '/sibling', component: SiblingCard },
];

/** A router serving the fixture's states. Both halves use the in-memory server location, so the client never moves the tester's own url. */
export const makeRouter = (): UIRouterLit => {
  const router = installServerLocation(new UIRouterLit(), {
    urlConfig: { strict: false },
  });

  for (const state of states) router.stateRegistry.register(state);

  return router;
};

/** The page both halves render. */
export const page = (router: UIRouterLit): TemplateResult =>
  html`<ui-router .uiRouter=${router}><hydrate-app></hydrate-app></ui-router>`;
