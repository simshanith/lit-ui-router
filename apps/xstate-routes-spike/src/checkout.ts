import { setup, stateIn } from 'xstate';

import data from './checkout.machine.json' with { type: 'json' };
import type { Implementations } from './machineRouter.ts';
import type { MachineData } from './project.ts';

// SAFETY: JSON widens the `type` and `history` literals; the file is the machine config
export const checkoutData = data as MachineData;

export interface Address {
  line1?: string;
  postcode?: string;
}

export type CheckoutEvent =
  | { type: 'SUBMIT'; address?: Address; cardNumber?: string }
  | { type: 'SKIP'; savedAddressId?: string }
  | {
      type:
        | 'CHECKOUT'
        | 'BACK'
        | 'CANCEL'
        | 'USE_WALLET'
        | 'USE_CARD'
        | 'EDIT_SHIPPING'
        | 'EDIT_PAYMENT'
        | 'CHANGE_PAYMENT_METHOD'
        | 'PLACE_ORDER'
        | 'TOGGLE_HELP';
    };

/** Guards that read only the event payload, so XState and the router share them. */
export const payloadGuards = {
  addressComplete: (event: CheckoutEvent) =>
    event.type === 'SUBMIT' &&
    Boolean(event.address?.line1 && event.address.postcode),
  hasSavedAddress: (event: CheckoutEvent) =>
    event.type === 'SKIP' && Boolean(event.savedAddressId),
  cardNumberValid: (event: CheckoutEvent) =>
    event.type === 'SUBMIT' && /^\d{16}$/.test(event.cardNumber ?? ''),
};

export const actionNames = [
  'saveAddress',
  'useSavedAddress',
  'saveShippingMethod',
  'authorizeCard',
  'authorizeWallet',
  'placeOrder',
] as const;

export interface ActionCall {
  action: string;
  event: string;
}

/** Router implementations; `calls` records each action with the event that ran it. */
export function routerImplementations(
  calls: ActionCall[] = [],
): Implementations<CheckoutEvent> {
  const record = (action: string) => (event: CheckoutEvent) => {
    calls.push({ action, event: event.type });
  };

  return {
    guards: {
      ...payloadGuards,
      // XState reads `in` from one snapshot; here it reads another live router
      inPayment: (_event, { regions }) =>
        regions.flow?.stateService.includes('payment') ?? false,
    },
    actions: Object.fromEntries(
      actionNames.map((name) => [name, record(name)]),
    ),
  };
}

/** The same data as an XState machine; only implementations are code. */
export function createCheckoutMachine(config: MachineData = checkoutData) {
  const machine = setup({
    // SAFETY: XState's type-only slot; the value is never read
    types: { events: {} as CheckoutEvent },
    guards: {
      addressComplete: ({ event }) => payloadGuards.addressComplete(event),
      hasSavedAddress: ({ event }) => payloadGuards.hasSavedAddress(event),
      cardNumberValid: ({ event }) => payloadGuards.cardNumberValid(event),
      inPayment: stateIn('#checkout.flow.payment'),
    },
    actions: Object.fromEntries(actionNames.map((name) => [name, () => {}])),
  });

  // SAFETY: setup() types the config against the implementation names, which JSON can't carry
  return machine.createMachine(config as never);
}
