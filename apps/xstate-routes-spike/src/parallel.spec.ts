import { describe, expect, it } from 'vitest';
import { createActor } from 'xstate';

import {
  checkoutData,
  type CheckoutEvent,
  createCheckoutMachine,
  routerImplementations,
} from './checkout.ts';
import { createComposite } from './composite.ts';

const address = { line1: '1 Market St', postcode: '94105' };

const toMethod: CheckoutEvent[] = [
  { type: 'CHECKOUT' },
  { type: 'SUBMIT', address },
];

async function compositeAfter(
  events: CheckoutEvent[],
  order?: readonly string[],
) {
  const composite = createComposite(
    checkoutData,
    routerImplementations(),
    order,
  );

  await composite.start();

  for (const event of events) await composite.send(event);

  return composite;
}

function machineAfter(events: CheckoutEvent[]) {
  const actor = createActor(createCheckoutMachine()).start();

  for (const event of events) actor.send(event);
  const value: unknown = actor.getSnapshot().value;
  actor.stop();

  return value;
}

describe('a parallel root as a composite of routers', () => {
  it('sends one event to every region', async () => {
    const composite = await compositeAfter([
      ...toMethod,
      { type: 'TOGGLE_HELP' },
    ]);

    expect(composite.value()).toEqual({
      flow: 'shipping.method',
      help: 'open.index',
    });

    const results = await composite.send({ type: 'CANCEL' });

    expect(results.flow?.edge?.id).toBe('shipping:CANCEL:0');
    expect(results.help?.edge?.id).toBe('open:CANCEL:0');
    expect(composite.value()).toEqual({ flow: 'cart', help: 'closed' });
  });

  it('leaves the other regions out of the main URL', async () => {
    const composite = await compositeAfter(toMethod);
    const flowUrl = composite.regions.flow.router.urlService;
    const before = flowUrl.url();

    await composite.send({ type: 'TOGGLE_HELP' });

    expect(flowUrl.url()).toBe(before);
    expect(composite.href()).toBe('/shipping/method?help=%2Fopen%2Findex');
  });

  it('restores every region from a serialised href', async () => {
    const source = await compositeAfter([...toMethod, { type: 'TOGGLE_HELP' }]);
    const target = createComposite(checkoutData, routerImplementations());

    await target.restore(source.href());

    expect(target.value()).toEqual(source.value());
  });

  // Findings: each test below pins a way the composite departs from XState.

  it('evaluates an in-guard after the other region already moved', async () => {
    const events: CheckoutEvent[] = [
      ...toMethod,
      { type: 'TOGGLE_HELP' },
      { type: 'SUBMIT' },
    ];

    const composite = await compositeAfter(events);

    // XState evaluates every region's guards against the pre-event snapshot
    expect(machineAfter(events)).toMatchObject({ help: { open: 'index' } });
    expect(composite.value()).toEqual({
      flow: 'payment.card.details',
      help: 'open.paymentTips',
    });
  });

  it('depends on region order where XState does not', async () => {
    const events: CheckoutEvent[] = [
      ...toMethod,
      { type: 'TOGGLE_HELP' },
      { type: 'SUBMIT' },
    ];

    const helpFirst = await compositeAfter(events, ['help', 'flow']);

    expect(helpFirst.value()).toEqual({
      flow: 'payment.card.details',
      help: 'open.index',
    });
  });

  it('commits one region when another rejects', async () => {
    const composite = await compositeAfter([
      ...toMethod,
      { type: 'TOGGLE_HELP' },
    ]);

    const flow = composite.regions.flow;
    // stands in for a failed resolve or a router-level hook in one region
    flow.router.transitionService.onStart({ to: 'cart' }, () => false);

    const results = await composite.send({ type: 'CANCEL' });

    expect(results.flow?.edge).toBeUndefined();
    expect(results.help?.edge?.id).toBe('open:CANCEL:0');
    expect(composite.value()).toEqual({
      flow: 'shipping.method',
      help: 'closed',
    });
  });

  it('cannot roll a region back along an undeclared edge', async () => {
    const composite = await compositeAfter([
      { type: 'CHECKOUT' },
      { type: 'SUBMIT', address },
      { type: 'TOGGLE_HELP' },
      { type: 'SUBMIT' },
    ]);

    const help = composite.regions.help;
    expect(help.current()).toBe('open.paymentTips');
    await help.send({ type: 'TOGGLE_HELP' });

    // compensation is a go() back to the old leaf, which no edge declares
    await expect(
      help.router.stateService.go('open.paymentTips'),
    ).rejects.toBeDefined();
    await help.router.stateService.go('open');
    expect(help.current()).toBe('open.index');
  });
});
