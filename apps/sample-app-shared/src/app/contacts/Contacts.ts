import { LitElement, html } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import type { UIViewInjectedProps } from 'lit-ui-router';

import './ContactList.js';
import type { Contact } from './interface.js';

export interface ContactsResolves {
  contacts: Contact[];
}

@customElement('sample-contacts')
export class Contacts extends LitElement {
  createRenderRoot() {
    return this;
  }

  /** @public — router-assigned; the `_` prefix is convention, not privacy. */
  @property({ attribute: false })
  uiViewProps!: UIViewInjectedProps<ContactsResolves>;

  constructor(uiViewProps: UIViewInjectedProps<ContactsResolves>) {
    super();
    this.uiViewProps = uiViewProps;
  }

  get contacts() {
    return [...(this.uiViewProps?.resolves?.contacts ?? [])];
  }

  render() {
    return html`<div class="my-contacts flex-h">
      <h1 class="sr-only" tabindex="-1">Contacts</h1>
      <sample-contact-list
        .contacts=${this.contacts}
        class="flex nogrow"
      ></sample-contact-list>
      <ui-view>
        <h2 class="h4" style="margin: 1em 2em">Select a contact</h2>
      </ui-view>
    </div>`;
  }
}

export default Contacts;
