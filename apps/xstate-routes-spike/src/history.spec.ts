import { describe, expect, it } from 'vitest';
import { createActor } from 'xstate';

import {
  checkoutData,
  type CheckoutEvent,
  createCheckoutMachine,
  routerImplementations,
} from './checkout.ts';
import { createMachineRouter } from './machineRouter.ts';
import { project } from './project.ts';

const address = { line1: '1 Market St', postcode: '94105' };

const cardNumber = '4242424242424242';

const toReview: CheckoutEvent[] = [
  { type: 'CHECKOUT' },
  { type: 'SUBMIT', address },
  { type: 'SUBMIT' },
  { type: 'SUBMIT', cardNumber },
  { type: 'SUBMIT' },
];

/** Runs events through the router and through XState; returns both flow states. */
async function both(events: CheckoutEvent[]) {
  const flow = createMachineRouter(
    project(checkoutData, 'flow'),
    routerImplementations(),
  );

  await flow.start();
  const actor = createActor(createCheckoutMachine()).start();

  for (const event of events) {
    await flow.send(event);
    actor.send(event);
  }

  const value: unknown = actor.getSnapshot().value;
  actor.stop();

  return { router: flow.current(), machine: value };
}

describe('history states through DSR', () => {
  it('restores the deep history leaf with EDIT_PAYMENT', async () => {
    const result = await both([...toReview, { type: 'EDIT_PAYMENT' }]);

    expect(result.router).toBe('payment.card.verify');
    expect(result.machine).toMatchObject({
      flow: { payment: { card: 'verify' } },
    });
  });

  it('restores only the direct child with CHANGE_PAYMENT_METHOD', async () => {
    const result = await both([...toReview, { type: 'CHANGE_PAYMENT_METHOD' }]);

    expect(result.router).toBe('payment.card.details');
    expect(result.machine).toMatchObject({
      flow: { payment: { card: 'details' } },
    });
  });

  it('restores a wallet choice through shallow history', async () => {
    const result = await both([
      { type: 'CHECKOUT' },
      { type: 'SUBMIT', address },
      { type: 'SUBMIT' },
      { type: 'USE_WALLET' },
      { type: 'SUBMIT' },
      { type: 'CHANGE_PAYMENT_METHOD' },
    ]);

    expect(result.router).toBe('payment.wallet');
    expect(result.machine).toMatchObject({ flow: { payment: 'wallet' } });
  });

  it('enters the initial child when the target is the parent itself', async () => {
    const result = await both([
      ...toReview,
      { type: 'EDIT_PAYMENT' },
      { type: 'CANCEL' },
      { type: 'CHECKOUT' },
    ]);

    expect(result.router).toBe('shipping.address');
    expect(result.machine).toMatchObject({ flow: { shipping: 'address' } });
  });

  it('returns to the last shipping step with BACK from payment', async () => {
    const result = await both([
      { type: 'CHECKOUT' },
      { type: 'SUBMIT', address },
      { type: 'SUBMIT' },
      { type: 'BACK' },
    ]);

    expect(result.router).toBe('shipping.method');
    expect(result.machine).toMatchObject({ flow: { shipping: 'method' } });
  });

  it('falls back to the initial child before any visit', async () => {
    const flow = createMachineRouter(
      project(checkoutData, 'flow'),
      routerImplementations(),
    );

    await flow.router.stateService.go('review', undefined, {
      custom: { restore: true },
    });

    await flow.send({ type: 'EDIT_SHIPPING' });

    expect(flow.current()).toBe('shipping.address');
  });
});
