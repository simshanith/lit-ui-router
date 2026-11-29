import { getShortestPaths } from '@xstate/graph';
import { describe, expect, it } from 'vitest';
import {
  transition,
  type EventFromLogic,
  type SnapshotFrom,
  type StateValue,
} from 'xstate';

import {
  checkoutData,
  type CheckoutEvent,
  createCheckoutMachine,
  routerImplementations,
} from './checkout.ts';
import { createComposite, type Composite } from './composite.ts';

const address = { line1: '1 Market St', postcode: '94105' };

const flowEvents: CheckoutEvent[] = [
  { type: 'CHECKOUT' },
  { type: 'SUBMIT' },
  { type: 'SUBMIT', address },
  { type: 'SUBMIT', cardNumber: '4242424242424242' },
  { type: 'SKIP' },
  { type: 'SKIP', savedAddressId: 'home' },
  { type: 'BACK' },
  { type: 'CANCEL' },
  { type: 'USE_WALLET' },
  { type: 'USE_CARD' },
  { type: 'EDIT_SHIPPING' },
  { type: 'EDIT_PAYMENT' },
  { type: 'CHANGE_PAYMENT_METHOD' },
  { type: 'PLACE_ORDER' },
];

const machine = createCheckoutMachine();

type CheckoutSnapshot = SnapshotFrom<typeof machine>;

const isCheckoutEvent = (
  event: EventFromLogic<typeof machine>,
): event is CheckoutEvent => !event.type.startsWith('xstate.');

// history changes what an event does, so it is part of a state's identity
const serializeState = (snapshot: CheckoutSnapshot) =>
  JSON.stringify([
    snapshot.value,
    Object.entries(snapshot.historyValue)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([id, nodes]) => [id, nodes.map((node) => node.id)]),
  ]);

/** A region's value as a router state name: `{ shipping: 'address' }` → `shipping.address`. */
function leaf(value: StateValue): string {
  // oxlint-disable-next-line anti-slop/no-runtime-typeof -- XState's own StateValue union: a leaf key or a nested object
  if (typeof value === 'string') return value;
  const [key, child] = Object.entries(value)[0];

  return child ? `${key}.${leaf(child)}` : key;
}

const regionsOf = (snapshot: CheckoutSnapshot) =>
  Object.fromEntries(
    // SAFETY: a parallel root's value is an object keyed by region
    Object.entries(snapshot.value as Record<string, StateValue>).map(
      ([region, value]) => [region, leaf(value)],
    ),
  );

interface Mismatch {
  /** the event of the first step where the two disagree */
  event: string;
  before: Record<string, string>;
  machine: Record<string, string>;
  router: Record<string, string>;
}

/**
 * For every reachable state and every event, replays the shortest path plus
 * that event through a fresh composite and compares each step with XState.
 */
async function replayAll(
  events: CheckoutEvent[],
  mutate: (composite: Composite<CheckoutEvent>) => void = () => {},
) {
  const paths = getShortestPaths(machine, { events, serializeState });
  const mismatches: Mismatch[] = [];
  const edges = new Set<string>();

  for (const path of paths) {
    for (const event of events) {
      const [next] = transition(machine, path.state, event);

      const steps = [
        ...path.steps.flatMap((step) =>
          isCheckoutEvent(step.event) ? [{ ...step, event: step.event }] : [],
        ),
        { event, state: next },
      ];

      const composite = createComposite(checkoutData, routerImplementations());
      mutate(composite);
      await composite.start();
      let before = composite.value();

      for (const step of steps) {
        await composite.send(step.event);
        const expected = regionsOf(step.state);
        const actual = composite.value();

        if (JSON.stringify(expected) !== JSON.stringify(actual)) {
          mismatches.push({
            event: step.event.type,
            before,
            machine: expected,
            router: actual,
          });
          break;
        }

        before = actual;
      }

      for (const region of Object.values(composite.regions)) {
        for (const entry of region.log) if (entry.edge) edges.add(entry.edge);
      }
    }
  }

  return { paths, mismatches, edges };
}

// each case builds a few hundred routers
describe(
  'replaying @xstate/graph paths through the routers',
  { timeout: 30_000 },
  () => {
    it('agrees with XState on every reachable flow state and event', async () => {
      const { paths, mismatches, edges } = await replayAll(flowEvents);

      const flowEdges = createComposite(
        checkoutData,
        routerImplementations(),
      ).regions.flow.projection.edges.map((edge) => edge.id);

      expect(paths.length).toBeGreaterThan(20);
      expect(mismatches).toEqual([]);
      expect([...edges].sort()).toEqual([...flowEdges].sort());
    });

    it('walks the same graph from a JSON round-tripped copy', () => {
      const copy = createCheckoutMachine(
        JSON.parse(JSON.stringify(checkoutData)),
      );

      const keys = (logic: typeof machine) =>
        getShortestPaths(logic, { events: flowEvents, serializeState })
          .map((path) => serializeState(path.state))
          .sort();

      expect(keys(copy)).toEqual(keys(machine));
    });

    it('catches an edge dropped from the hook table', async () => {
      const dropped = 'payment.card.details:SUBMIT:0';

      const { mismatches } = await replayAll(flowEvents, (composite) => {
        composite.regions.flow.allowed.delete(dropped);
      });

      expect(mismatches.length).toBeGreaterThan(0);

      for (const mismatch of mismatches) {
        expect(mismatch.event).toBe('SUBMIT');
        expect(mismatch.before.flow).toBe('payment.card.details');
        expect(mismatch.machine.flow).toBe('payment.card.verify');
      }
    });

    it('disagrees only where the help region reads the flow region', async () => {
      const { mismatches } = await replayAll([
        ...flowEvents,
        { type: 'TOGGLE_HELP' },
      ]);

      const kinds = new Set(
        mismatches.map(
          (m) =>
            `${m.event} ${m.before.flow} → ${m.machine.flow}: ` +
            `machine help ${m.machine.help}, router help ${m.router.help}`,
        ),
      );

      // flow commits first, so inPayment sees the post-event flow both ways
      expect([...kinds].sort()).toEqual([
        'SUBMIT payment.card.verify → review: machine help open.paymentTips, router help open.index',
        'SUBMIT payment.wallet → review: machine help open.paymentTips, router help open.index',
        'SUBMIT shipping.method → payment.card.details: machine help open.index, router help open.paymentTips',
      ]);
    });
  },
);
