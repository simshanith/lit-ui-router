import * as v from 'valibot';
import { setup, stateIn } from 'xstate';

import { checkoutMachine } from './checkout.machine.ts';
import { within, type Guard, type Implementations } from './machineRouter.ts';
import { machineSchema } from './schema.ts';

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

export const guardNames = [
  'addressComplete',
  'hasSavedAddress',
  'cardNumberValid',
  'inPayment',
] as const;

export const actionNames = [
  'saveAddress',
  'useSavedAddress',
  'saveShippingMethod',
  'authorizeCard',
  'authorizeWallet',
  'placeOrder',
] as const;

export type GuardName = (typeof guardNames)[number];

export type ActionName = (typeof actionNames)[number];

/** Checkout machine data, its names limited to the implementations below. */
export const checkoutSchema = machineSchema({
  guards: guardNames,
  actions: actionNames,
});

export type CheckoutData = v.InferOutput<typeof checkoutSchema>;

/** The hand-written machine, parsed: the projection takes only validated data. */
export const checkoutData: CheckoutData = v.parse(
  checkoutSchema,
  checkoutMachine,
);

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

  const guards = {
    ...payloadGuards,
    inPayment: (_event, { value }) => within(value.flow ?? '', 'payment'),
  } satisfies Record<GuardName, Guard<CheckoutEvent>>;

  return {
    guards,
    actions: Object.fromEntries(
      actionNames.map((name) => [name, record(name)]),
    ),
  };
}

const noop = () => {};

const checkoutSetup = setup({
  // SAFETY: XState's type-only slot; the value is never read
  types: { events: {} as CheckoutEvent },
  guards: {
    addressComplete: ({ event }) => payloadGuards.addressComplete(event),
    hasSavedAddress: ({ event }) => payloadGuards.hasSavedAddress(event),
    cardNumberValid: ({ event }) => payloadGuards.cardNumberValid(event),
    inPayment: stateIn('#checkout.flow.payment'),
  },
  actions: {
    saveAddress: noop,
    useSavedAddress: noop,
    saveShippingMethod: noop,
    authorizeCard: noop,
    authorizeWallet: noop,
    placeOrder: noop,
  },
});

/** The same data as an XState machine; only implementations are code. */
export const createCheckoutMachine = () =>
  checkoutSetup.createMachine(checkoutMachine);

/** A machine from parsed data, as an agent would hand it over in JSON. */
export const machineFromData = (data: CheckoutData) =>
  checkoutSetup.createMachine(data);
