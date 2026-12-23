// oxlint jsPlugins fixture for the four silent-failure rules: one offender per
// rule, followed by the corrected / exempt forms that must stay quiet.
import { html, LitElement } from 'lit';
import { srefHref, uiSref } from 'lit-ui-router';

export const badRouter = (router) =>
  html`<ui-router .router=${router}><ui-view></ui-view></ui-router>`;
export const goodRouter = (router) =>
  html`<ui-router .uiRouter=${router}><ui-view></ui-view></ui-router>`;

export const badDuplicate = html`<a href=${srefHref('home')} ${uiSref('home')}
  >Home</a
>`;
export const goodSrefHref = html`<a href=${srefHref('home')}>Home</a>`;
export const goodUiSref = html`<a ${uiSref('home')}>Home</a>`;

export const badInternalHref = html`<a href="/users">Users</a>`;
export const goodExternalHref = html`<a href="https://example.com"
  >External</a
>`;
export const goodCrossAppHref = html`<a href="/releases/" target="_self"
  >Releases</a
>`;
export const goodClickHref = (onClick) =>
  html`<a href="/users" @click=${onClick}>Users</a>`;

export class BadProfile extends LitElement {
  uiViewProps;

  render() {
    return html`${this.transition?.params().id}`;
  }
}

export class GoodProfile extends LitElement {
  uiViewProps;

  render() {
    return html`${this.uiViewProps?.transition?.params().id}`;
  }
}

export class WritingProfile extends LitElement {
  uiViewProps;

  uiOnParamsChanged(params, transition) {
    ({ transition: this.transition } = { transition });
  }

  render() {
    return html`${this.transition?.params().id}`;
  }
}

export class MixedProfile extends WithTransition(LitElement) {
  uiViewProps;

  render() {
    return html`${this.transition?.params().id}`;
  }
}
