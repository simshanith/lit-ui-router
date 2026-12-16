import { css, html, LitElement, nothing } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import {
  type UIRouterLit,
  type UIRouterLitElement,
  uiSref,
  uiSrefActive,
  type UiView,
  type UIViewInjectedProps,
} from 'lit-ui-router/runtime';

import { ALERTS, readLoadedStation, STATIONS } from './data.js';

const islandStyles = css`
  :host {
    display: block;
  }
  .island-frame {
    border: 1px solid light-dark(#d0d7de, #30363d);
    border-radius: 10px;
    padding: 16px 18px;
    background: light-dark(#ffffff, #161b22);
  }
  .kicker {
    font-size: 0.72rem;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: light-dark(#57606a, #8b949e);
    margin: 0 0 10px;
  }
`;

const viewLinkStyles = css`
  h2 {
    margin: 0 0 8px;
    font-size: 1.15rem;
  }
  p {
    margin: 0 0 12px;
    color: light-dark(#3b434b, #b1bac4);
  }
  .links {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 12px;
  }
  a {
    color: light-dark(#0969da, #58a6ff);
    text-decoration: none;
    padding: 4px 10px;
    border-radius: 6px;
    border: 1px solid light-dark(#d0d7de, #30363d);
    font-size: 0.875rem;
  }
  a:hover {
    border-color: light-dark(#0969da, #58a6ff);
  }
  a.active {
    background: light-dark(#ddf4ff, #1f334d);
    border-color: light-dark(#0969da, #58a6ff);
    font-weight: 600;
  }
  dl {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: 4px 14px;
    margin: 0 0 12px;
    font-size: 0.9rem;
  }
  dt {
    color: light-dark(#57606a, #8b949e);
  }
  dd {
    margin: 0;
  }
  ul {
    list-style: none;
    padding: 0;
    margin: 0 0 12px;
    display: grid;
    gap: 8px;
  }
  li {
    padding: 10px 12px;
    border-radius: 8px;
    border: 1px solid light-dark(#d0d7de, #30363d);
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
  }
  .severity {
    font-size: 0.75rem;
    font-weight: 600;
    text-transform: uppercase;
    color: light-dark(#9a6700, #e3b341);
    margin-right: 8px;
  }
`;

@customElement('overview-view')
export class OverviewViewElement extends LitElement {
  static styles = viewLinkStyles;

  render() {
    return html`
      <h2>Observatory Overview</h2>
      <p>
        This panel is a Lit <code>&lt;ui-view&gt;</code> mounted inside an
        <code>@effect/ui</code> shell via <code>Html.customElement</code>. Both
        frameworks share one <code>UIRouterLit</code> instance.
      </p>
      <p>
        Navigate from the <code>@effect/ui</code> command buttons above or from
        these Lit <code>uiSref</code> links below:
      </p>
      <div class="links">
        ${STATIONS.map(
          (station) => html`
            <a
              ${uiSrefActive({ activeClasses: ['active'] })}
              ${uiSref('station', { stationId: station.id })}
            >
              Inspect ${station.name}
            </a>
          `,
        )}
        <a ${uiSrefActive({ activeClasses: ['active'] })} ${uiSref('alerts')}>
          View Alerts
        </a>
      </div>
    `;
  }
}

@customElement('station-view')
export class StationViewElement extends LitElement {
  static styles = viewLinkStyles;

  @property({ attribute: false })
  uiViewProps?: UIViewInjectedProps;

  render() {
    const station = readLoadedStation(this.uiViewProps?.transition);

    if (!station) return nothing;

    return html`
      <h2>${station.name}</h2>
      <dl>
        <dt>Station ID</dt>
        <dd><code>${station.id}</code></dd>
        <dt>Sector</dt>
        <dd>${station.sector}</dd>
        <dt>Status</dt>
        <dd>${station.status}</dd>
      </dl>
      <p>${station.summary}</p>
      <div class="links">
        ${STATIONS.map(
          (other) => html`
            <a
              ${uiSrefActive({ activeClasses: ['active'] })}
              ${uiSref('station', { stationId: other.id })}
            >
              ${other.name}
            </a>
          `,
        )}
        <a ${uiSrefActive({ activeClasses: ['active'] })} ${uiSref('overview')}>
          Back to Overview
        </a>
      </div>
    `;
  }
}

@customElement('alerts-view')
export class AlertsViewElement extends LitElement {
  static styles = viewLinkStyles;

  render() {
    return html`
      <h2>Active Alerts</h2>
      <p>
        Clicking a <code>uiSref</code> link inside this Lit island triggers the
        shared router, which updates the <code>@effect/ui</code> shell through
        <code>routeRef</code> and <code>pendingRef</code>.
      </p>
      <ul>
        ${ALERTS.map(
          (alert) => html`
            <li>
              <span>
                <span class="severity">${alert.severity}</span>
                ${alert.text}
              </span>
              <a
                ${uiSrefActive({ activeClasses: ['active'] })}
                ${uiSref('station', { stationId: alert.stationId })}
              >
                Open station
              </a>
            </li>
          `,
        )}
      </ul>
      <div class="links">
        <a ${uiSrefActive({ activeClasses: ['active'] })} ${uiSref('overview')}>
          Back to Overview
        </a>
      </div>
    `;
  }
}

@customElement('lit-router-island')
export class LitRouterIslandElement extends LitElement {
  static styles = islandStyles;

  @property({ attribute: false })
  router?: UIRouterLit;

  render() {
    if (!this.router) return nothing;

    return html`
      <section class="island-frame" aria-label="Lit routed island">
        <p class="kicker">
          Lit island (Html.customElement &rarr; &lt;ui-router&gt; &rarr;
          &lt;ui-view&gt;)
        </p>
        <ui-router .uiRouter=${this.router}>
          <ui-view></ui-view>
        </ui-router>
      </section>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'alerts-view': AlertsViewElement;
    'lit-router-island': LitRouterIslandElement;
    'overview-view': OverviewViewElement;
    'station-view': StationViewElement;
    'ui-router': UIRouterLitElement;
    'ui-view': UiView;
  }
}
