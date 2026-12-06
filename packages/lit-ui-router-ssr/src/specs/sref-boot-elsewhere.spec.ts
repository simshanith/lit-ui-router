import { getByText } from '@testing-library/dom';
import { html, LitElement } from 'lit';
import type { TemplateResult } from 'lit';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  srefActiveClass,
  srefAriaCurrent,
  UIRouterLit,
} from 'lit-ui-router/pure';
import type {
  LitStateDeclaration,
  UIViewInjectedProps,
} from 'lit-ui-router/pure';
import { installServerLocation } from 'ui-router-server/location';
import { settle } from 'ui-router-server/ssr';

import '../register.js';
import { bootstrap } from '../client.js';
import { renderPage } from '../render.js';
import { LightDomHydrating, lightRenderers } from './light-dom-api.js';
import { rootTemplate } from './fixture.js';
import { drain, serve } from './round-trip.js';

/** A parent layout linking to both children, adopted whichever child the client boots into. */
class BootNavCard extends LightDomHydrating(LitElement) {
  uiViewProps?: UIViewInjectedProps;

  constructor(props?: UIViewInjectedProps) {
    super();
    this.uiViewProps = props;
  }

  override render(): TemplateResult {
    return html`${['a', 'b'].map(
      (leaf) =>
        html`<a
          class=${srefActiveClass({
            state: `nav.${leaf}`,
            activeClasses: ['active'],
          })}
          aria-current=${srefAriaCurrent({ state: `nav.${leaf}` })}
          >Leaf ${leaf}</a
        >`,
    )}`;
  }
}

customElements.define('boot-nav-card', BootNavCard);

const makeNavRouter = (): UIRouterLit => {
  const router = installServerLocation(new UIRouterLit(), {
    urlConfig: { strict: false },
  });

  const states: LitStateDeclaration[] = [
    { name: 'nav', url: '/nav', component: BootNavCard },
    { name: 'nav.a', url: '/a' },
    { name: 'nav.b', url: '/b' },
  ];

  for (const state of states) router.stateRegistry.register(state);

  return router;
};

/** Serves the document drawn for `drawn`, then boots a client at `booted`. */
const bootElsewhere = async (
  drawn: string,
  booted: string,
): Promise<HTMLElement> => {
  // bootstrap() warns that the document was drawn for another state
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  const server = makeNavRouter();
  await settle(server, drawn);

  const { container } = serve(
    renderPage(rootTemplate(server), server, new EventTarget(), lightRenderers),
  );

  expect(getByText(container, 'Leaf a').getAttribute('aria-current')).toBe(
    drawn === '/nav/a' ? 'page' : null,
  );

  const client = makeNavRouter();
  client.urlService.url(booted);
  await bootstrap(client, container, rootTemplate(client));
  await drain(container);

  return container;
};

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

describe('a served sref status in a layout the client boots past', () => {
  it.each([
    ['/nav/a', '/nav/b'],
    ['/nav/b', '/nav/a'],
  ])(
    'drawn for %s, booted into %s: writes the live status over the served one',
    async (drawn, booted) => {
      const container = await bootElsewhere(drawn, booted);

      for (const leaf of ['a', 'b']) {
        const link = getByText(container, `Leaf ${leaf}`);
        const live = booted === `/nav/${leaf}`;

        expect(link.classList.contains('active')).toBe(live);
        expect(link.getAttribute('aria-current')).toBe(live ? 'page' : null);
      }
    },
  );
});
