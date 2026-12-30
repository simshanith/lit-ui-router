import { registerHooks } from 'node:module';

import type { StickyStatesPlugin } from '@uirouter/sticky-states';
import * as core from '@uirouter/core';
import type { StateDeclaration, Transition, UIRouter } from '@uirouter/core';

import * as compat from '../src/compat.ts';
import { UrlMatcher } from '../src/url-matcher-factory.ts';

import { caseTrace, oracle, runtime, settle } from './engine-router.ts';
import type {
  CaseTrace,
  RouterEngine,
  RouterUnderTest,
} from './engine-router.ts';

/* oxlint-disable anti-slop/no-chained-type-assertions -- core's types and the runtime's share no declared type, and the ported cases are written against core's */

// Runs scenarios ported from @uirouter/core's own specs on core and on the
// runtime's ./compat entry, the one that claims core's whole surface. Kept
// apart from engine-router.ts: importing ./compat patches the shared classes.

/** The core classes the ported specs construct or test against. */
export type CoreClasses = Pick<
  typeof core,
  | 'Param'
  | 'PathNode'
  | 'Resolvable'
  | 'ResolveContext'
  | 'StateObject'
  | 'TargetState'
  | 'Transition'
  | 'UrlMatcher'
>;

/** The published plugin, its `@uirouter/core` import resolved to the engine's. */
type StickyPlugin = typeof StickyStatesPlugin;

export interface CoreSpecEngine extends RouterEngine {
  readonly classes: CoreClasses;
  readonly StickyStatesPlugin: StickyPlugin;
}

const STICKY_STATES = import.meta
  .resolve('@uirouter/sticky-states/lib-esm/stickyStates.js');

const ON_COMPAT = `${STICKY_STATES}?compat`;

registerHooks({
  resolve: (specifier, context, next) =>
    specifier === '@uirouter/core' && context.parentURL === ON_COMPAT
      ? next('../src/compat.ts', { ...context, parentURL: import.meta.url })
      : next(specifier, context),
});

const stickyStates = async (url: string): Promise<StickyPlugin> => {
  // SAFETY: both urls name the plugin's own module.
  const plugin = (await import(url)) as { StickyStatesPlugin: StickyPlugin };

  return plugin.StickyStatesPlugin;
};

export const coreOracle: CoreSpecEngine = {
  ...oracle,
  classes: core,
  StickyStatesPlugin: await stickyStates(STICKY_STATES),
};

export const compatRuntime: CoreSpecEngine = {
  ...runtime,
  name: 'runtime (./compat)',
  create(html5Mode) {
    const router = new compat.UIRouter();
    router.plugin(compat.memoryLocationPlugin, { html5Mode });
    router.plugin(compat.resolvesPlugin);
    router.plugin(compat.viewsPlugin);

    // SAFETY: compat's memory location sets urlService, its rules and the matcher factory.
    return router as RouterUnderTest;
  },
  // SAFETY: a case calls core's constructors; where the runtime's differ, that is what it records.
  classes: { ...compat, UrlMatcher } as unknown as CoreClasses,
  StickyStatesPlugin: await stickyStates(ON_COMPAT),
};

/** How the runtime departs from core in a case, until it matches. */
export interface Divergence {
  /** The issue that tracks or decided it, or the reason in words where none does. */
  readonly why: string;
  /** The runtime's own trace. */
  readonly trace: string[];
}

export interface CoreSpecCase {
  /** The upstream title: its nested `describe`s, then its `it`. */
  readonly label: string;
  /** Registered before the case runs. */
  readonly states?: StateDeclaration[];
  run(
    router: UIRouter,
    trace: CaseTrace,
    engine: CoreSpecEngine,
  ): void | Promise<void>;
  /** The trace, recorded from @uirouter/core 6.1.2. */
  readonly expected: string[];
  readonly diverges?: Divergence;
}

/** A case a factory builds, before its call site adds the traces. */
export type UnrecordedCase = Omit<CoreSpecCase, 'expected' | 'diverges'>;

/** The cases ported from one upstream spec file. */
export interface CoreSpec {
  readonly spec: string;
  readonly cases: readonly CoreSpecCase[];
}

/** Runs a case on a fresh router and returns its trace, ending with what it threw. */
export const runCoreSpec = async (
  engine: CoreSpecEngine,
  { states = [], run }: CoreSpecCase,
): Promise<string[]> => {
  const router = engine.create(true);
  const trace = caseTrace(engine, router);

  try {
    // SAFETY: the oracle's router is core's; compat's claims core's surface, which the cases check.
    const coreTyped = router as unknown as UIRouter;

    for (const state of states) coreTyped.stateRegistry.register({ ...state });

    await run(coreTyped, trace, engine);
    await settle();
  } catch (error) {
    trace.log('threw', error);
  }

  return trace.lines;
};

/** Core's `makeTransition`: a transition between two states, whatever is current. */
export const makeTransition = (
  { stateService, transitionService }: UIRouter,
  { classes }: CoreSpecEngine,
  from: string,
  to: string,
): Transition => {
  const path = stateService
    .target(from)
    .$state()
    .path.map((state) => new classes.PathNode(state));

  return transitionService.create(path, stateService.target(to));
};

export const names = (states: readonly { name?: string }[]): string =>
  states.map(({ name }) => name || '(root)').join(' ');

export const delay = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
