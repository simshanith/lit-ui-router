/**
 * Core's `PathNode` and `PathUtils` for the modular runtime (#2636): a path
 * of states with their param values, and the tree changes between two
 * paths. Resolvables and views stay out until Milestone 2.
 *
 * @internal
 * @module
 */

import { Param, parametersOf } from './params.ts';
import type { StateObject } from './state-tree.ts';
import type { RawParams, TargetState } from './target-state.ts';
import type { Transition } from './transition.ts';
import type { ViewConfig } from './view-service.ts';

/** A state in a path, with its own params' values: core's `PathNode`. */
export class PathNode {
  /** The state this path node represents. */
  readonly state: StateObject;
  /** The parameter definitions owned by `state`. */
  readonly paramSchema: readonly Param[];
  /** Values for `state`'s own parameters. */
  paramValues: RawParams;
  /** View configs created for this entering node; set by `viewsPlugin`. */
  declare views?: ViewConfig[];
  /**
   * The transition that created this path node; set by `viewsPlugin` and
   * cleared to `null` once that transition is evicted from
   * `globals.transitionHistory`.
   */
  declare transition?: Transition | null;

  constructor(state: StateObject | PathNode) {
    if (state instanceof PathNode) {
      this.state = state.state;
      this.paramSchema = state.paramSchema;
      this.paramValues = { ...state.paramValues };

      if (state.views) this.views = [...state.views];
    } else {
      this.state = state;
      this.paramSchema = parametersOf(state, { inherit: false });
      this.paramValues = {};
    }
  }

  /** Returns a shallow clone of this path node, preserving `paramValues` and `views`. */
  clone(): PathNode {
    return new PathNode(this);
  }

  /** Sets every own param's value from the raw params, defaults filling the gaps. */
  applyRawParams(params: RawParams): this {
    this.paramValues = Param.values(this.paramSchema, params);

    return this;
  }

  /** Returns the own parameter named `name`, if any. */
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

/** Selects which parameters of a `PathNode` to compare in `equals()` / `diff()`. */
export type ParamsFn = (node: PathNode) => readonly Param[];

/** An ordered sequence of `PathNode`s from the root state downward. */
export type Path = readonly PathNode[];

/** A transition's paths: core's `TreeChanges`. */
export interface TreeChanges {
  /** The path being exited from. */
  readonly from: Path;
  /** The destination path (`retainedWithToParams` followed by `entering`). */
  readonly to: Path;
  /** Nodes shared by `from` and `to` with their `from` parameter values. */
  readonly retained: Path;
  /** The retained nodes with the `to` path's param values. */
  readonly retainedWithToParams: Path;
  /** Nodes present in `from` that are being exited. */
  readonly exiting: Path;
  /** Nodes present in `to` that are being entered. */
  readonly entering: Path;
}

/** The params a node compares to decide it is retained: its own non-dynamic ones. */
export const nonDynamicParams: ParamsFn = (node) =>
  node.paramSchema.filter((param) => !param.dynamic);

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

  return toPath.map((toNode) => {
    const merged: RawParams = { ...toNode.paramValues };
    const fromNode = fromPath.find((node) => node.state === toNode.state);

    if (fromNode)
      for (const [key, raw] of Object.entries(fromNode.paramValues))
        if (
          !noInherit.has(key) &&
          !(toKeys.includes(key) && Object.hasOwn(merged, key))
        ) {
          const value: unknown = raw;
          merged[key] = value;
        }

    return new PathNode(toNode.state).applyRawParams(merged);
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
