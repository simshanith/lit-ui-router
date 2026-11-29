import type { StateDeclaration, Transition } from '@uirouter/core';
import { describe, expect, it } from 'vitest';
import { createActor } from 'xstate';

import {
  checkoutData,
  type CheckoutEvent,
  createCheckoutMachine,
  routerImplementations,
} from './checkout.ts';
import { createParallelRouter } from './parallelRouter.ts';
import { projectParallel, type ParallelProjection } from './project.ts';

const address = { line1: '1 Market St', postcode: '94105' };

const toMethod: CheckoutEvent[] = [
  { type: 'CHECKOUT' },
  { type: 'SUBMIT', address },
];

const helpOpen: CheckoutEvent[] = [...toMethod, { type: 'TOGGLE_HELP' }];

async function routerAfter(
  events: CheckoutEvent[],
  projection: ParallelProjection = projectParallel(checkoutData),
) {
  const parallel = createParallelRouter(projection, routerImplementations());
  await parallel.start();

  for (const event of events) await parallel.send(event);

  return parallel;
}

function machineAfter(events: CheckoutEvent[]) {
  const actor = createActor(createCheckoutMachine()).start();

  for (const event of events) actor.send(event);
  const value: unknown = actor.getSnapshot().value;
  actor.stop();

  return value;
}

const names = (states: StateDeclaration[]) => states.map((s) => s.name);

describe('a parallel root in one router', () => {
  it('projects the other regions as dynamic params on the parallel state', () => {
    const { states } = projectParallel(checkoutData);
    const byName = Object.fromEntries(states.map((s) => [s.name, s]));

    expect(byName.checkout).toMatchObject({
      abstract: true,
      url: '?help',
      params: { help: { value: 'closed', dynamic: true, squash: true } },
    });
    expect(byName['checkout.flow.cart']).toMatchObject({ url: '/cart' });
    expect(byName['checkout.help.open']?.url).toBeUndefined();
  });

  it('starts every region in its initial state', async () => {
    const parallel = await routerAfter([]);

    expect(parallel.value()).toEqual({ flow: 'cart', help: 'closed' });
    expect(parallel.href()).toBe('/cart');
  });
});

describe('gap 1: one event is one transaction', () => {
  it('enters and exits nodes in both regions in one transition', async () => {
    const parallel = await routerAfter(helpOpen);
    const seen: Transition[] = [];
    parallel.router.transitionService.onSuccess({}, (t) => void seen.push(t));

    const { edges } = await parallel.send({ type: 'CANCEL' });

    expect(Object.keys(edges)).toEqual(['flow', 'help']);
    expect(seen).toHaveLength(1);
    expect(names(seen[0].exiting())).toEqual([
      'checkout.flow.shipping.method',
      'checkout.flow.shipping',
      'checkout.help.open.index',
      'checkout.help.open',
    ]);
    expect(names(seen[0].entering())).toEqual([
      'checkout.help.closed',
      'checkout.flow.cart',
    ]);
    expect(parallel.value()).toEqual({ flow: 'cart', help: 'closed' });
  });

  it('runs onEnter, onExit and onRetain hooks in the other region', async () => {
    const parallel = await routerAfter(toMethod);
    const calls: string[] = [];
    const { transitionService } = parallel.router;
    const inHelp = { entering: 'checkout.help.**' };

    transitionService.onEnter(
      inHelp,
      (_t, s) => void calls.push(`enter ${s.name}`),
    );
    transitionService.onExit(
      { exiting: 'checkout.help.**' },
      (_t, s) => void calls.push(`exit ${s.name}`),
    );
    transitionService.onRetain(
      { retained: 'checkout.help' },
      (_t, s) => void calls.push(`retain ${s.name}`),
    );

    await parallel.send({ type: 'TOGGLE_HELP' });

    expect(calls).toEqual([
      'exit checkout.help.closed',
      'retain checkout.help',
      'enter checkout.help.open',
      'enter checkout.help.open.index',
    ]);
  });

  it('commits neither region when a main-region hook rejects', async () => {
    const parallel = await routerAfter(helpOpen);
    parallel.router.transitionService.onStart(
      { to: 'checkout.flow.cart' },
      () => false,
    );

    const { edges } = await parallel.send({ type: 'CANCEL' });

    expect(edges).toEqual({});
    expect(parallel.value()).toEqual({
      flow: 'shipping.method',
      help: 'open.index',
    });
  });

  it('commits neither region when a carried-region hook rejects', async () => {
    const parallel = await routerAfter(helpOpen);
    parallel.router.transitionService.onEnter(
      { entering: 'checkout.help.closed' },
      () => false,
    );

    await parallel.send({ type: 'CANCEL' });

    expect(parallel.value()).toEqual({
      flow: 'shipping.method',
      help: 'open.index',
    });
    expect(parallel.href()).toBe('/shipping/method?help=open.index');
  });

  it('resolves a carried-region state on the spliced path', async () => {
    const projection = projectParallel(checkoutData);

    const states = projection.states.map((state) =>
      state.name === 'checkout.help.open'
        ? { ...state, resolve: [{ token: 'tips', resolveFn: () => 'tips' }] }
        : state,
    );

    const parallel = await routerAfter(toMethod, { ...projection, states });
    let tips: unknown;

    parallel.router.transitionService.onSuccess({}, (transition) => {
      tips = transition.injector('checkout.help.open').get('tips');
    });

    await parallel.send({ type: 'TOGGLE_HELP' });

    expect(tips).toBe('tips');
  });
});

describe('gap 2: guards read the configuration before the event', () => {
  it('keeps help on its index when SUBMIT moves flow into payment', async () => {
    const events: CheckoutEvent[] = [...helpOpen, { type: 'SUBMIT' }];
    const parallel = await routerAfter(events);

    expect(machineAfter(events)).toMatchObject({ help: { open: 'index' } });
    expect(parallel.value()).toEqual({
      flow: 'payment.card.details',
      help: 'open.index',
    });
  });

  it('moves help to paymentTips when SUBMIT leaves payment for review', async () => {
    const events: CheckoutEvent[] = [
      ...helpOpen,
      { type: 'SUBMIT' },
      { type: 'USE_WALLET' },
      { type: 'SUBMIT' },
    ];

    const parallel = await routerAfter(events);

    expect(machineAfter(events)).toMatchObject({
      help: { open: 'paymentTips' },
    });
    expect(parallel.value()).toEqual({
      flow: 'review',
      help: 'open.paymentTips',
    });
  });

  it('has no region order to depend on: a carried region with history has no projection', () => {
    expect(() => projectParallel(checkoutData, 'help')).toThrow(
      'history in carried region flow has no projection',
    );
  });
});

describe('gap 3: every region is in the URL', () => {
  it('writes the carried region into the query', async () => {
    const parallel = await routerAfter(helpOpen);

    expect(parallel.href()).toBe('/shipping/method?help=open.index');
  });

  it('restores the full configuration from a URL', async () => {
    const source = await routerAfter([...helpOpen, { type: 'SUBMIT' }]);

    const target = createParallelRouter(
      projectParallel(checkoutData),
      routerImplementations(),
    );

    await target.restore(source.href());

    expect(target.value()).toEqual(source.value());
    expect(target.href()).toBe('/payment/card/details?help=open.index');
  });

  it('rejects a URL naming no carried-region leaf', async () => {
    const parallel = createParallelRouter(
      projectParallel(checkoutData),
      routerImplementations(),
    );

    await expect(parallel.restore('/cart?help=open')).rejects.toBeDefined();
    expect(parallel.value()).toEqual({ flow: '', help: '' });
  });

  describe('back and forward', () => {
    async function withHistory() {
      const parallel = await routerAfter([]);
      const { urlService, globals } = parallel.router;
      const entries = [urlService.url()];

      for (const event of helpOpen) {
        await parallel.send(event);
        entries.push(urlService.url());
      }

      // a popstate: the location changes first, then the router syncs to it
      const visit = async (url: string) => {
        urlService.url(url);
        urlService.sync();
        await globals.transition?.promise.catch(() => undefined);
      };

      return { parallel, entries, visit };
    }

    it('restores the carried region on back and forward', async () => {
      const { parallel, entries, visit } = await withHistory();

      expect(entries).toEqual([
        '/cart',
        '/shipping/address',
        '/shipping/method',
        '/shipping/method?help=open.index',
      ]);

      await visit(entries[2]);
      expect(parallel.value()).toEqual({
        flow: 'shipping.method',
        help: 'closed',
      });

      await visit(entries[3]);
      expect(parallel.value()).toEqual({
        flow: 'shipping.method',
        help: 'open.index',
      });
    });

    it('moves both regions in one transition when a URL changes both', async () => {
      const { parallel, entries, visit } = await withHistory();

      await visit(entries[0]);

      expect(parallel.value()).toEqual({ flow: 'cart', help: 'closed' });
      expect(parallel.log.at(-1)?.edges).toEqual([
        'checkout.flow.shipping:CANCEL:0',
        'checkout.help.open:TOGGLE_HELP:0',
      ]);
    });

    it('rejects the whole URL when one region has no unguarded edge to it', async () => {
      const { parallel, visit } = await withHistory();
      await visit('/shipping/address?help=open.index');

      // address → method needs SUBMIT's payload; help's own edge does not save it
      await visit('/shipping/method');
      expect(parallel.value()).toEqual({
        flow: 'shipping.address',
        help: 'open.index',
      });
    });
  });
});

describe('what the plugin cannot change in core', () => {
  it('reports only the main region through is() and includes()', async () => {
    const parallel = await routerAfter(helpOpen);
    const $state = parallel.router.stateService;

    expect($state.includes('checkout.flow.shipping')).toBe(true);
    expect($state.includes('checkout.help.open')).toBe(false);
    expect(parallel.router.globals.current.name).toBe(
      'checkout.flow.shipping.method',
    );
  });
});
