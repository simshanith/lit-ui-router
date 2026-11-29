import type { ActionName, GuardName } from './checkout.ts';
import type { MachineInput } from './schema.ts';

/** The checkout machine as data: JSON-safe, with guard and action names checked against the implementations. */
export const checkoutMachine = {
  id: 'checkout',
  type: 'parallel',
  states: {
    flow: {
      initial: 'cart',
      states: {
        cart: {
          on: {
            CHECKOUT: 'shipping',
          },
        },
        shipping: {
          initial: 'address',
          on: {
            CANCEL: 'cart',
          },
          states: {
            history: {
              type: 'history',
              history: 'shallow',
            },
            address: {
              on: {
                SUBMIT: {
                  target: 'method',
                  guard: 'addressComplete',
                  actions: 'saveAddress',
                },
                SKIP: {
                  target: 'method',
                  guard: 'hasSavedAddress',
                  actions: 'useSavedAddress',
                },
              },
            },
            method: {
              on: {
                BACK: 'address',
                SUBMIT: {
                  target: '#checkout.flow.payment',
                  actions: 'saveShippingMethod',
                },
              },
            },
          },
        },
        payment: {
          initial: 'card',
          on: {
            BACK: '#checkout.flow.shipping.history',
            CANCEL: 'cart',
          },
          states: {
            lastStep: {
              type: 'history',
              history: 'deep',
            },
            lastMethod: {
              type: 'history',
              history: 'shallow',
            },
            card: {
              initial: 'details',
              on: {
                USE_WALLET: 'wallet',
              },
              states: {
                details: {
                  on: {
                    SUBMIT: {
                      target: 'verify',
                      guard: 'cardNumberValid',
                    },
                  },
                },
                verify: {
                  on: {
                    SUBMIT: {
                      target: '#checkout.flow.review',
                      actions: 'authorizeCard',
                    },
                  },
                },
              },
            },
            wallet: {
              on: {
                USE_CARD: 'card',
                SUBMIT: {
                  target: '#checkout.flow.review',
                  actions: 'authorizeWallet',
                },
              },
            },
          },
        },
        review: {
          on: {
            EDIT_SHIPPING: '#checkout.flow.shipping.history',
            EDIT_PAYMENT: '#checkout.flow.payment.lastStep',
            CHANGE_PAYMENT_METHOD: '#checkout.flow.payment.lastMethod',
            PLACE_ORDER: {
              target: 'confirmation',
              actions: 'placeOrder',
            },
          },
        },
        confirmation: {},
      },
    },
    help: {
      initial: 'closed',
      states: {
        closed: {
          on: {
            TOGGLE_HELP: 'open',
          },
        },
        open: {
          initial: 'index',
          on: {
            TOGGLE_HELP: 'closed',
            CANCEL: 'closed',
          },
          states: {
            index: {
              on: {
                SUBMIT: {
                  target: 'paymentTips',
                  guard: 'inPayment',
                },
              },
            },
            paymentTips: {},
          },
        },
      },
    },
  },
} as const satisfies MachineInput<GuardName, ActionName>;
