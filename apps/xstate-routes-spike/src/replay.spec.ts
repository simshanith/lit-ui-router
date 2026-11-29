import { getShortestPaths } from '@xstate/graph';
import * as v from 'valibot';
import { describe, expect, it } from 'vitest';
import {
  transition,
  type AnyMachineSnapshot,
  type EventFromLogic,
  type StateValue,
} from 'xstate';

import { checkoutMachine } from './checkout.machine.ts';
import {
  checkoutData,
  type CheckoutEvent,
  checkoutSchema,
  createCheckoutMachine,
  machineFromData,
  routerImplementations,
} from './checkout.ts';
import { createComposite, type Composite } from './composite.ts';
import { createParallelRouter, type ParallelRouter } from './parallelRouter.ts';
import { projectParallel } from './project.ts';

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

/** The hand-written machine, or one built from parsed data. */
type CheckoutLogic = typeof machine | ReturnType<typeof machineFromData>;

const isCheckoutEvent = (
  event: EventFromLogic<CheckoutLogic>,
): event is CheckoutEvent => !event.type.startsWith('xstate.');

// history changes what an event does, so it is part of a state's identity
const serializeState = (snapshot: AnyMachineSnapshot) =>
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

const regionsOf = (snapshot: AnyMachineSnapshot) =>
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

/** What the replay drives: the composite of routers or the single parallel router. */
interface Runner {
  start(): Promise<void>;
  send(event: CheckoutEvent): Promise<object>;
  value(): Record<string, string>;
  /** the ids of the edges that committed so far */
  edges(): string[];
}

const composite =
  (mutate: (composite: Composite<CheckoutEvent>) => void = () => {}) =>
  (): Runner => {
    const runner = createComposite(checkoutData, routerImplementations());
    mutate(runner);

    return {
      ...runner,
      edges: () =>
        Object.values(runner.regions).flatMap((region) =>
          region.log.flatMap((entry) => (entry.edge ? [entry.edge] : [])),
        ),
    };
  };

const parallelProjection = projectParallel(checkoutData);

const parallel =
  (
    mutate: (router: ParallelRouter<CheckoutEvent>) => void = () => {},
    projection = parallelProjection,
  ) =>
  (): Runner => {
    const runner = createParallelRouter(projection, routerImplementations());

    mutate(runner);

    return {
      ...runner,
      edges: () => runner.log.flatMap((entry) => entry.edges),
    };
  };

/**
 * For every reachable state and every event, replays the shortest path plus
 * that event through a fresh runner and compares each step with XState.
 */
async function replayAll(
  events: CheckoutEvent[],
  create: () => Runner = composite(),
  logic: CheckoutLogic = machine,
) {
  const paths = getShortestPaths(logic, { events, serializeState });
  const mismatches: Mismatch[] = [];
  const edges = new Set<string>();

  for (const path of paths) {
    for (const event of events) {
      const [next] = transition(logic, path.state, event);

      const steps = [
        ...path.steps.flatMap((step) =>
          isCheckoutEvent(step.event) ? [{ ...step, event: step.event }] : [],
        ),
        { event, state: next },
      ];

      const runner = create();
      await runner.start();
      let before = runner.value();

      for (const step of steps) {
        await runner.send(step.event);
        const expected = regionsOf(step.state);
        const actual = runner.value();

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

      for (const edge of runner.edges()) edges.add(edge);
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

    it('catches an edge dropped from the hook table', async () => {
      const dropped = 'payment.card.details:SUBMIT:0';

      const { mismatches } = await replayAll(
        flowEvents,
        composite(({ regions }) => regions.flow.allowed.delete(dropped)),
      );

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

const allEvents: CheckoutEvent[] = [...flowEvents, { type: 'TOGGLE_HELP' }];

describe(
  'replaying @xstate/graph paths through one parallel router',
  { timeout: 30_000 },
  () => {
    it('agrees with XState on every reachable configuration and event', async () => {
      const { paths, mismatches, edges } = await replayAll(
        allEvents,
        parallel(),
      );

      const allEdges = Object.values(parallelProjection.regions).flatMap(
        (region) => region.edges.map((edge) => edge.id),
      );

      expect(paths.length).toBeGreaterThan(40);
      expect(mismatches).toEqual([]);
      expect([...edges].sort()).toEqual([...allEdges].sort());
    });

    it('catches an edge dropped from the hook table, in both regions', async () => {
      const dropped = 'checkout.help.open.index:SUBMIT:0';

      const { mismatches } = await replayAll(
        allEvents,
        parallel((router) => router.allowed.delete(dropped)),
      );

      expect(mismatches.length).toBeGreaterThan(0);

      for (const mismatch of mismatches) {
        expect(mismatch.event).toBe('SUBMIT');
        expect(mismatch.before.help).toBe('open.index');
        expect(mismatch.machine.help).toBe('open.paymentTips');
        // the rejected help edge takes the flow region's edge down with it
        expect(mismatch.router).toEqual(mismatch.before);
      }

      expect(mismatches.some((m) => m.machine.flow !== m.before.flow)).toBe(
        true,
      );
    });
  },
);

describe('a JSON round trip through the schema', { timeout: 60_000 }, () => {
  const parsed = v.parse(
    checkoutSchema,
    JSON.parse(JSON.stringify(checkoutMachine)),
  );

  const copy = machineFromData(parsed);

  it('parses back to the hand-written machine', () => {
    expect(parsed).toStrictEqual(checkoutMachine);
  });

  it('walks the same @xstate/graph states', () => {
    const keys = (logic: CheckoutLogic) =>
      getShortestPaths(logic, { events: allEvents, serializeState })
        .map((path) => serializeState(path.state))
        .sort();

    expect(keys(copy)).toEqual(keys(machine));
  });

  it('replays through one parallel router the same as the original', async () => {
    const summary = async (logic: CheckoutLogic, data: typeof checkoutData) => {
      const { paths, mismatches, edges } = await replayAll(
        allEvents,
        parallel(undefined, projectParallel(data)),
        logic,
      );

      return { paths: paths.length, mismatches, edges: [...edges].sort() };
    };

    const original = await summary(machine, checkoutData);

    expect(original.mismatches).toEqual([]);
    expect(await summary(copy, parsed)).toEqual(original);
  });
});
