import * as v from 'valibot';

export type HistoryMode = 'shallow' | 'deep';

export interface TransitionConfig<
  G extends string = string,
  A extends string = string,
> {
  readonly target: string;
  readonly guard?: G;
  readonly actions?: A | readonly A[];
}

/** A target string is shorthand for `{ target }`. */
export type TransitionData<
  G extends string = string,
  A extends string = string,
> = string | TransitionConfig<G, A>;

export type TransitionsData<
  G extends string = string,
  A extends string = string,
> = Readonly<
  Record<string, TransitionData<G, A> | readonly TransitionData<G, A>[]>
>;

export interface HistoryNode {
  readonly type: 'history';
  readonly history?: HistoryMode;
}

export interface AtomicNode<
  G extends string = string,
  A extends string = string,
> {
  readonly type?: 'atomic';
  readonly on?: TransitionsData<G, A>;
}

export interface CompoundNode<
  G extends string = string,
  A extends string = string,
> {
  readonly type?: 'compound';
  readonly initial: string;
  readonly on?: TransitionsData<G, A>;
  readonly states: Readonly<Record<string, StateNodeData<G, A>>>;
}

/** Any state below the root; a parallel state is only projected at the root. */
export type StateNodeData<
  G extends string = string,
  A extends string = string,
> = AtomicNode<G, A> | CompoundNode<G, A> | HistoryNode;

/** The root takes no `on`: the projection reads transitions from its descendants only. */
export interface CompoundRoot<
  G extends string = string,
  A extends string = string,
> {
  readonly id: string;
  readonly type?: 'compound';
  readonly initial: string;
  readonly states: Readonly<Record<string, StateNodeData<G, A>>>;
}

/** Every region of a parallel root is a compound state. */
export interface ParallelRoot<
  G extends string = string,
  A extends string = string,
> {
  readonly id: string;
  readonly type: 'parallel';
  readonly states: Readonly<Record<string, CompoundNode<G, A>>>;
}

export type MachineInput<
  G extends string = string,
  A extends string = string,
> = CompoundRoot<G, A> | ParallelRoot<G, A>;

/** Machine data that passed {@link machineSchema}; the projection takes only this. */
export type MachineData<
  G extends string = string,
  A extends string = string,
> = MachineInput<G, A> & v.Brand<'MachineData'>;

export type AnyNode = StateNodeData | MachineInput;

export type Path = readonly string[];

export const isHistory = (node: AnyNode): node is HistoryNode =>
  node.type === 'history';

/** A node's child keys, history states left out. */
export const childKeys = (node: AnyNode): string[] =>
  'states' in node
    ? Object.keys(node.states).filter((key) => !isHistory(node.states[key]))
    : [];

export function nodeAt(machine: MachineInput, path: Path): AnyNode | undefined {
  let node: AnyNode | undefined = machine;

  for (const key of path) {
    node = node && 'states' in node ? node.states[key] : undefined;
  }

  return node;
}

/** Resolves an XState target (sibling key, `.child`, or `#id.path`) to a path from the root. */
export function resolveTarget(source: Path, target: string): Path {
  if (target.startsWith('#')) return target.slice(1).split('.').slice(1);

  if (target.startsWith('.')) return [...source, ...target.slice(1).split('.')];

  return [...source.slice(0, -1), ...target.split('.')];
}

export const toArray = <T>(value: T | readonly T[] | undefined): T[] =>
  value === undefined ? [] : new Array<T>().concat(value);

const hasInitialChild = (node: CompoundNode | CompoundRoot) =>
  childKeys(node).includes(node.initial);

const holdsHistory = (node: AnyNode): boolean =>
  'states' in node &&
  Object.values(node.states).some(
    (child: AnyNode) => isHistory(child) || holdsHistory(child),
  );

/** Every target names a node of this machine, inside the source's region. */
function targetIssues(machine: MachineInput): string[] {
  const issues: string[] = [];
  const parallel = machine.type === 'parallel';

  const visit = (path: Path, node: AnyNode) => {
    if ('on' in node) {
      for (const [event, transitions] of Object.entries(node.on ?? {})) {
        for (const transition of toArray(transitions)) {
          const target =
            // oxlint-disable-next-line anti-slop/no-runtime-typeof -- XState's own config union: a string is shorthand for `{ target }`
            typeof transition === 'string' ? transition : transition.target;

          const at = `${path.join('.')} ${event} → ${target}`;
          const resolved = resolveTarget(path, target);

          if (
            target.startsWith('#') &&
            target.slice(1).split('.')[0] !== machine.id
          ) {
            issues.push(`${at}: only #${machine.id} ids are projected`);
          } else if (!nodeAt(machine, resolved)) {
            issues.push(`${at}: no such state`);
          } else if (parallel && resolved[0] !== path[0]) {
            issues.push(`${at}: leaves region ${path[0]}`);
          }
        }
      }
    }

    if ('states' in node) {
      for (const [key, child] of Object.entries(node.states)) {
        visit([...path, key], child);
      }
    }
  };

  visit([], machine);

  return issues;
}

/** Projection limits the node shapes can't state: where targets go and where history lives. */
function machineIssues(machine: MachineInput): string[] {
  const issues = targetIssues(machine);

  if (machine.type === 'parallel') {
    const withHistory = Object.keys(machine.states).filter((region) =>
      holdsHistory(machine.states[region]),
    );

    // DSR redirects only the target state, which is always in the main region
    if (withHistory.length > 1) {
      issues.push(
        `history in regions ${withHistory.join(', ')}: only the main region can hold history`,
      );
    }
  }

  return issues;
}

export interface ImplementationNames<G extends string, A extends string> {
  guards: readonly G[];
  actions: readonly A[];
}

const INITIAL_MESSAGE = '`initial` must name a child state that is not history';

/**
 * The machine data the projection supports, with guard and action names
 * limited to the implementations' keys.
 */
export function machineSchema<const G extends string, const A extends string>(
  names: ImplementationNames<G, A>,
) {
  const guard = v.picklist(names.guards);
  const action = v.picklist(names.actions);

  const transition = v.union([
    v.pipe(v.string(), v.description('a target, shorthand for `{ target }`')),
    v.strictObject({
      target: v.string(),
      guard: v.optional(guard),
      actions: v.optional(v.union([action, v.array(action)])),
    }),
  ]);

  const on = v.record(
    v.string(),
    v.union([
      transition,
      v.pipe(
        v.array(transition),
        v.description('candidates, the first whose guard passes wins'),
      ),
    ]),
  );

  const history = v.strictObject({
    type: v.literal('history'),
    history: v.optional(v.picklist(['shallow', 'deep'])),
  });

  const atomic = v.strictObject({
    type: v.optional(v.literal('atomic')),
    on: v.optional(on),
  });

  const compound: v.GenericSchema<CompoundNode<G, A>> = v.pipe(
    v.strictObject({
      type: v.optional(v.literal('compound')),
      initial: v.string(),
      on: v.optional(on),
      states: v.record(
        v.string(),
        v.lazy(() => node),
      ),
    }),
    v.check((node) => hasInitialChild(node), INITIAL_MESSAGE),
  );

  const node: v.GenericSchema<StateNodeData<G, A>> = v.union([
    history,
    atomic,
    compound,
  ]);

  const id = v.pipe(v.string(), v.regex(/^[^.#]+$/));

  return v.pipe(
    v.union([
      v.strictObject({
        id,
        type: v.literal('parallel'),
        states: v.record(v.string(), compound),
      }),
      v.pipe(
        v.strictObject({
          id,
          type: v.optional(v.literal('compound')),
          initial: v.string(),
          states: v.record(v.string(), node),
        }),
        v.check((node) => hasInitialChild(node), INITIAL_MESSAGE),
      ),
    ]),
    v.rawCheck(({ dataset, addIssue }) => {
      if (!dataset.typed) return;

      for (const message of machineIssues(dataset.value)) addIssue({ message });
    }),
    v.brand('MachineData'),
  );
}

/** The actions valibot can't express in JSON Schema; the schema still applies them. */
export const jsonSchemaGaps = ['check', 'raw_check', 'brand'];
