import {
  memoryLocationPlugin,
  servicesPlugin,
  UIRouter,
  type StateDeclaration,
  type Transition,
} from '@uirouter/core';
import { DSRPlugin } from '@uirouter/dsr';

import type { Edge, HistoryMode, Projection } from './project.ts';

export interface MachineEvent {
  type: string;
}

export interface GuardContext {
  /** each region's state, relative to the region, as the guard sees it */
  readonly value: Readonly<Record<string, string>>;
}

export type Guard<E extends MachineEvent> = (
  event: E,
  context: GuardContext,
) => boolean;

export type Action<E extends MachineEvent> = (event: E) => void;

export interface Implementations<E extends MachineEvent> {
  guards: Readonly<Record<string, Guard<E>>>;
  actions: Readonly<Record<string, Action<E>>>;
}

/** What `send()` puts on `TransitionOptions.custom` for the hook. */
export interface EdgeOptions<E extends MachineEvent = MachineEvent> {
  event?: E;
  edge?: string;
  history?: HistoryMode;
  /** restores a snapshot (deep link, serialised region) from the root */
  restore?: boolean;
}

export type Verdict = 'allowed' | 'no-edge' | 'guard';

export interface SendResult {
  /** the edge that committed, or undefined when no candidate did */
  edge: Edge | undefined;
  state: string;
}

export interface LogEntry {
  event: string | undefined;
  edge: string | undefined;
  to: string;
}

export interface MachineRouter<E extends MachineEvent> {
  router: UIRouter;
  projection: Projection;
  /** the hook's table; a test may drop an entry to prove the replay notices */
  allowed: Map<string, Edge>;
  /** the event and edge each committed transition carried, in order */
  log: LogEntry[];
  start(): Promise<void>;
  send(event: E): Promise<SendResult>;
  current(): string;
}

export const within = (name: string, ancestor: string) =>
  name === ancestor || name.startsWith(`${ancestor}.`);

export const originOf = (transition: Transition) => {
  let origin = transition;

  while (origin.redirectedFrom()) origin = origin.redirectedFrom()!;

  return origin;
};

export const nameOf = (state: StateDeclaration) => state.name ?? '';

export const depth = (name: string) => name.split('.').length;

function edgeOptions<E extends MachineEvent>(
  transition: Transition,
): EdgeOptions<E> {
  // SAFETY: send() and restore() are the only writers of `custom` on these routers
  return (transition.options().custom ?? {}) as EdgeOptions<E>;
}

export function createMachineRouter<E extends MachineEvent>(
  projection: Projection,
  implementations: Implementations<E>,
  context: GuardContext = { value: {} },
): MachineRouter<E> {
  const router = new UIRouter();
  router.plugin(servicesPlugin);
  router.plugin(memoryLocationPlugin);
  router.plugin(DSRPlugin);
  router.stateService.defaultErrorHandler(() => undefined);

  for (const state of projection.states) router.stateRegistry.register(state);

  const allowed = new Map(projection.edges.map((edge) => [edge.id, edge]));
  const verdicts = new WeakMap<Transition, Verdict>();
  const matched = new WeakMap<Transition, Edge>();
  const log: LogEntry[] = [];

  const guard = (name: string) => {
    const implementation = implementations.guards[name];

    if (!implementation) throw new Error(`no guard implementation: ${name}`);

    return implementation;
  };

  const checkEvent = (
    transition: Transition,
    { event, edge: id }: EdgeOptions<E>,
  ): Verdict => {
    const edge = id === undefined ? undefined : allowed.get(id);

    if (
      !edge ||
      !event ||
      edge.event !== event.type ||
      edge.target !== nameOf(transition.to()) ||
      !within(nameOf(transition.from()), edge.source)
    ) {
      return 'no-edge';
    }

    if (edge.guard && !guard(edge.guard)(event, context)) return 'guard';
    matched.set(transition, edge);

    return 'allowed';
  };

  // a bare go(), such as a URL change, carries no payload for a guard
  const checkBare = (transition: Transition): Verdict => {
    const from = nameOf(transition.from());
    const to = nameOf(transition.to());

    const edge = [...allowed.values()].find(
      (candidate) =>
        !candidate.guard &&
        candidate.target === to &&
        within(from, candidate.source),
    );

    if (!edge) return 'no-edge';
    matched.set(transition, edge);

    return 'allowed';
  };

  const check = (transition: Transition): Verdict => {
    const origin = transition.redirectedFrom() && originOf(transition);

    // redirects are the projection's own initial and history resolution
    if (origin) {
      return within(nameOf(transition.to()), nameOf(origin.to()))
        ? 'allowed'
        : 'no-edge';
    }

    const options = edgeOptions<E>(transition);

    if (nameOf(transition.from()) === '') {
      return options.restore || nameOf(transition.to()) === projection.initial
        ? 'allowed'
        : 'no-edge';
    }

    return options.edge
      ? checkEvent(transition, options)
      : checkBare(transition);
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

  router.transitionService.onSuccess({}, (transition) => {
    const origin = originOf(transition);
    const edge = matched.get(origin);
    const { event } = edgeOptions<E>(origin);
    log.push({
      event: event?.type,
      edge: edge?.id,
      to: nameOf(transition.to()),
    });

    if (!edge || !event) return;

    for (const name of edge.actions) {
      const action = implementations.actions[name];

      if (!action) throw new Error(`no action implementation: ${name}`);
      action(event);
    }
  });

  const current = () => router.globals.current.name ?? '';

  // deepest source first, then document order, as XState selects transitions
  const candidates = (from: string, type: string) =>
    projection.edges
      .filter((edge) => edge.event === type && within(from, edge.source))
      .sort((a, b) => depth(b.source) - depth(a.source));

  const send = async (event: E): Promise<SendResult> => {
    for (const edge of candidates(current(), event.type)) {
      const custom: EdgeOptions<E> = { event, edge: edge.id };

      if (edge.history) custom.history = edge.history;

      const promise = router.stateService.go(edge.target, undefined, {
        custom,
      });

      const result = await promise.then(
        () => 'allowed' as const,
        () =>
          verdicts.get(promise.transition) === 'guard' ? 'guard' : 'rejected',
      );

      if (result === 'allowed') return { edge, state: current() };

      // a failed guard falls through to the next candidate; anything else stops
      if (result !== 'guard') break;
    }

    return { edge: undefined, state: current() };
  };

  return {
    router,
    projection,
    allowed,
    log,
    start: async () => {
      await router.stateService.go(projection.initial);
    },
    send,
    current,
  };
}
