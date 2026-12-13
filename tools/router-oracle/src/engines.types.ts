import type {
  EngineParams,
  EngineRejection,
  EngineRouter,
  EngineState,
  EngineStateRef,
  EngineTargetState,
  EngineTransition,
  RouterEngine,
} from './engines.ts';

// Compile-time only: a core-free engine, plain classes without
// @uirouter/core's private fields, satisfies the harness types.

class StubTargetState implements EngineTargetState {
  readonly #state: string;
  readonly #params: EngineParams;

  constructor(state: string, params: EngineParams = {}) {
    this.#state = state;
    this.#params = params;
  }

  name() {
    return this.#state;
  }

  params() {
    return this.#params;
  }

  valid() {
    return true;
  }

  exists() {
    return true;
  }

  error() {
    return undefined;
  }
}

class StubRejection implements EngineRejection {
  readonly type: number;

  constructor(type: number) {
    this.type = type;
  }
}

class StubTransition implements EngineTransition {
  readonly $id = 1;
  readonly #root: EngineStateRef = { name: '' };
  readonly promise = Promise.resolve(this.#root);

  from() {
    return this.#root;
  }

  to() {
    return this.#root;
  }

  exiting() {
    return [];
  }

  retained() {
    return [this.#root];
  }

  entering() {
    return [];
  }

  params() {
    return {};
  }

  error() {
    return undefined;
  }

  redirectedFrom() {
    return null;
  }

  originalTransition() {
    return this;
  }

  options() {
    return { source: 'unknown' };
  }
}

const register = () => undefined;

class StubRouter implements EngineRouter {
  #states: EngineState[] = [{ name: '' }];

  readonly globals = {
    current: { name: '' },
    params: {},
    transition: new StubTransition(),
  };

  readonly stateRegistry = {
    root: () => ({ name: '' }),
    register: (state: EngineState) => {
      this.#states.push(state);

      return { name: state.name ?? '' };
    },
    // SAFETY: one function serves both overloads, branching on whether a name is given.
    get: ((name?: string) =>
      name === undefined
        ? this.#states
        : (this.#states.find((state) => state.name === name) ??
          null)) as EngineRouter['stateRegistry']['get'],
    deregister: () => [],
    onStatesChanged: () => () => undefined,
    dispose: () => undefined,
  };

  readonly stateService = {
    go: () => Promise.resolve(this.globals.current),
    target: (name: string, params?: EngineParams) =>
      new StubTargetState(name, params),
    href: () => null,
    is: () => undefined,
    includes: () => undefined,
    defaultErrorHandler: () => undefined,
    onInvalid: register,
  };

  readonly transitionService = {
    onBefore: register,
    onStart: register,
    onFinish: register,
    onSuccess: register,
    onError: register,
    onExit: register,
    onRetain: register,
    onEnter: register,
  };

  readonly urlService = {
    url: () => '',
    sync: () => undefined,
    listen: () => undefined,
    parts: () => ({ path: '' }),
    match: () => undefined,
    rules: { when: register, otherwise: () => undefined },
  };

  dispose() {
    this.#states = [];
  }
}

export const stub = {
  name: 'stub',
  capabilities: new Set(['stateTree'] as const),
  create: () => new StubRouter(),
  Rejection: StubRejection,
  RejectType: { SUPERSEDED: 2, 2: 'SUPERSEDED' },
  TargetState: StubTargetState,
} satisfies RouterEngine;
