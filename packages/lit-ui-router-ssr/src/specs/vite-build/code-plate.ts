import { html, LitElement } from 'lit';
import type { TemplateResult } from 'lit';
import { snippet } from 'virtual:highlighted-code';

/** A LitElement backed by a Vite virtual module, as in an SSG docs site. */
export class CodePlate extends LitElement {
  override render(): TemplateResult {
    return html`<pre><code>${snippet}</code></pre>`;
  }
}

customElements.define('code-plate', CodePlate);
