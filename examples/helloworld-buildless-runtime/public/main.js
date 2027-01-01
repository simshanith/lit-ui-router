import { html, LitElement, css, render } from 'lit';
import { hashHistoryLocationPlugin } from 'ui-router-runtime/location/hash-history';
import { hashNavigationLocationPlugin } from 'ui-router-runtime/location/hash-navigation';
import { urlRulesPlugin } from 'ui-router-runtime/url-rules';
import { UIRouterLit, uiSref, uiSrefActive } from 'lit-ui-router/runtime';

class AppRoot extends LitElement {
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
      <nav aria-label="Hello World (No Build, Runtime)">
        <a ${uiSrefActive({})} ${uiSref('hello')}>Hello</a>
        <a ${uiSrefActive({})} ${uiSref('about')}>About</a>
      </nav>
      <ui-view></ui-view>
    `;
  }
}

customElements.define('app-root', AppRoot);

// State definitions
const helloState = {
  name: 'hello',
  url: '/hello',
  component: () => html`<h3>Hello World!</h3>`,
};

const aboutState = {
  name: 'about',
  url: '/about',
  component: () =>
    html`<h3>About</h3>
      <p>
        The router's published files load as they are, with no build step.
      </p>`,
};

// Router setup
const router = new UIRouterLit();

// Hash urls on the Navigation API, or on the History API where it is missing.
router.plugin(hashNavigationLocationPlugin, {
  fallback: hashHistoryLocationPlugin,
});

// Compiles state urls and syncs them with the location.
router.plugin(urlRulesPlugin);

router.stateRegistry.register(helloState);

router.stateRegistry.register(aboutState);

router.urlService?.rules?.initial({ state: 'hello' });

router.start();

// Render
render(
  html`
    <ui-router .uiRouter=${router}>
      <app-root></app-root>
    </ui-router>
  `,
  document.getElementById('root') ?? document.body,
);
