// The panel in page flow at each size tier, on a one-state tour router and the galaxy router, and replaying a session.
import { html, LitElement, render, type PropertyDeclarations } from 'lit';
import {
  memoryLocationPlugin,
  servicesPlugin,
  UIRouter,
  type Transition,
} from '@uirouter/core';
import { UIRouterLit, type LitStateDeclaration } from 'lit-ui-router';

import { UIRouterDevtools } from '../src/define.ts';
import { litViewLocator } from '../src/lit-ui-router.ts';
import { demoStates, delay } from './states.ts';
import { demoSequence, goQuietly } from './sequence.ts';

const CARDS = ['states', 'views', 'resolves', 'states', 'views'];

class CardPage extends LitElement {
  static properties: PropertyDeclarations = {
    $transition$: { attribute: false },
  };

  declare $transition$: Transition | undefined;

  render() {
    return html`<p>
      Card <strong>${this.$transition$?.params().cardId}</strong>
    </p>`;
  }
}

customElements.define('card-page', CardPage);

// The features tour in small: one state, re-entered by a change of its param.
const tour = new UIRouterLit();

tour.plugin(memoryLocationPlugin);

const card: LitStateDeclaration = {
  name: 'card',
  url: '/:cardId',
  component: CardPage,
  resolve: [{ token: 'card', resolveFn: () => delay(120, null) }],
};

tour.stateRegistry.register(card);

tour.urlService.rules.initial({ state: 'card', params: { cardId: 'states' } });

render(
  html`<ui-router .uiRouter=${tour}><ui-view></ui-view></ui-router>`,
  document.querySelector<HTMLElement>('#stage')!,
);

const galaxy = new UIRouter();

galaxy.plugin(servicesPlugin);

galaxy.plugin(memoryLocationPlugin);

demoStates().forEach((state) => galaxy.stateRegistry.register(state));

galaxy.urlService.rules.initial({ state: 'galaxy.stars' });

const panels = [...document.querySelectorAll('ui-router-devtools')];

for (const panel of panels) {
  const name = panel.dataset.router;

  if (name !== 'tour' && name !== 'galaxy') continue;

  panel.timeResolves = true;
  panel.router = name === 'tour' ? tour : galaxy;

  if (name === 'tour') panel.viewLocator = litViewLocator(tour);
}

tour.start();

galaxy.urlService.listen();

galaxy.urlService.sync();

const cycle = async () => {
  for (const cardId of CARDS) {
    await delay(250, null);
    await goQuietly(tour, 'card', { cardId });
  }
};

await Promise.all([cycle(), delay(300, null).then(() => demoSequence(galaxy))]);

const [first] = panels;

for (const panel of panels)
  if (panel.dataset.select === 'last') panel.selection = { tx: CARDS.length };

const session = first?.session();

const player = document.querySelector('#player');

if (session && player instanceof UIRouterDevtools)
  void player.play(session, { loop: true });

document.documentElement.dataset.demo = 'done';
