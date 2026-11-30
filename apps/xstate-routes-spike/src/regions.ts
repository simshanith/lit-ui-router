import {
  PathNode,
  PathUtils,
  type RawParams,
  type StateObject,
  type Transition,
  type UIRouter,
  type UIRouterPlugin,
} from '@uirouter/core';

/** Where a parallel state sits in the router tree. */
export interface RegionLayout {
  /** the router name of the parallel state */
  name: string;
  /** the region whose states are on `$current`'s path and own the URL path */
  main: string;
  /** regions in document order */
  order: readonly string[];
}

/** Each region's router state name; `''` while the parallel state is inactive. */
export type Configuration = Record<string, string>;

const within = (name: string, ancestor: string) =>
  name === ancestor || name.startsWith(`${ancestor}.`);

export const regionRoot = (layout: RegionLayout, region: string) =>
  `${layout.name}.${region}`;

export const carriedRegions = (layout: RegionLayout) =>
  layout.order.filter((region) => region !== layout.main);

const inRegion = (layout: RegionLayout, region: string) => (node: PathNode) =>
  within(node.state.name, regionRoot(layout, region));

/**
 * Reads a configuration from a path the plugin built: the main region's leaf
 * ends the path, and each carried region's leaf is its param.
 */
export function configurationOf(
  layout: RegionLayout,
  path: readonly PathNode[],
  params: RawParams,
): Configuration {
  const active = path.some((node) => node.state.name === layout.name);
  const carried = carriedRegions(layout);

  const main = path.filter(
    (node) => !carried.some((region) => inRegion(layout, region)(node)),
  );

  return Object.fromEntries(
    layout.order.map((region) => {
      if (!active) return [region, ''];

      if (region === layout.main) return [region, main.at(-1)!.state.name];

      return [
        region,
        `${regionRoot(layout, region)}.${String(params[region])}`,
      ];
    }),
  );
}

function regionStates(
  router: UIRouter,
  layout: RegionLayout,
  region: string,
  leaf: string,
): StateObject[] | undefined {
  const root = regionRoot(layout, region);
  const state = router.stateRegistry.get(`${root}.${leaf}`)?.$$state?.();

  if (!state) return undefined;

  return state.path.slice(state.path.findIndex((s) => s.name === root));
}

/**
 * Rewrites a transition's TreeChanges so every region of the parallel state
 * is active at once. Core builds one linear path to the target in the main
 * region; this splices each carried region's branch in after the parallel
 * state, so its nodes enter, exit and retain in the same transition. The
 * rewritten `to` path becomes the next transition's `from` path.
 */
function spliceRegions(layout: RegionLayout, transition: Transition) {
  const tc = transition.treeChanges();
  const carried = carriedRegions(layout);
  const params = transition.params();
  const reload = transition.options().reloadState;

  const isCarried = (node: PathNode) =>
    carried.some((region) => inRegion(layout, region)(node));

  const main = PathUtils.treeChanges(
    tc.from.filter((node) => !isCarried(node)),
    tc.to,
    // SAFETY: core passes the same possibly-undefined option (transition.js:67)
    reload!,
  );

  const active = main.to.some((node) => node.state.name === layout.name);
  const retained: PathNode[] = [];
  const kept: PathNode[] = [];
  const exiting: PathNode[] = [];
  const entering: PathNode[] = [];
  const branches: PathNode[] = [];

  for (const region of carried) {
    const from = tc.from.filter(inRegion(layout, region));
    const leaf: unknown = params[region];

    const to = !active
      ? []
      : // oxlint-disable-next-line anti-slop/no-runtime-typeof -- a URL can put anything in the param
        typeof leaf === 'string'
        ? regionStates(transition.router, layout, region, leaf)
        : undefined;

    // an unknown leaf leaves the paths alone; the transition is rejected elsewhere
    if (!to) return;
    let keep = 0;

    while (
      keep < Math.min(from.length, to.length) &&
      from[keep].state === to[keep] &&
      !(reload && from[keep].state.includes[reload.name])
    ) {
      keep++;
    }

    const clones = from.slice(0, keep).map((node) => node.clone());
    const entered = to.slice(keep).map((state) => new PathNode(state));
    retained.push(...from.slice(0, keep));
    kept.push(...clones);
    exiting.push(...from.slice(keep));
    entering.push(...entered);
    branches.push(...clones, ...entered);
  }

  const splice = (path: PathNode[], branch: PathNode[]) => {
    const at = path.findIndex((node) => node.state.name === layout.name) + 1;

    return at ? [...path.slice(0, at), ...branch, ...path.slice(at)] : path;
  };

  const to = splice(main.to, branches);
  const exitingNodes = new Set([...main.exiting, ...exiting]);
  const enteringNodes = new Set([...main.entering, ...entering]);

  Object.assign(tc, {
    to,
    retained: splice(main.retained, retained),
    retainedWithToParams: splice(main.retainedWithToParams, kept),
    exiting: tc.from.filter((node) => exitingNodes.has(node)),
    entering: to.filter((node) => enteringNodes.has(node)),
  });
}

/** Makes every region of one parallel state active in a single router. */
export class RegionsPlugin implements UIRouterPlugin {
  name: string;
  private readonly deregister: () => void;

  constructor(router: UIRouter, layout: RegionLayout) {
    this.name = `regions:${layout.name}`;

    // SAFETY: a hook registration returns its deregistration, typed as a bare Function
    this.deregister = router.transitionService.onCreate({}, (transition) => {
      spliceRegions(layout, transition);
    }) as () => void;
  }

  dispose() {
    this.deregister();
  }
}
