import {
  memoryLocationPlugin,
  Rejection,
  RejectType,
  servicesPlugin,
  TargetState,
  UIRouter,
} from '@uirouter/core';
import type {
  RawParams,
  StateDeclaration,
  StateObject,
  Transition,
} from '@uirouter/core';

// The engine-parametrized differential harness (#2636): every engine runs the
// same scenario, and its trace must equal the one recorded from @uirouter/core.

/** The drop-in surface an engine's router exposes: @uirouter/core's own. */
export type EngineRouter = Pick<
  UIRouter,
  | 'dispose'
  | 'globals'
  | 'stateRegistry'
  | 'stateService'
  | 'transitionService'
  | 'urlService'
>;

export interface RouterEngine {
  readonly name: string;
  /** A fresh router on in-memory location services. */
  create(): EngineRouter;
  readonly Rejection: typeof Rejection;
  readonly RejectType: typeof RejectType;
  readonly TargetState: typeof TargetState;
}

export const oracle: RouterEngine = {
  name: '@uirouter/core',
  create() {
    const router = new UIRouter();
    router.plugin(servicesPlugin);
    router.plugin(memoryLocationPlugin);

    return router;
  },
  Rejection,
  RejectType,
  TargetState,
};

/** Every engine under test; the oracle is the first. */
export const ENGINES: readonly RouterEngine[] = [oracle];

const TRANSITION_HOOKS = [
  'onBefore',
  'onStart',
  'onFinish',
  'onSuccess',
] as const;

const STATE_HOOKS = ['onExit', 'onRetain', 'onEnter'] as const;

export type HookName =
  | (typeof TRANSITION_HOOKS)[number]
  | (typeof STATE_HOOKS)[number]
  | 'onError';

export interface RouterSnapshot {
  current: string | undefined;
  params: RawParams;
  url: string;
}

/** What a `go()` rejects with, or the default error handler receives. */
export type Failure = Rejection | Error;

export interface TraceRecorder {
  /** `#<n> <event>` lines in the order they happened; `n` counts transitions from 1. */
  readonly events: string[];
  log(event: string, trans?: Transition): void;
  /** Records how a `go()`/`transitionTo()` promise settled. */
  outcome(name: string, promise: Promise<StateObject>): Promise<void>;
  /** Waits until no transition is running. */
  settle(): Promise<void>;
  snapshot(): RouterSnapshot;
}

// Rejection ids count per process, so a stringified rejection drops its id.
const unnumbered = (message: string) => message.replace(/\$id: \d+/g, '$id: N');

const stateName = (state: StateDeclaration | StateObject | undefined) =>
  state ? state.name || '(root)' : '?';

export interface RecorderOptions {
  /** The phases the recorder logs, each matching every transition; default all eight. */
  hooks?: readonly HookName[];
}

/**
 * Registers a recording hook on each transition phase and replaces the
 * default error handler, so every engine reports the same trace shape.
 */
export const recordTrace = (
  engine: RouterEngine,
  router: EngineRouter,
  {
    hooks = [...TRANSITION_HOOKS, ...STATE_HOOKS, 'onError'],
  }: RecorderOptions = {},
): TraceRecorder => {
  const events: string[] = [];
  const ids = new Map<number, number>();

  const label = (trans: Transition) => {
    let id = ids.get(trans.$id);

    if (id === undefined) {
      id = ids.size + 1;
      ids.set(trans.$id, id);
    }

    return `#${id}`;
  };

  const describe = (failure: Failure): string => {
    if (failure instanceof Error) return `Error ${unnumbered(failure.message)}`;

    const type =
      failure.type === engine.RejectType.SUPERSEDED && failure.redirected
        ? 'REDIRECTED'
        : engine.RejectType[failure.type];

    const detail: unknown = failure.detail;

    if (detail === undefined) return type;

    if (detail instanceof engine.TargetState)
      return `${type} ${detail.name()} ${JSON.stringify(detail.params())}`;

    if (detail instanceof Error) return `${type} ${unnumbered(detail.message)}`;

    return `${type} ${JSON.stringify(detail)}`;
  };

  const log = (event: string, trans?: Transition) => {
    events.push(trans ? `${label(trans)} ${event}` : event);
  };

  const { transitionService, stateService, globals, urlService } = router;

  for (const hook of TRANSITION_HOOKS) {
    if (!hooks.includes(hook)) continue;

    transitionService[hook]({}, (trans) => {
      log(
        `${hook} ${stateName(trans.from())}->${stateName(trans.to())}`,
        trans,
      );
    });
  }

  for (const hook of STATE_HOOKS) {
    if (!hooks.includes(hook)) continue;

    transitionService[hook]({}, (trans, state) => {
      log(`${hook} ${stateName(state)}`, trans);
    });
  }

  if (hooks.includes('onError')) {
    transitionService.onError({}, (trans) => {
      log(`onError ${describe(trans.error())}`, trans);
    });
  }

  stateService.defaultErrorHandler((failure: Failure) => {
    log(`defaultErrorHandler ${describe(failure)}`);
  });

  return {
    events,
    log,
    async outcome(name, promise) {
      try {
        log(`${name} resolved ${stateName(await promise)}`);
      } catch (error) {
        if (!(error instanceof engine.Rejection || error instanceof Error))
          throw error;

        log(`${name} rejected ${describe(error)}`);
      }
    },
    async settle() {
      for (let i = 0; i < 50; i++) {
        await delay();

        if (!globals.transition) return;
      }

      throw new Error('a transition never settled');
    },
    snapshot() {
      return {
        current: globals.current.name,
        params: Object.fromEntries(Object.entries(globals.params)),
        url: urlService.url(),
      };
    },
  };
};

/** Resolves after `ms` on the macrotask queue: an async hook's body. */
export const delay = (ms = 0): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));
