import { describe, expect, it } from 'vitest';

import {
  checkoutData,
  routerImplementations,
  type ActionCall,
  type CheckoutEvent,
} from './checkout.ts';
import { createMachineRouter, type MachineRouter } from './machineRouter.ts';
import { project } from './project.ts';

const address = { line1: '1 Market St', postcode: '94105' };

async function flowAt(...events: CheckoutEvent[]) {
  const calls: ActionCall[] = [];

  const flow = createMachineRouter(
    project(checkoutData, 'flow'),
    routerImplementations(calls),
  );

  await flow.start();

  for (const event of events) await send(flow, event);

  return { flow, calls };
}

async function send(flow: MachineRouter<CheckoutEvent>, event: CheckoutEvent) {
  const result = await flow.send(event);

  if (!result.edge) throw new Error(`${event.type} did not commit`);

  return result;
}

describe('the machine data', () => {
  it('round-trips through JSON', () => {
    expect(JSON.parse(JSON.stringify(checkoutData))).toStrictEqual(
      checkoutData,
    );
  });

  it('projects compound states to parents and leaves to URLs', () => {
    const { states } = project(checkoutData, 'flow');
    const byName = Object.fromEntries(states.map((s) => [s.name, s]));

    expect(byName['payment.card']).toMatchObject({
      url: '/card',
      redirectTo: 'payment.card.details',
    });
    expect(byName['payment.card.verify']).toMatchObject({ url: '/verify' });
    expect(byName.shipping?.dsr).toMatchObject({
      default: 'shipping.address',
    });
    expect(Object.keys(byName)).not.toContain('shipping.history');
  });
});

describe('the edge hook', () => {
  it('starts in the initial state and follows declared edges', async () => {
    const { flow } = await flowAt({ type: 'CHECKOUT' });

    expect(flow.current()).toBe('shipping.address');
    expect(flow.router.urlService.url()).toBe('/shipping/address');
  });

  it('rejects a direct go() to an undeclared target', async () => {
    const { flow } = await flowAt({ type: 'CHECKOUT' });

    await expect(flow.router.stateService.go('review')).rejects.toMatchObject({
      type: 3,
    });
    expect(flow.current()).toBe('shipping.address');
  });

  it('rejects a direct go() along a guarded edge, which has no payload', async () => {
    const { flow } = await flowAt({ type: 'CHECKOUT' });

    await expect(
      flow.router.stateService.go('shipping.method'),
    ).rejects.toBeDefined();
    expect(flow.current()).toBe('shipping.address');
  });

  it('accepts a direct go() along an unguarded declared edge', async () => {
    const { flow } = await flowAt(
      { type: 'CHECKOUT' },
      { type: 'SUBMIT', address },
    );

    await flow.router.stateService.go('shipping.address');

    expect(flow.current()).toBe('shipping.address');
  });

  it('accepts a URL change only where a declared edge leads', async () => {
    const { flow } = await flowAt(
      { type: 'CHECKOUT' },
      { type: 'SUBMIT', address },
      { type: 'SUBMIT' },
    );

    const { urlService, globals } = flow.router;

    const syncTo = async (url: string) => {
      urlService.url(url);
      urlService.sync();
      await globals.transition?.promise.catch(() => undefined);
    };

    await syncTo('/review');
    expect(flow.current()).toBe('payment.card.details');
    // the rejected URL stays in the location; the router doesn't roll it back
    expect(urlService.url()).toBe('/review');

    await syncTo('/cart');
    expect(flow.current()).toBe('cart');
  });

  it('rejects a deep link unless it restores a snapshot', async () => {
    const flow = createMachineRouter(
      project(checkoutData, 'flow'),
      routerImplementations(),
    );

    await expect(flow.router.stateService.go('review')).rejects.toBeDefined();
    await flow.router.stateService.go('review', undefined, {
      custom: { restore: true },
    });
    expect(flow.current()).toBe('review');
  });
});

describe('send()', () => {
  it('tells SUBMIT from SKIP on the same from→to pair', async () => {
    const submitted = await flowAt(
      { type: 'CHECKOUT' },
      { type: 'SUBMIT', address },
    );

    const skipped = await flowAt(
      { type: 'CHECKOUT' },
      { type: 'SKIP', savedAddressId: 'home' },
    );

    expect(submitted.flow.current()).toBe('shipping.method');
    expect(skipped.flow.current()).toBe('shipping.method');
    expect(submitted.flow.log.at(-1)).toEqual({
      event: 'SUBMIT',
      edge: 'shipping.address:SUBMIT:0',
      to: 'shipping.method',
    });
    expect(skipped.flow.log.at(-1)).toEqual({
      event: 'SKIP',
      edge: 'shipping.address:SKIP:0',
      to: 'shipping.method',
    });
    expect(submitted.calls).toEqual([
      { action: 'saveAddress', event: 'SUBMIT' },
    ]);
    expect(skipped.calls).toEqual([
      { action: 'useSavedAddress', event: 'SKIP' },
    ]);
  });

  it('runs the named guard on the event payload', async () => {
    const { flow, calls } = await flowAt({ type: 'CHECKOUT' });

    expect((await flow.send({ type: 'SKIP' })).edge).toBeUndefined();
    expect(
      (await flow.send({ type: 'SUBMIT', address: { line1: '1 Market St' } }))
        .edge,
    ).toBeUndefined();
    expect(flow.current()).toBe('shipping.address');
    expect(calls).toEqual([]);
  });

  it('rejects a forged edge id that does not match the event', async () => {
    const { flow } = await flowAt({ type: 'CHECKOUT' });

    await expect(
      flow.router.stateService.go('shipping.method', undefined, {
        custom: {
          event: { type: 'SUBMIT', address },
          edge: 'shipping.address:SKIP:0',
        },
      }),
    ).rejects.toBeDefined();
  });

  it('fires an ancestor edge from a descendant', async () => {
    const { flow } = await flowAt(
      { type: 'CHECKOUT' },
      { type: 'SUBMIT', address },
      { type: 'SUBMIT' },
      { type: 'CANCEL' },
    );

    expect(flow.current()).toBe('cart');
    expect(flow.log.at(-1)?.edge).toBe('payment:CANCEL:0');
  });
});
