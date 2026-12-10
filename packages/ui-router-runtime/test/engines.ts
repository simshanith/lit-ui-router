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

// The modular runtime's engines (#2636) for @tools/router-oracle's harness.

// The suites' declarations type a function redirectTo's transition as
// EngineTransition, whose params() is narrower than the runtime's unknown
// values, so the runtime's registry and targets take them through a cast.

// SAFETY: the registry reads EngineState declarations as StateDeclarations; see above.
const asEngineRegistry = (registry: StateRegistry) =>
  registry as EngineRouter['stateRegistry'];

// SAFETY: as asEngineRegistry's, for TargetState's identifiers.
// oxlint-disable-next-line anti-slop/no-chained-type-assertions -- the runtime's class and the slice share no declared type
const EngineTargetState = TargetState as unknown as new (
  registry: StateRegistry,
  ...target: Parameters<EngineParts['target']>
) => ReturnType<EngineParts['target']>;

export const runtimeParts = (): EngineParts => {
  const stateRegistry = new StateRegistry();
  const hooks = new HookRegistry();

  return {
    stateRegistry: asEngineRegistry(stateRegistry),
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
      new EngineTargetState(stateRegistry, identifier, params, options),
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

export const runtimePipeline = (): PipelineKit => ({
  // SAFETY: the runtime's surface is this slice; its hook results are typed narrower.
  // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- the runtime's class and the slice share no declared type
  router: new UIRouter() as unknown as PipelineRouter,
  Rejection,
  RejectType,
  TargetState,
});

const stateTree = (): Partial<EngineRouter> => {
  const stateRegistry = new StateRegistry();

  return {
    stateRegistry: asEngineRegistry(stateRegistry),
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

/** Every engine under test; the oracle is the first. */
export const ENGINES: readonly RouterEngine[] = [
  oracle,
  runtimeStateTree,
  runtime,
];
