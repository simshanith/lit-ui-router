import { LitElement, html } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import type { Contact } from './interface.js';

@customElement('sample-contact-detail')
export class ContactDetail extends LitElement {
  @property({ attribute: false })
  contact!: Contact;

  createRenderRoot() {
    return this;
  }

  render() {
    const { contact } = this;

    return html`<div class="flex-h">
      <div class="details">
        <h2 class="h3">${contact.name.first + ' ' + contact.name.last}</h2>
        <div>
          <label>Company</label>
          <div>${contact.company}</div>
        </div>
        <div>
          <label>Age</label>
          <div>${contact.age}</div>
        </div>
        <div>
          <label>Phone</label>
          <div>${contact.phone}</div>
        </div>
        <div>
          <label>Email</label>
          <div>${contact.email}</div>
        </div>
        ${
          contact.address
            ? html`<div class="flex-h">
                <label>Address</label>
                <div>
                  ${contact.address.street}<br />
                  ${
                    contact.address.city +
                    ', ' +
                    contact.address.state +
                    ' ' +
                    contact.address.zip
                  }
                </div>
              </div>`
            : null
        }
      </div>

      <div class="flex nogrow">
        <!-- decorative: the heading above already carries the name -->
        <img src=${contact.picture} alt="" />
      </div>
    </div>`;
  }
}

export default ContactDetail;
