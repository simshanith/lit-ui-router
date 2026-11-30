import { toJsonSchema } from '@valibot/to-json-schema';
import { Ajv } from 'ajv';
import * as v from 'valibot';
import { describe, expect, expectTypeOf, it } from 'vitest';
import { createActor } from 'xstate';
import { getShortestPaths } from '@xstate/graph';

import { checkoutMachine } from './checkout.machine.ts';
import {
  type ActionName,
  checkoutSchema,
  createCheckoutMachine,
  type GuardName,
} from './checkout.ts';
import { jsonSchemaGaps, type MachineInput } from './schema.ts';

const jsonSchema = toJsonSchema(checkoutSchema, {
  ignoreActions: jsonSchemaGaps,
});

const validate = new Ajv({ strict: true }).compile(jsonSchema);

/** What an agent hands over: any JSON value, unvalidated. */
type Json = string | number | boolean | null | Json[] | { [key: string]: Json };

const asJson = (): Json => JSON.parse(JSON.stringify(checkoutMachine));

/** The checkout machine as JSON with one value replaced; `undefined` deletes it. */
function edit(path: string, value: Json | undefined): Json {
  const keys = path.split('.');
  const copy = JSON.parse(JSON.stringify(checkoutMachine));
  let node = copy;

  for (const key of keys.slice(0, -1)) node = node[key];
  node[keys[keys.length - 1]] = value;

  return JSON.parse(JSON.stringify(copy));
}

const messages = (input: Json) => {
  const result = v.safeParse(checkoutSchema, input);

  return result.success ? [] : result.issues.map((issue) => issue.message);
};

const help = 'states.help.states';

const flow = 'states.flow.states';

describe('the machine schema', () => {
  it('accepts the checkout machine, as TS and as JSON', () => {
    expect(messages(checkoutMachine)).toEqual([]);
    expect(messages(asJson())).toEqual([]);
  });

  it('validates the JSON against the generated JSON Schema too', () => {
    expect(validate(asJson()), JSON.stringify(validate.errors)).toBe(true);
  });

  it('leaves exactly the checks and the brand out of the JSON Schema', () => {
    for (const gap of jsonSchemaGaps) {
      expect(() =>
        toJsonSchema(checkoutSchema, {
          ignoreActions: jsonSchemaGaps.filter((other) => other !== gap),
        }),
      ).toThrow(`"${gap}"`);
    }
  });

  it('lists the implementation names as enums in the JSON Schema', () => {
    const schema = JSON.stringify(jsonSchema);

    expect(schema).toContain(
      JSON.stringify([
        'addressComplete',
        'hasSavedAddress',
        'cardNumberValid',
        'inPayment',
      ]),
    );
    expect(schema).toContain('"saveAddress"');
  });

  // shapes outside the projection's subset, which both schemas reject
  it.each([
    ['an unknown guard', `${help}.open.states.index.on.SUBMIT.guard`, 'nope'],
    ['an unknown action', `${flow}.review.on.PLACE_ORDER.actions`, ['nope']],
    [
      'a targetless transition',
      `${flow}.review.on.PLACE_ORDER.target`,
      undefined,
    ],
    [
      'a nested parallel state',
      `${help}.open`,
      { type: 'parallel', states: { a: { initial: 'b', states: { b: {} } } } },
    ],
    ['a final state', `${flow}.confirmation`, { type: 'final' }],
    [
      'an unknown history mode',
      `${flow}.shipping.states.history.history`,
      'all',
    ],
    [
      'a history default target',
      `${flow}.shipping.states.history.target`,
      'address',
    ],
    ['`on` at the root', 'on', { RESET: '.flow' }],
    [
      'a compound state without `initial`',
      `${flow}.shipping.initial`,
      undefined,
    ],
    ['a dotted machine id', 'id', 'check.out'],
    ['an unknown key', `${flow}.cart.entry`, 'saveAddress'],
  ])('rejects %s', (_name, path, value) => {
    const input = edit(path, value);

    expect(messages(input)).not.toEqual([]);
    expect(validate(input)).toBe(false);
  });

  // projection limits that need the whole machine, which JSON Schema can't state
  it.each([
    [
      'an initial that names a history state',
      `${flow}.shipping.initial`,
      'history',
      '`initial` must name a child state that is not history',
    ],
    [
      'an initial that names no child',
      `${flow}.payment.initial`,
      'paypal',
      '`initial` must name a child state that is not history',
    ],
    [
      'a target that names no state',
      `${flow}.cart.on.CHECKOUT`,
      'shiping',
      'flow.cart CHECKOUT → shiping: no such state',
    ],
    [
      'another machine’s id',
      `${flow}.review.on.EDIT_SHIPPING`,
      '#cart.flow.shipping',
      'flow.review EDIT_SHIPPING → #cart.flow.shipping: only #checkout ids are projected',
    ],
    [
      'a target in another region',
      `${help}.closed.on.TOGGLE_HELP`,
      '#checkout.flow.cart',
      'help.closed TOGGLE_HELP → #checkout.flow.cart: leaves region help',
    ],
    [
      'history in a second region',
      `${help}.open.states.last`,
      { type: 'history' },
      'history in regions flow, help: only the main region can hold history',
    ],
  ])(
    'rejects %s, which only valibot catches',
    (_name, path, value, message) => {
      const input = edit(path, value);

      expect(messages(input)).toContain(message);
      expect(validate(input)).toBe(true);
    },
  );
});

describe('the hand-written machine', () => {
  it('checks guard and action names against the implementations', () => {
    const bad = {
      id: 'bad',
      initial: 'a',
      states: {
        a: {
          // @ts-expect-error not an implemented guard
          on: { GO: { target: 'a', guard: 'nope', actions: 'placeOrder' } },
        },
      },
    } as const satisfies MachineInput<GuardName, ActionName>;

    expect(messages(bad)).not.toEqual([]);
  });

  it('types snapshot values and graph states from the config', () => {
    const actor = createActor(createCheckoutMachine()).start();

    expect(actor.getSnapshot().matches({ flow: 'cart' })).toBe(true);
    // @ts-expect-error no such flow state
    expect(actor.getSnapshot().matches({ flow: 'nowhere' })).toBe(false);

    const [path] = getShortestPaths(createCheckoutMachine(), {
      events: [{ type: 'CHECKOUT' }],
    });

    expectTypeOf(path.state.value.help).toEqualTypeOf<
      'closed' | { open: 'index' | 'paymentTips' }
    >();
    actor.stop();
  });
});
