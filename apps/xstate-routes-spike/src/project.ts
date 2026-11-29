import type {
  ParamDeclaration,
  RawParams,
  StateDeclaration,
  StateService,
  Transition,
} from '@uirouter/core';
import type { DSRConfigObj, DSRFunction } from '@uirouter/dsr/lib/interface.js';
import type { TargetState } from '@uirouter/core';

export type TransitionData =
  | string
  | { target?: string; guard?: string; actions?: string | string[] };

export interface StateNodeData {
  type?: 'atomic' | 'compound' | 'parallel' | 'history' | 'final';
  history?: 'shallow' | 'deep';
  initial?: string;
  on?: Record<string, TransitionData | TransitionData[]>;
  states?: Record<string, StateNodeData>;
}

export interface MachineData extends StateNodeData {
  id: string;
}

export type HistoryMode = 'shallow' | 'deep';

/** One machine transition, addressed by router state names. */
export interface Edge {
  id: string;
  /** the router state whose `on` declares the edge; it fires from any descendant */
  source: string;
  event: string;
  /** the router state to `go()` to; a history target names its parent */
  target: string;
  history?: HistoryMode;
  guard?: string;
  actions: string[];
}

export interface Projection {
  region: string | undefined;
  /** the router name of the region's initial child */
  initial: string;
  states: StateDeclaration[];
  edges: Edge[];
  /** each state's leaf on a plain entry, following initial children */
  leaves: Record<string, string>;
}

export interface ProjectOptions {
  /** prefixes every router name, as a region inside a parallel state */
  base?: string;
  /** a region carried in a param has no URLs of its own */
  urls?: boolean;
  /** params a history redirect takes from the transition instead of the recording */
  carry?: readonly string[];
}

/** A parallel root in one router: the main region owns the URL path, the others ride as params. */
export interface ParallelProjection {
  /** the router state standing for the parallel root */
  name: string;
  main: string;
  /** regions in document order */
  order: readonly string[];
  regions: Record<string, Projection>;
  states: StateDeclaration[];
}

export interface HistoryOptions {
  history?: HistoryMode;
}

type Path = readonly string[];

const isHistory = (node: StateNodeData) => node.type === 'history';

const childKeys = (node: StateNodeData) =>
  Object.keys(node.states ?? {}).filter((key) => !isHistory(node.states![key]));

function nodeAt(machine: MachineData, path: Path): StateNodeData {
  let node: StateNodeData = machine;

  for (const key of path) {
    const next = node.states?.[key];

    if (!next) throw new Error(`no state node at ${path.join('.')}`);
    node = next;
  }

  return node;
}

/** Resolves an XState target string (sibling key, `.child`, or `#id.path`) to a machine path. */
function resolveTarget(
  machine: MachineData,
  source: Path,
  target: string,
): Path {
  if (target.startsWith('#')) {
    const [id, ...rest] = target.slice(1).split('.');

    if (id !== machine.id) {
      throw new Error(`only #${machine.id} ids are projected: ${target}`);
    }

    return rest;
  }

  if (target.startsWith('.')) return [...source, ...target.slice(1).split('.')];

  return [...source.slice(0, -1), ...target.split('.')];
}

const toArray = <T>(value: T | T[] | undefined): T[] =>
  value === undefined ? [] : Array.isArray(value) ? value : [value];

/**
 * Projects one region of a machine onto router states and an edge table.
 * With no `region`, the machine root must be a compound state.
 */
export function project(
  machine: MachineData,
  region?: string,
  { base, urls = true, carry = [] }: ProjectOptions = {},
): Projection {
  const prefix: Path = region ? [region] : [];
  const root = nodeAt(machine, prefix);

  if (root.type === 'parallel' || !root.initial) {
    throw new Error('project a compound root, or name one parallel region');
  }

  const routerName = (path: Path) => {
    if (prefix.some((key, i) => path[i] !== key)) {
      throw new Error(`${path.join('.')} leaves region ${region}`);
    }

    const name = path.slice(prefix.length).join('.');

    return base ? `${base}.${name}` : name;
  };

  const states: StateDeclaration[] = [];
  const edges: Edge[] = [];
  const initials = new Map<string, string>();

  const visit = (path: Path, node: StateNodeData) => {
    const name = routerName(path);
    const key = path[path.length - 1];
    const children = childKeys(node);

    if (node.type === 'parallel') {
      throw new Error(`nested parallel state ${name} has no projection`);
    }

    const declaration: StateDeclaration = urls
      ? { name, url: `/${key}` }
      : { name };

    if (children.length) {
      const initial = `${name}.${node.initial}`;
      const histories = Object.values(node.states ?? {}).filter(isHistory);
      initials.set(name, initial);

      if (histories.length) {
        declaration.dsr = historyRedirect(name, initial, carry);
      } else {
        declaration.redirectTo = initial;
      }
    }

    states.push(declaration);

    for (const [event, transitions] of Object.entries(node.on ?? {})) {
      toArray(transitions).forEach((transition, index) => {
        const config =
          // oxlint-disable-next-line anti-slop/no-runtime-typeof -- XState's own config union: a string is shorthand for `{ target }`
          typeof transition === 'string' ? { target: transition } : transition;

        if (!config.target) {
          throw new Error(`targetless ${event} on ${name} has no projection`);
        }

        const targetPath = resolveTarget(machine, path, config.target);
        const targetNode = nodeAt(machine, targetPath);

        const edge: Edge = {
          id: `${name}:${event}:${index}`,
          source: name,
          event,
          target: routerName(
            isHistory(targetNode) ? targetPath.slice(0, -1) : targetPath,
          ),
          actions: toArray(config.actions),
        };

        if (isHistory(targetNode))
          edge.history = targetNode.history ?? 'shallow';

        if (config.guard) edge.guard = config.guard;
        edges.push(edge);
      });
    }

    for (const child of children) visit([...path, child], node.states![child]);
  };

  for (const key of childKeys(root)) visit([...prefix, key], root.states![key]);

  const leafOf = (name: string): string => {
    const initial = initials.get(name);

    return initial ? leafOf(initial) : name;
  };

  const leaves = Object.fromEntries(
    states.map(({ name = '' }) => [name, leafOf(name)]),
  );

  return {
    region,
    initial: routerName([...prefix, root.initial]),
    states,
    edges,
    leaves,
  };
}

/**
 * Projects a parallel root into one router. The root becomes an abstract
 * state with one dynamic query param per region other than `main`, holding
 * that region's leaf relative to the region.
 */
export function projectParallel(
  machine: MachineData,
  main: string = childKeys(machine)[0] ?? '',
): ParallelProjection {
  if (machine.type !== 'parallel') throw new Error('the root must be parallel');
  const order = childKeys(machine);

  if (!order.includes(main)) throw new Error(`no region ${main}`);
  const carried = order.filter((region) => region !== main);
  const base = (region: string) => `${machine.id}.${region}`;

  const regions = Object.fromEntries(
    order.map((region) => [
      region,
      project(machine, region, {
        base: base(region),
        urls: region === main,
        carry: carried,
      }),
    ]),
  );

  const params: Record<string, ParamDeclaration> = {};

  for (const region of carried) {
    const { edges, leaves, initial } = regions[region];

    // DSR redirects only the target state, which is always in the main region
    if (edges.some((edge) => edge.history)) {
      throw new Error(`history in carried region ${region} has no projection`);
    }

    params[region] = {
      type: 'string',
      value: leaves[initial].slice(base(region).length + 1),
      dynamic: true,
      squash: true,
    };
  }

  const states: StateDeclaration[] = [
    {
      name: machine.id,
      abstract: true,
      url: carried.length ? `?${carried.join('&')}` : '',
      params,
    },
    ...order.map((region) => ({ name: base(region), abstract: true })),
    ...order.flatMap((region) => regions[region].states),
  ];

  return { name: machine.id, main, order, regions, states };
}

/**
 * DSR is deep-only, so its `fn` picks the entry mode from the transition:
 * deep keeps the recorded leaf, shallow trims it to a direct child, and a
 * plain entry goes to the initial child.
 */
function historyRedirect(
  name: string,
  initial: string,
  carry: readonly string[],
): DSRConfigObj {
  const fn = (transition: Transition, recorded: TargetState) => {
    const $state: StateService = transition.router.stateService;

    // SAFETY: send() writes `history` on `custom` alongside its own fields
    const custom = (transition.options().custom ?? {}) as HistoryOptions;

    // a carried-over mode would apply history to nested compounds too
    const options = { custom: { ...custom, history: undefined } };
    const live = transition.params();

    // DSR records region params with the leaf; the event's values win
    const params = (values: RawParams = {}) => ({
      ...values,
      ...Object.fromEntries(carry.map((key) => [key, live[key]])),
    });

    switch (custom.history) {
      case 'deep':
        return $state.target(
          recorded.name(),
          params(recorded.params()),
          options,
        );
      case 'shallow': {
        const child = recorded
          .name()
          .split('.')
          .slice(0, name.split('.').length + 1)
          .join('.');

        return $state.target(child, params(recorded.params()), options);
      }

      default:
        return $state.target(initial, params(), options);
    }
  };

  // SAFETY: upstream's DSRFunction return type omits the TargetState its runtime consumes
  return { default: initial, fn: fn as DSRFunction };
}
