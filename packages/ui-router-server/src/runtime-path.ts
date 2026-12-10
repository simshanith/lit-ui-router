/**
 * Core's `PathNode` and `PathUtils` for the modular runtime (#2636): a path
 * of states with their param values, and the tree changes between two
 * paths. Resolvables and views stay out until Milestone 2.
 *
 * @internal
 * @module
 */

import { Param, parametersOf } from './runtime-params.ts';
import type { StateObject } from './runtime-state-tree.ts';
import type { RawParams, TargetState } from './runtime-target-state.ts';

/** A state in a path, with its own params' values: core's `PathNode`. */
export class PathNode {
  readonly state: StateObject;
  readonly paramSchema: readonly Param[];
  paramValues: RawParams;

  constructor(state: StateObject | PathNode) {
    if (state instanceof PathNode) {
      this.state = state.state;
      this.paramSchema = state.paramSchema;
      this.paramValues = { ...state.paramValues };
    } else {
      this.state = state;
      this.paramSchema = parametersOf(state, { inherit: false });
      this.paramValues = {};
    }
  }

  clone(): PathNode {
    return new PathNode(this);
  }

  /** Sets every own param's value from the raw params, defaults filling the gaps. */
  applyRawParams(params: RawParams): this {
    this.paramValues = Param.values(this.paramSchema, params);

    return this;
  }

  parameter(name: string): Param | undefined {
    return this.paramSchema.find((param) => param.id === name);
  }

  /** The same state, and no param in `paramsFn`'s list (default: all) differs. */
  equals(node: PathNode, paramsFn?: ParamsFn): boolean {
    const diff = this.diff(node, paramsFn);

    return diff !== false && diff.length === 0;
  }

  /** The params whose values differ, or false for another state. */
  diff(node: PathNode, paramsFn?: ParamsFn): Param[] | false {
    if (this.state !== node.state) return false;

    const params = paramsFn ? paramsFn(this) : this.paramSchema;

    return Param.changed(params, this.paramValues, node.paramValues);
  }
}

export type ParamsFn = (node: PathNode) => readonly Param[];

export type Path = readonly PathNode[];

/** A transition's paths: core's `TreeChanges`. */
export interface TreeChanges {
  readonly from: Path;
  readonly to: Path;
  readonly retained: Path;
  /** The retained nodes with the `to` path's param values. */
  readonly retainedWithToParams: Path;
  readonly exiting: Path;
  readonly entering: Path;
}

/** The params a node compares to decide it is retained: its own non-dynamic ones. */
export const nonDynamicParams: ParamsFn = (node) =>
  parametersOf(node.state, { inherit: false }).filter(
    (param) => !param.dynamic,
  );

/** A path to the target state, each node with the target's params. */
export const buildPath = (targetState: TargetState): PathNode[] => {
  const toParams = targetState.params();

  return targetState
    .$state()!
    .path.map((state) => new PathNode(state).applyRawParams(toParams));
};

/**
 * Each `to` node keeps the `from` path's values for params the target
 * didn't pass, except params that don't inherit.
 */
export const inheritParams = (
  fromPath: Path,
  toPath: Path,
  toKeys: readonly string[] = [],
): PathNode[] => {
  const noInherit = new Set(
    fromPath
      .flatMap((node) => node.paramSchema)
      .filter((param) => !param.inherit)
      .map((param) => param.id),
  );

  const pick = (values: RawParams, keep: (key: string) => boolean) =>
    Object.fromEntries(Object.entries(values).filter(([key]) => keep(key)));

  return toPath.map((toNode) => {
    const toValues = toNode.paramValues;
    const fromNode = fromPath.find((node) => node.state === toNode.state);
    const incoming = pick(toValues, (key) => toKeys.includes(key));
    const rest = pick(toValues, (key) => !toKeys.includes(key));

    const fromValues = pick(
      fromNode?.paramValues ?? {},
      (key) => !noInherit.has(key),
    );

    return new PathNode(toNode.state).applyRawParams({
      ...rest,
      ...fromValues,
      ...incoming,
    });
  });
};

/** The target's path, inheriting the `from` path's params when the target asks. */
export const buildToPath = (
  fromPath: Path,
  targetState: TargetState,
): PathNode[] => {
  const toPath = buildPath(targetState);

  if (targetState.options().inherit)
    return inheritParams(fromPath, toPath, Object.keys(targetState.params()));

  return toPath;
};

/**
 * The nodes the two paths share from the root, up to the first node that
 * differs or the reload state.
 */
export const treeChanges = (
  fromPath: Path,
  toPath: Path,
  reloadState?: StateObject,
): TreeChanges => {
  const max = Math.min(fromPath.length, toPath.length);
  let keep = 0;

  while (
    keep < max &&
    fromPath[keep].state !== reloadState &&
    fromPath[keep].equals(toPath[keep], nonDynamicParams)
  )
    keep++;

  const retained = fromPath.slice(0, keep);

  const retainedWithToParams = retained.map((node, index) => {
    const cloned = node.clone();
    cloned.paramValues = toPath[index].paramValues;

    return cloned;
  });

  const entering = toPath.slice(keep);

  return {
    from: fromPath,
    to: [...retainedWithToParams, ...entering],
    retained,
    retainedWithToParams,
    exiting: fromPath.slice(keep),
    entering,
  };
};

/** The leading nodes of `pathA` that equal `pathB`'s, up to the first that differs. */
export const matching = (
  pathA: Path,
  pathB: Path,
  paramsFn?: ParamsFn,
): PathNode[] => {
  const nodes: PathNode[] = [];
  const length = Math.min(pathA.length, pathB.length);

  for (let index = 0; index < length; index++) {
    if (!pathA[index].equals(pathB[index], paramsFn)) break;
    nodes.push(pathA[index]);
  }

  return nodes;
};

/** Every param value along the path, deeper nodes winning. */
export const paramValues = (path: Path): RawParams => {
  const values: RawParams = {};

  for (const node of path) Object.assign(values, node.paramValues);

  return values;
};
