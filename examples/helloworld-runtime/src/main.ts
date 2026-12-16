import { html, LitElement, css } from 'lit';
import { customElement } from 'lit/decorators.js';
import { render } from 'lit';
import { pushStateLocationPlugin } from 'ui-router-runtime/location/push-state';
import { urlRulesPlugin } from 'ui-router-runtime/url-rules';
import {
  UIRouterLit,
  uiSref,
  uiSrefActive,
  type LitStateDeclaration,
  type UIRouterLitElement,
  type UiView,
} from 'lit-ui-router/runtime';

// The runtime entry declares no tag-map entries, so templates learn the elements here.
declare global {
  interface HTMLElementTagNameMap {
    'ui-router': UIRouterLitElement;
    'ui-view': UiView;
  }
}

@customElement('app-root')
export class AppRoot extends LitElement {
  static styles = css`
    nav a {
      padding: 8px 16px;
      text-decoration: none;
      color: inherit;
      border-radius: 4px;
    }
    @media (hover: hover) and (pointer: fine) {
      nav a:hover {
        background: light-dark(#f0f0f0, #2c2c2c);
      }
    }
    nav a[aria-current='page'] {
      background: light-dark(#1f1f1f, #ededed);
      color: light-dark(#fff, #111);
    }
  `;

  render() {
    return html`
      <nav aria-label="Hello World">
        <a ${uiSrefActive({})} ${uiSref('page', { page: 'hello' })}>Hello</a>
        <a ${uiSrefActive({})} ${uiSref('page', { page: 'about' })}>About</a>
      </nav>
      <ui-view></ui-view>
    `;
  }
}

// State definition
const PAGES = {
  hello: html`<h3>Hello World!</h3>`,
  about: html`<h3>About</h3>
    <p>This is a simple lit-ui-router application.</p>`,
};

// A query parameter keeps every router URL on the one path a static host serves.
const pageState: LitStateDeclaration = {
  name: 'page',
  url: '/?page',
  params: { page: { type: 'string', value: 'hello' } },
  component: ({ transition }) =>
    transition?.params().page === 'about' ? PAGES.about : PAGES.hello,
};

// Router setup
const router = new UIRouterLit();

// The runtime has no hash location yet; the push-state location reads <base href>.
router.plugin(pushStateLocationPlugin);

// Compiles state urls and syncs them with the location.
router.plugin(urlRulesPlugin);

router.stateRegistry.register(pageState);

// The runtime has no listen() yet, so back and forward sync by hand.
const urlService = router.urlService;

urlService?.onChange((event) => urlService.sync(event));

router.start();

// Render
render(
  html`
    <ui-router .uiRouter=${router}>
      <app-root></app-root>
    </ui-router>
  `,
  document.getElementById('root')!,
);
