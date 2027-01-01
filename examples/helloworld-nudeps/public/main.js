import { html, LitElement, css, render } from 'lit';
import { hashLocationPlugin } from 'ui-router-runtime/location/hash';
import { tracePlugin } from 'ui-router-runtime/trace';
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
      <nav aria-label="Hello World (nudeps)">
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
        This page loads as written: npm packages served by
        <a href="https://nudeps.dev" target="_blank" rel="noopener">nudeps</a>,
        no build step.
      </p>`,
};

// Router setup
const router = new UIRouterLit();

router.plugin(hashLocationPlugin);

// Compiles state urls and syncs them with the location.
router.plugin(urlRulesPlugin);

// Logs each transition to the console.
router.plugin(tracePlugin).trace.enable('TRANSITION');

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
