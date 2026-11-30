import {
  memoryLocationPlugin,
  servicesPlugin,
  UIRouter,
  type RawParams,
  type StateRule,
  type Transition,
} from '@uirouter/core';
import { DSRPlugin } from '@uirouter/dsr';

import {
  depth,
  originOf,
  within,
  type GuardContext,
  type Implementations,
  type MachineEvent,
  type Verdict,
} from './machineRouter.ts';
import type { Edge, HistoryMode, ParallelProjection } from './project.ts';
import {
  carriedRegions,
  configurationOf,
  regionRoot,
  RegionsPlugin,
  type Configuration,
  type RegionLayout,
} from './regions.ts';

/** What `send()` puts on `TransitionOptions.custom` for the hook. */
export interface ParallelEdgeOptions<E extends MachineEvent = MachineEvent> {
  event?: E;
  /** the edge each moving region takes, by region */
  edges?: Record<string, string>;
  history?: HistoryMode;
  /** restores a configuration (deep link) from the root */
  restore?: boolean;
}

export interface ParallelSendResult {
  /** the edge each region took; empty when the transition did not commit */
  edges: Record<string, Edge>;
  value: Record<string, string>;
}

export interface ParallelLogEntry {
  event: string | undefined;
  edges: string[];
  value: Record<string, string>;
}

export interface ParallelRouter<E extends MachineEvent> {
  router: UIRouter;
  projection: ParallelProjection;
  /** the hook's table; a test may drop an entry to prove the replay notices */
  allowed: Map<string, Edge>;
  log: ParallelLogEntry[];
  start(): Promise<void>;
  /** one event is one transition across every region */
  send(event: E): Promise<ParallelSendResult>;
  /** each region's state, relative to the region */
  value(): Record<string, string>;
  href(): string;
  restore(href: string): Promise<void>;
}

function edgeOptions<E extends MachineEvent>(
  transition: Transition,
): ParallelEdgeOptions<E> {
  // SAFETY: send() and restore() are the only writers of `custom` on this router
  return (transition.options().custom ?? {}) as ParallelEdgeOptions<E>;
}

export function createParallelRouter<E extends MachineEvent>(
  projection: ParallelProjection,
  implementations: Implementations<E>,
): ParallelRouter<E> {
  const { main, order, regions } = projection;
  const layout: RegionLayout = { name: projection.name, main, order };
  const carried = carriedRegions(layout);

  const router = new UIRouter();
  router.plugin(servicesPlugin);
  router.plugin(memoryLocationPlugin);
  router.plugin(DSRPlugin);
  router.plugin(RegionsPlugin, layout);
  router.stateService.defaultErrorHandler(() => undefined);

  for (const state of projection.states) router.stateRegistry.register(state);

  const edges = order.flatMap((region) => regions[region].edges);

  const leaves = Object.fromEntries(
    order.flatMap((region) => Object.entries(regions[region].leaves)),
  );

  const allowed = new Map(edges.map((edge) => [edge.id, edge]));
  const verdicts = new WeakMap<Transition, Verdict>();
  const matched = new WeakMap<Transition, Edge[]>();
  const log: ParallelLogEntry[] = [];

  const relative = (configuration: Configuration) =>
    Object.fromEntries(
      order.map((region) => {
        const name = configuration[region] ?? '';
        const root = regionRoot(layout, region);

        return [region, name.slice(root.length + 1)];
      }),
    );

  const configuration = (): Configuration =>
    configurationOf(
      layout,
      router.globals.successfulTransitions.peekTail()?.treeChanges('to') ?? [],
      router.globals.params,
    );

  const guard = (name: string) => {
    const implementation = implementations.guards[name];

    if (!implementation) throw new Error(`no guard implementation: ${name}`);

    return implementation;
  };

  // the main region's target is the go() target; a carried region's is its leaf
  const arrives = (region: string, edge: Edge, to: Configuration) =>
    region === main
      ? edge.target === to[region]
      : leaves[edge.target] === to[region];

  const known = (to: Configuration) =>
    carried.every((region) => leaves[to[region]] === to[region]);

  const isInitial = (to: Configuration) =>
    order.every(
      (region) =>
        to[region] ===
        (region === main
          ? regions[region].initial
          : leaves[regions[region].initial]),
    );

  const checkEvent = (
    from: Configuration,
    to: Configuration,
    { event, edges: ids = {} }: ParallelEdgeOptions<E>,
  ): Verdict | Edge[] => {
    if (!event) return 'no-edge';
    // guards see the configuration before the event, as XState's do
    const context: GuardContext = { value: relative(from) };
    const taken: Edge[] = [];

    for (const region of order) {
      const id = ids[region];

      if (id === undefined) {
        if (to[region] !== from[region]) return 'no-edge';
        continue;
      }

      const edge = allowed.get(id);

      if (
        !edge ||
        edge.event !== event.type ||
        !within(from[region], edge.source) ||
        !arrives(region, edge, to)
      ) {
        return 'no-edge';
      }

      if (edge.guard && !guard(edge.guard)(event, context)) return 'guard';
      taken.push(edge);
    }

    return taken;
  };

  // a bare go(), such as a URL change, moves each region along an unguarded edge
  const checkBare = (from: Configuration, to: Configuration) => {
    const taken: Edge[] = [];

    for (const region of order) {
      if (to[region] === from[region]) continue;

      const edge = [...allowed.values()].find(
        (candidate) =>
          !candidate.guard &&
          within(from[region], candidate.source) &&
          arrives(region, candidate, to),
      );

      if (!edge) return 'no-edge';
      taken.push(edge);
    }

    return taken;
  };

  const check = (transition: Transition): Verdict => {
    const to = configurationOf(
      layout,
      transition.treeChanges('to'),
      transition.params(),
    );

    if (!known(to)) return 'no-edge';
    const origin = transition.redirectedFrom() && originOf(transition);

    // redirects are the projection's own initial and history resolution
    if (origin) {
      const target = configurationOf(
        layout,
        origin.treeChanges('to'),
        origin.params(),
      );

      return order.every((region) =>
        region === main
          ? within(to[region], target[region])
          : to[region] === target[region],
      )
        ? 'allowed'
        : 'no-edge';
    }

    const from = configurationOf(
      layout,
      transition.treeChanges('from'),
      transition.params('from'),
    );

    const options = edgeOptions<E>(transition);

    if (!from[main]) {
      return options.restore || isInitial(to) ? 'allowed' : 'no-edge';
    }

    const taken = options.edges
      ? checkEvent(from, to, options)
      : checkBare(from, to);

    // oxlint-disable-next-line anti-slop/no-runtime-typeof -- a verdict string or the edges taken
    if (typeof taken === 'string') return taken;
    matched.set(transition, taken);

    return 'allowed';
  };

  router.transitionService.onBefore(
    {},
    (transition) => {
      const verdict = check(transition);
      verdicts.set(transition, verdict);

      return verdict === 'allowed' ? undefined : false;
    },
    { priority: 1000 },
  );

  const value = () => relative(configuration());

  router.transitionService.onSuccess({}, (transition) => {
    const origin = originOf(transition);
    const taken = matched.get(origin) ?? [];
    const { event } = edgeOptions<E>(origin);

    log.push({
      event: event?.type,
      edges: taken.map((edge) => edge.id),
      value: value(),
    });

    if (!event) return;

    for (const edge of taken) {
      for (const name of edge.actions) {
        const action = implementations.actions[name];

        if (!action) throw new Error(`no action implementation: ${name}`);
        action(event);
      }
    }
  });

  // deepest source first, then document order, as XState selects transitions
  const candidates = (from: string, type: string) =>
    edges
      .filter((edge) => edge.event === type && within(from, edge.source))
      .sort((a, b) => depth(b.source) - depth(a.source));

  const send = async (event: E): Promise<ParallelSendResult> => {
    const before = configuration();
    const context: GuardContext = { value: relative(before) };
    const chosen: Record<string, Edge> = {};

    for (const region of order) {
      const edge = candidates(before[region] ?? '', event.type).find(
        (candidate) =>
          !candidate.guard || guard(candidate.guard)(event, context),
      );

      if (edge) chosen[region] = edge;
    }

    if (!Object.keys(chosen).length) return { edges: {}, value: value() };
    const moving = chosen[main];

    const params: RawParams = Object.fromEntries(
      carried.map((region) => {
        const edge = chosen[region];
        const leaf = edge ? leaves[edge.target] : before[region];

        return [region, leaf.slice(regionRoot(layout, region).length + 1)];
      }),
    );

    const custom: ParallelEdgeOptions<E> = {
      event,
      edges: Object.fromEntries(
        Object.entries(chosen).map(([region, edge]) => [region, edge.id]),
      ),
    };

    if (moving?.history) custom.history = moving.history;

    const committed = await router.stateService
      .go(moving?.target ?? before[main], params, { custom })
      .then(
        () => true,
        () => false,
      );

    return { edges: committed ? chosen : {}, value: value() };
  };

  return {
    router,
    projection,
    allowed,
    log,
    start: async () => {
      await router.stateService.go(regions[main].initial);
    },
    send,
    value,
    href: () => router.urlService.url(),
    restore: async (href) => {
      const url = new URL(href, 'memory:/');

      const match = router.urlService.match({
        path: url.pathname,
        search: Object.fromEntries(url.searchParams),
      });

      // SAFETY: a STATE rule is a StateRule
      const rule = match?.rule as StateRule | undefined;

      if (!match || rule?.type !== 'STATE')
        throw new Error(`no state for ${href}`);

      // SAFETY: a StateRule's match is the parameter values of its URL
      const params = match.match as RawParams;
      const custom: ParallelEdgeOptions<E> = { restore: true };
      await router.stateService.go(rule.state, params, { custom });
    },
  };
}
