import { html, LitElement } from 'lit';
import { styleMap } from 'lit/directives/style-map.js';
import { customElement, property } from 'lit/decorators.js';
import {
  TransitionController,
  UIViewInjectedProps,
  RoutedLitElement,
} from 'lit-ui-router';
import type { TypedStateService } from 'ui-router-registry';

import AuthService from '../global/authService.js';
import './NavHeader.js';

@customElement('sample-app')
export class App extends LitElement {
  createRenderRoot() {
    return this;
  }

  static sticky = true;

  /** @public — router-assigned; the `_` prefix is convention, not privacy. */
  @property({ attribute: false })
  uiViewProps!: UIViewInjectedProps;

  constructor(props: UIViewInjectedProps) {
    super();
    this.uiViewProps = props;
  }

  // Re-renders this component after every successful transition, keeping the
  // named ui-view visibility (displayActive) in sync with the active state.
  transitions = new TransitionController(this);

  get stateService(): TypedStateService {
    // SAFETY: in sample-app-lit-runtime the runtime's StateService differs from the registry's only in members App doesn't read (#2843)
    // oxlint-disable-next-line typescript/no-unnecessary-type-assertion -- unnecessary on @uirouter/core, needed on the runtime
    return this.uiViewProps.router.stateService as TypedStateService;
  }

  isActive(glob: string) {
    return this.transitions.includes(glob);
  }

  handleLogout = () => {
    AuthService.logout();
    void this.stateService.go('welcome', {}, { reload: true });
  };

  displayActive(glob: string) {
    return styleMap({
      display: this.isActive(glob) ? 'block' : 'none',
    });
  }

  render() {
    return html`
      <div>
        <div class="navheader">
          <sample-nav-header @logout=${this.handleLogout}></sample-nav-header>
        </div>
        <main>
          <ui-view></ui-view>
          <ui-view
            name="mymessages"
            style=${this.displayActive('mymessages.**')}
          ></ui-view>
          <ui-view
            name="contacts"
            style=${this.displayActive('contacts.**')}
          ></ui-view>
        </main>
      </div>
    `;
  }
}

export default App satisfies RoutedLitElement;
