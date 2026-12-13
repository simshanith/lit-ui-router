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

const leaves = ['a', 'b'] as const;

/** Each leaf's link, by its text. */
const links = (container: HTMLElement): HTMLElement[] =>
  leaves.map((leaf) => getByText(container, `Leaf ${leaf}`));

/** Serves the document drawn for `drawn`, then boots a client at `booted`; returns the links served and the links standing after. */
const bootElsewhere = async (
  drawn: string,
  booted: string,
): Promise<{ served: HTMLElement[]; live: HTMLElement[] }> => {
  // bootstrap() warns that the document was drawn for another state
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  const server = makeNavRouter();
  await settle(server, drawn);

  const { container } = serve(
    renderPage(rootTemplate(server), server, new EventTarget(), lightRenderers),
  );

  const served = links(container);

  expect(served.map((link) => link.getAttribute('aria-current'))).toEqual(
    leaves.map((leaf) => (drawn === `/nav/${leaf}` ? 'page' : null)),
  );

  const client = makeNavRouter();
  client.urlService.url(booted);
  await bootstrap(client, container, rootTemplate(client));
  await drain(container);

  return { served, live: links(container) };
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
      const { served, live } = await bootElsewhere(drawn, booted);

      live.forEach((link, i) => {
        const current = booted === `/nav/${leaves[i]}`;

        // the layout was adopted, so the served links are the ones that stand
        expect(link).toBe(served[i]);
        expect(link.classList.contains('active')).toBe(current);
        expect(link.getAttribute('aria-current')).toBe(current ? 'page' : null);
      });
    },
  );
});
