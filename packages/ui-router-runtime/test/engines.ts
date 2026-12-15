import { oracle } from '@tools/router-oracle/engines';
import type {
  Capability,
  EngineRouter,
  RouterEngine,
} from '@tools/router-oracle/engines';
import type { EngineParts } from '@tools/router-oracle/parts';
import type {
  PipelineKit,
  PipelineRouter,
} from '@tools/router-oracle/pipeline';

// The suites compare core's surface, so the runtime runs with ./compat's members in place.
import '../src/compat.ts';
import { Glob } from '../src/glob.ts';
import {
  HookRegistry,
  matchingHooks,
  TransitionHookPhase,
  TransitionHookScope,
} from '../src/hook-registry.ts';
import type { TreeChanges } from '../src/hook-registry.ts';
import { memoryLocationPlugin } from '../src/memory-location.ts';
import { Rejection, RejectType } from '../src/rejection.ts';
import { UIRouter } from '../src/router.ts';
import { StateRegistry } from '../src/state-tree.ts';
import type { StateObject } from '../src/state-tree.ts';
import { TargetState } from '../src/target-state.ts';
import { urlRulesPlugin } from '../src/rules.ts';
import { urlRulesOnFirstUse } from './engine-router.ts';

// The modular runtime's engines (#2636) for @tools/router-oracle's harness.

export const runtimeParts = (): EngineParts => {
  const stateRegistry = new StateRegistry();
  const hooks = new HookRegistry();

  return {
    stateRegistry,
    register: (event, criteria, callback, options) =>
      hooks[event](criteria, callback, options),
    getHooks: (event) => hooks.getHooks(event),
    events: (phase) => hooks._pluginapi._getEvents(phase),
    pathTypes: () => hooks._pluginapi._getPathTypes(),
    Rejection,
    RejectType,
    Glob,
    TransitionHookPhase,
    TransitionHookScope,
    target: (identifier, params, options) =>
      new TargetState(stateRegistry, identifier, params, options),
    isTargetDef: (value) => TargetState.isDef(value),
    stateObject: (name) => stateRegistry.matcher.find(name)!,
    buildHooks(name, tree) {
      const eventType = hooks._pluginapi
        ._getEvents()
        .find((type) => type.name === name)!;

      // SAFETY: the suites build tree changes from this registry's states.
      const changes = tree as TreeChanges<{ state: StateObject }>;

      return matchingHooks([hooks], eventType, changes).map(
        ({ hook, node }) => ({
          hook,
          state:
            eventType.criteriaMatchPath.scope === TransitionHookScope.STATE
              ? node.state.name
              : null,
        }),
      );
    },
  };
};

export const runtimePipeline = (): PipelineKit => {
  const router = new UIRouter();
  router.plugin(urlRulesPlugin);

  return {
    // SAFETY: the runtime's surface is this slice; its hook results are typed narrower.
    // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- the runtime's class and the slice share no declared type
    router: router as unknown as PipelineRouter,
    Rejection,
    RejectType,
    TargetState,
  };
};

const stateTree = (): Partial<EngineRouter> => {
  const stateRegistry = new StateRegistry();

  return {
    stateRegistry: stateRegistry satisfies EngineRouter['stateRegistry'],
    dispose: () => stateRegistry.dispose(),
  };
};

/** The modular runtime (#2636) as R1 left it: the bare state tree. */
export const runtimeStateTree = {
  name: 'runtime state tree',
  capabilities: new Set<Capability>(['stateTree']),
  // SAFETY: gate() skips every case that reaches past the state registry.
  create: () => stateTree() as EngineRouter,
} satisfies RouterEngine;

/** The modular runtime (#2636): its router, with the memory location and url rules plugins. */
export const runtime = {
  name: 'runtime',
  capabilities: new Set<Capability>([
    'stateTree',
    'rejection',
    'targetState',
    'hookRegistry',
    'pipeline',
    'transitions',
    'href',
    'urlRules',
    'urlRuleFunctions',
  ]),
  create() {
    const router = new UIRouter();
    router.plugin(memoryLocationPlugin, { html5Mode: true });
    router.plugin(urlRulesPlugin);

    // SAFETY: the plugins set urlService and its rules; listen() is Milestone 2, which gate() skips.
    // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- the runtime's optional urlService and the slice share no declared type
    return router as unknown as EngineRouter;
  },
  Rejection,
  RejectType,
  // SAFETY: the runtime types params `unknown`; the suites only pass strings.
  // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- as above
  TargetState: TargetState as unknown as RouterEngine['TargetState'],
  parts: runtimeParts,
  pipeline: runtimePipeline,
} satisfies RouterEngine;

/** The runtime with `urlRulesPlugin` installed before the location. */
export const runtimeUrlRulesFirst = {
  ...runtime,
  name: 'runtime (url rules first)',
  create() {
    const router = new UIRouter();
    router.plugin(urlRulesPlugin);
    router.plugin(memoryLocationPlugin, { html5Mode: true });

    // SAFETY: as runtime's.
    // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- as runtime's
    return router as unknown as EngineRouter;
  },
} satisfies RouterEngine;

/** The runtime with `urlRulesPlugin` installed after the suite registers its states. */
export const runtimeUrlRulesLate = {
  ...runtime,
  name: 'runtime (url rules after states)',
  create() {
    const router = new UIRouter();
    router.plugin(memoryLocationPlugin, { html5Mode: true });
    urlRulesOnFirstUse(router);

    // SAFETY: as runtime's; the first read past the state registry installs url rules.
    // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- as runtime's
    return router as unknown as EngineRouter;
  },
} satisfies RouterEngine;

/** Every engine under test; the oracle is the first. */
export const ENGINES: readonly RouterEngine[] = [
  oracle,
  runtimeStateTree,
  runtime,
  runtimeUrlRulesFirst,
  runtimeUrlRulesLate,
];
