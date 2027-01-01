import {
  UIRouter as CoreRouter,
  ViewService as CoreViewService,
} from '@uirouter/core';

import { coreRouter } from '@tools/router-oracle/core-router';

import { memoryLocationPlugin } from '../src/memory-location.ts';
import { resolvesPlugin } from '../src/resolve-context.ts';
import { UIRouter } from '../src/router.ts';
import { urlRulesPlugin } from '../src/rules.ts';
import type { StateDeclaration, StateObject } from '../src/state-tree.ts';
import { tracePlugin } from '../src/trace-plugin.ts';
import type { Trace } from '../src/trace-plugin.ts';
import { ViewService, viewsPlugin } from '../src/view-service.ts';
import type {
  ActiveUIView,
  BuilderFunction,
  ViewConfig,
  _ViewDeclaration,
} from '../src/view-service.ts';

import { settle } from './engine-router.ts';

/* oxlint-disable anti-slop/no-chained-type-assertions -- core's router type and the runtime's share no declared type; a case drives the surface both have */

// The trace half of the #2636 oracle: one scenario runs on core, with its
// built-in trace, and on the runtime with tracePlugin, and each records what
// it writes to the console.

/** A router with the plugins core builds in, and its tracer. */
export interface TraceKit {
  readonly router: UIRouter & { readonly viewService: ViewService };
  readonly trace: Trace;
  /** A `ui-view` that reports each config it takes, as lit-ui-router's does. */
  uiView(name?: string): ActiveUIView;
}

export interface TraceEngine {
  readonly name: string;
  create(): TraceKit;
}

type ViewsState = StateObject & {
  views?: Record<string, _ViewDeclaration>;
};

const VIEW_TYPE = 'test';

// A declared view per state, normalized as a framework's 'views' builder does.
const viewsBuilder =
  (normalize: typeof ViewService.normalizeUIViewTarget): BuilderFunction =>
  (state) => {
    const views: Record<string, _ViewDeclaration> = {};
    // SAFETY: a state declaration may carry a 'views' map; absent reads as none.
    const declared = (state as ViewsState).self.views ?? {};

    for (const [name, decl] of Object.entries(declared)) {
      const { uiViewName, uiViewContextAnchor } = normalize(state, name);

      views[name] = {
        ...decl,
        $name: name,
        $type: VIEW_TYPE,
        $context: state,
        $uiViewName: uiViewName,
        $uiViewContextAnchor: uiViewContextAnchor,
      };
    }

    return views;
  };

export const traceKit = (
  router: TraceKit['router'],
  trace: Trace,
): TraceKit => {
  let configId = 0;
  let viewId = 0;

  router.viewService._pluginapi._viewConfigFactory(
    VIEW_TYPE,
    (path, viewDecl): ViewConfig => ({
      $id: configId++,
      viewDecl,
      path,
      loaded: true,
      load() {
        return Promise.resolve(this);
      },
    }),
  );

  return {
    router,
    trace,
    uiView(name = '$default') {
      const uiView: ActiveUIView = {
        $type: VIEW_TYPE,
        id: viewId++,
        name,
        fqn: name,
        config: undefined,
        creationContext: router.stateRegistry.root(),
        configUpdated(config) {
          if (config && config !== uiView.config)
            router.trace?.traceUIViewConfigUpdated(
              uiView,
              config.viewDecl.$context!,
            );

          uiView.config = config;
        },
      };

      return uiView;
    },
  };
};

export const coreTrace: TraceEngine = {
  name: '@uirouter/core',
  create() {
    const router = coreRouter(true);

    router.stateRegistry.decorator(
      'views',
      // SAFETY: the builder reads only what both cores' states carry.
      viewsBuilder(
        CoreViewService.normalizeUIViewTarget,
      ) as unknown as Parameters<CoreRouter['stateRegistry']['decorator']>[1],
    );

    // SAFETY: core's router and trace have every member the cases use.
    return traceKit(
      router as unknown as TraceKit['router'],
      router.trace as unknown as Trace,
    );
  },
};

export const runtimeTrace: TraceEngine = {
  name: 'runtime',
  create() {
    const router = new UIRouter();
    router.plugin(memoryLocationPlugin, { html5Mode: true });
    router.plugin(urlRulesPlugin);
    router.plugin(resolvesPlugin);
    const { viewService } = router.plugin(viewsPlugin);
    const { trace } = router.plugin(tracePlugin);

    router.stateRegistry.decorator(
      'views',
      viewsBuilder(ViewService.normalizeUIViewTarget),
    );

    return traceKit(Object.assign(router, { viewService }), trace);
  },
};

export interface TraceCase {
  readonly label: string;
  readonly states: readonly StateDeclaration[];
  run(kit: TraceKit): void | Promise<void>;
  /** What core writes to the console. */
  readonly expected: readonly string[];
  /** What the runtime writes, where public hooks can't give core's lines. */
  readonly runtime?: {
    readonly why: string;
    readonly lines: readonly string[];
  };
}

// Ids that count across a process: a router's, and a rejection's.
const stable = (line: string): string =>
  line
    .replace(/^(Transition #\d+)-\d+/, '$1-R')
    .replace(/Rejection\(\$id: \d+/g, 'Rejection($id: N')
    .replace(/UIRouter instance #\d+/, 'UIRouter instance #R');

/** Runs `fn` and returns what it wrote to the console: each log line, each table and each warning. */
export const captureConsole = async (
  fn: () => void | Promise<void>,
): Promise<string[]> => {
  const lines: string[] = [];
  const { log, table, warn } = console;

  console.log = (...data: unknown[]) => {
    lines.push(stable(data.join(' ')));
  };

  console.table = (...data: unknown[]) => {
    lines.push(`table ${JSON.stringify(data[0])}`);
  };

  console.warn = (...data: unknown[]) => {
    lines.push(`warn ${data.join(' ')}`);
  };

  try {
    await fn();
    await settle();
  } finally {
    Object.assign(console, { log, table, warn });
  }

  return lines;
};

/** Runs a case on a fresh router and returns the console lines it wrote. */
export const runTraceCase = async (
  engine: TraceEngine,
  { states, run }: TraceCase,
): Promise<string[]> => {
  const made = engine.create();

  // The engines' default handlers log a failure; the cases read the trace.
  made.router.stateService.defaultErrorHandler(() => undefined);

  for (const state of states) made.router.stateRegistry.register({ ...state });

  try {
    return await captureConsole(() => run(made));
  } finally {
    // Core's tracer is one per process.
    made.trace.disable();
    made.router.dispose();
  }
};

const delay = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 0);
  });

const ignore = (): undefined => undefined;

const DEFAULT_VIEW = '[ui-view#0 test:$default ($default@(root))]';

const SYNC_EMPTY = 'table [{"uiview component fqn":"$default"}]';

const pairedWith = (state: string): string =>
  `table [{"uiview component fqn":"$default","view config state (view name)":"${state}: ($default)"}]`;

export const TRACE_CASES: readonly TraceCase[] = [
  {
    label: 'TRANSITION logs each start and success',
    states: [{ name: 'home' }, { name: 'about', params: { id: null } }],
    async run({ router, trace }) {
      trace.enable('TRANSITION');
      await router.stateService.go('home');
      await router.stateService.go('about', { id: 'a' });
    },
    expected: [
      `Transition #0-R: Started  -> "Transition#0( ''{} -> 'home'{} )"`,
      `Transition #0-R: <- Success  "Transition#0( ''{} -> 'home'{} )", final state: home`,
      `Transition #1-R: Started  -> "Transition#1( 'home'{} -> 'about'{"id":"a"} )"`,
      `Transition #1-R: <- Success  "Transition#1( 'home'{} -> 'about'{"id":"a"} )", final state: about`,
    ],
  },
  {
    label: 'TRANSITION logs an ignored transition, by number',
    states: [{ name: 'home' }],
    async run({ router, trace }) {
      await router.stateService.go('home');
      trace.enable(1);
      await router.stateService.go('home');
    },
    expected: [
      `Transition #1-R: Ignored  <> "Transition#1( 'home'{} -> 'home'{} )"`,
      `Transition #1-R: <- Rejected "Transition#1( 'home'{} -> 'home'{} )", reason: Transition Rejection($id: N type: 5, message: The transition was ignored, detail: undefined)`,
    ],
  },
  {
    label:
      'TRANSITION logs a rejection: a hook that throws, one that aborts, and one that throws before the start',
    states: [{ name: 'throws' }, { name: 'aborts' }, { name: 'throwsBefore' }],
    async run({ router: { stateService, transitionService }, trace }) {
      trace.enable('TRANSITION');
      transitionService.onEnter({ entering: 'throws' }, () => {
        throw new Error('boom');
      });
      transitionService.onStart({ to: 'aborts' }, () => false);
      transitionService.onBefore({ to: 'throwsBefore' }, () => {
        throw new Error('early');
      });
      await stateService.go('throws').catch(ignore);
      await stateService.go('aborts').catch(ignore);
      await stateService.go('throwsBefore').catch(ignore);
    },
    expected: [
      `Transition #0-R: Started  -> "Transition#0( ''{} -> 'throws'{} )"`,
      `Transition #0-R: <- Rejected "Transition#0( ''{} -> 'throws'{} )", reason: Transition Rejection($id: N type: 6, message: The transition errored, detail: Error: boom)`,
      `Transition #1-R: Started  -> "Transition#1( ''{} -> 'aborts'{} )"`,
      `Transition #1-R: <- Rejected "Transition#1( ''{} -> 'aborts'{} )", reason: Transition Rejection($id: N type: 3, message: The transition has been aborted, detail: Hook aborted transition)`,
      `Transition #2-R: <- Rejected "Transition#2( ''{} -> 'throwsBefore'{} )", reason: Transition Rejection($id: N type: 6, message: The transition errored, detail: Error: early)`,
    ],
  },
  {
    label: 'TRANSITION logs a redirect as a rejection and a new transition',
    states: [{ name: 'home' }, { name: 'old', redirectTo: 'home' }],
    async run({ router, trace }) {
      trace.enable('TRANSITION');
      await router.stateService.go('old');
    },
    expected: [
      `Transition #0-R: Started  -> "Transition#0( ''{} -> 'old'{} )"`,
      `Transition #0-R: <- Rejected "Transition#0( ''{} -> 'old'{} )", reason: Transition Rejection($id: N type: 2, message: The transition has been superseded by a different transition, detail: 'home'{"#":"null"})`,
      `Transition #1-R: Started  -> "Transition#1( ''{} -> 'home'{} )"`,
      `Transition #1-R: <- Success  "Transition#1( ''{} -> 'home'{} )", final state: home`,
    ],
    runtime: {
      why: "the reason is Rejection#toString(), and a target's toString() is compat only",
      lines: [
        `Transition #0-R: Started  -> "Transition#0( ''{} -> 'old'{} )"`,
        `Transition #0-R: <- Rejected "Transition#0( ''{} -> 'old'{} )", reason: Transition Rejection($id: N type: 2, message: The transition has been superseded by a different transition, detail: {})`,
        `Transition #1-R: Started  -> "Transition#1( ''{} -> 'home'{} )"`,
        `Transition #1-R: <- Success  "Transition#1( ''{} -> 'home'{} )", final state: home`,
      ],
    },
  },
  {
    label: 'TRANSITION logs the start of a transition a newer one supersedes',
    states: [{ name: 'home' }, { name: 'slow' }],
    async run({ router: { stateService, transitionService }, trace }) {
      trace.enable('TRANSITION');
      transitionService.onStart({ to: 'slow' }, delay);
      const slow = stateService.go('slow').catch(ignore);
      await stateService.go('home');
      await slow;
    },
    expected: [
      `Transition #0-R: Started  -> "Transition#0( ''{} -> 'slow'{} )"`,
      `Transition #1-R: Started  -> "Transition#1( ''{} -> 'home'{} )"`,
      `Transition #0-R: <- Rejected "Transition#0( ''{} -> 'slow'{} )", reason: Transition Rejection($id: N type: 2, message: The transition has been superseded by a different transition, detail: Transition#1( ''{} -> 'home'{} ))`,
      `Transition #1-R: <- Success  "Transition#1( ''{} -> 'home'{} )", final state: home`,
    ],
    runtime: {
      why: "the reason is Rejection#toString(), and a transition's toString() is compat only",
      lines: [
        `Transition #0-R: Started  -> "Transition#0( ''{} -> 'slow'{} )"`,
        `Transition #1-R: Started  -> "Transition#1( ''{} -> 'home'{} )"`,
        `Transition #0-R: <- Rejected "Transition#0( ''{} -> 'slow'{} )", reason: Transition Rejection($id: N type: 2, message: The transition has been superseded by a different transition, detail: [object Object])`,
        `Transition #1-R: <- Success  "Transition#1( ''{} -> 'home'{} )", final state: home`,
      ],
    },
  },
  {
    label:
      'TRANSITION and RESOLVE log the end of a transition a go to the current state aborts',
    states: [{ name: 'home' }],
    async run({ router: { stateRegistry, stateService }, trace }) {
      let loading!: () => void;
      let release!: (value: string) => void;

      const atLoad = new Promise<void>((resolve) => {
        loading = resolve;
      });

      const late = new Promise<string>((resolve) => {
        release = resolve;
      });

      const resolveFn = () => {
        loading();

        return late;
      };

      stateRegistry.register({
        name: 'slow',
        resolve: [{ token: 'late', deps: [], resolveFn }],
      });
      await stateService.go('home');
      trace.enable('TRANSITION', 'RESOLVE');
      const slow = stateService.go('slow').catch(ignore);
      await atLoad;
      await stateService.go('home');
      release('L');
      await slow;
    },
    expected: [
      `Transition #1-R: Started  -> "Transition#1( 'home'{} -> 'slow'{} )"`,
      'Transition #1-R:         Resolving [object Object],[object Object] (EAGER)',
      'Transition #1-R:         Resolving [object Object],[object Object] (LAZY)',
      `Transition #2-R: Ignored  <> "Transition#2( 'home'{} -> 'home'{} )"`,
      `Transition #2-R: <- Rejected "Transition#2( 'home'{} -> 'home'{} )", reason: Transition Rejection($id: N type: 5, message: The transition was ignored, detail: undefined)`,
      'Transition #1-R:               <- Resolved  Resolvable(token: "late", requires: []) to: "L"',
      `Transition #1-R: <- Rejected "Transition#1( 'home'{} -> 'slow'{} )", reason: Transition Rejection($id: N type: 3, message: The transition has been aborted, detail: undefined)`,
    ],
    runtime: {
      why: "a path prints its state names, where core's nodes print as [object Object]",
      lines: [
        `Transition #1-R: Started  -> "Transition#1( 'home'{} -> 'slow'{} )"`,
        'Transition #1-R:         Resolving (root),slow (EAGER)',
        'Transition #1-R:         Resolving (root),slow (LAZY)',
        `Transition #2-R: Ignored  <> "Transition#2( 'home'{} -> 'home'{} )"`,
        `Transition #2-R: <- Rejected "Transition#2( 'home'{} -> 'home'{} )", reason: Transition Rejection($id: N type: 5, message: The transition was ignored, detail: undefined)`,
        'Transition #1-R:               <- Resolved  Resolvable(token: "late", requires: []) to: "L"',
        `Transition #1-R: <- Rejected "Transition#1( 'home'{} -> 'slow'{} )", reason: Transition Rejection($id: N type: 3, message: The transition has been aborted, detail: undefined)`,
      ],
    },
  },
  {
    label:
      'TRANSITION logs the rejection of an abstract target and of an invalid param',
    states: [
      { name: 'abs', abstract: true },
      { name: 'typed', params: { id: { type: 'int', value: null } } },
    ],
    async run({ router: { stateService }, trace }) {
      trace.enable('TRANSITION');
      await stateService.go('abs').catch(ignore);
      await stateService.go('typed', { id: 'zz' }).catch(ignore);
    },
    expected: [
      `Transition #0-R: <- Rejected "Transition#0( ''{} -> (X) 'abs'{} )", reason: Transition Rejection($id: N type: 6, message: The transition errored, detail: Error: Transition Rejection($id: N type: 4, message: This transition is invalid, detail: Cannot transition to abstract state 'abs'))`,
      `Transition #1-R: <- Rejected "Transition#1( ''{} -> (X) 'typed'{"id":null} )", reason: Transition Rejection($id: N type: 6, message: The transition errored, detail: Error: Transition Rejection($id: N type: 4, message: This transition is invalid, detail: The following parameter values are not valid for state 'typed': [id:null]))`,
    ],
    runtime: {
      why: 'the plugin reads the reason once the transition has settled, where core logs it just before',
      lines: [
        `Transition #0-R: <- Rejected "Transition#0( ''{} -> 'abs'{} )", reason: Transition Rejection($id: N type: 4, message: This transition is invalid, detail: Cannot transition to abstract state 'abs')`,
        `Transition #1-R: <- Rejected "Transition#1( ''{} -> 'typed'{"id":null} )", reason: Transition Rejection($id: N type: 4, message: This transition is invalid, detail: The following parameter values are not valid for state 'typed': [id:null])`,
      ],
    },
  },
  {
    label:
      'TRANSITION and RESOLVE log a transition superseded while it exits a state',
    states: [{ name: 'home' }, { name: 'slow' }, { name: 'other' }],
    async run({ router: { stateService, transitionService }, trace }) {
      let release!: () => void;

      const held = new Promise<void>((resolve) => {
        release = resolve;
      });

      await stateService.go('home');
      transitionService.onExit({ exiting: 'home' }, () => held);
      trace.enable('TRANSITION', 'RESOLVE');
      const slow = stateService.go('slow').catch(ignore);
      await settle();
      const other = stateService.go('other');
      await settle();
      release();
      await slow;
      await other;
    },
    expected: [
      `Transition #1-R: Started  -> "Transition#1( 'home'{} -> 'slow'{} )"`,
      `Transition #1-R:         Resolving [object Object],[object Object] (EAGER)`,
      `Transition #2-R: Started  -> "Transition#2( 'home'{} -> 'other'{} )"`,
      `Transition #2-R:         Resolving [object Object],[object Object] (EAGER)`,
      `Transition #2-R:         Resolving [object Object],[object Object] (LAZY)`,
      `Transition #1-R: <- Rejected "Transition#1( 'home'{} -> 'slow'{} )", reason: Transition Rejection($id: N type: 2, message: The transition has been superseded by a different transition, detail: Transition#2( 'home'{} -> 'other'{} ))`,
      `Transition #2-R:         Resolving [object Object],[object Object] (LAZY)`,
      `Transition #2-R: <- Success  "Transition#2( 'home'{} -> 'other'{} )", final state: other`,
    ],
    runtime: {
      why: "the plugin's RESOLVE hooks add steps to a transition, so its rejection comes later, and a path and a detail print as above",
      lines: [
        `Transition #1-R: Started  -> "Transition#1( 'home'{} -> 'slow'{} )"`,
        `Transition #1-R:         Resolving (root),slow (EAGER)`,
        `Transition #2-R: Started  -> "Transition#2( 'home'{} -> 'other'{} )"`,
        `Transition #2-R:         Resolving (root),other (EAGER)`,
        `Transition #2-R:         Resolving (root),other (LAZY)`,
        `Transition #2-R:         Resolving (root),other (LAZY)`,
        `Transition #1-R: <- Rejected "Transition#1( 'home'{} -> 'slow'{} )", reason: Transition Rejection($id: N type: 2, message: The transition has been superseded by a different transition, detail: [object Object])`,
        `Transition #2-R: <- Success  "Transition#2( 'home'{} -> 'other'{} )", final state: other`,
      ],
    },
  },
  {
    label:
      'RESOLVE logs each path fetched and each value: eager, lazy, a literal with data, and one the transition does not wait for',
    states: [
      {
        name: 'parent',
        resolvePolicy: { when: 'EAGER' },
        resolve: [{ token: 'eager', deps: [], resolveFn: () => 'E' }],
      },
      {
        name: 'parent.child',
        resolve: [
          {
            token: 'lazy',
            deps: ['eager'],
            resolveFn: (eager: string) => ({ from: eager }),
          },
          {
            token: 'later',
            deps: [],
            policy: { async: 'NOWAIT' },
            resolveFn: () => delay().then(() => 'L'),
          },
          { token: 'given', deps: [], data: 'D', resolveFn: () => 'D' },
        ],
      },
    ],
    async run({ router, trace }) {
      trace.enable('RESOLVE');
      await router.stateService.go('parent.child');
    },
    expected: [
      'Transition #0-R:         Resolving [object Object],[object Object],[object Object] (EAGER)',
      'Transition #0-R:               <- Resolved  Resolvable(token: "eager", requires: []) to: "E"',
      'Transition #0-R:         Resolving [object Object],[object Object] (LAZY)',
      'Transition #0-R:         Resolving [object Object],[object Object],[object Object] (LAZY)',
      'Transition #0-R:               <- Resolved  Resolvable(token: "lazy", requires: ["eager"]) to: {"from":"E"}',
      'Transition #0-R:               <- Resolved  Resolvable(token: "given", requires: []) to: "D"',
      'Transition #0-R:         Resolving [object Object],[object Object],[object Object] (LAZY)',
      'Transition #0-R:               <- Resolved  Resolvable(token: "later", requires: []) to: "L"',
    ],
    runtime: {
      why: "a path prints its state names, where core's nodes print as [object Object]",
      lines: [
        'Transition #0-R:         Resolving (root),parent,parent.child (EAGER)',
        'Transition #0-R:               <- Resolved  Resolvable(token: "eager", requires: []) to: "E"',
        'Transition #0-R:         Resolving (root),parent (LAZY)',
        'Transition #0-R:         Resolving (root),parent,parent.child (LAZY)',
        'Transition #0-R:               <- Resolved  Resolvable(token: "lazy", requires: ["eager"]) to: {"from":"E"}',
        'Transition #0-R:               <- Resolved  Resolvable(token: "given", requires: []) to: "D"',
        'Transition #0-R:         Resolving (root),parent,parent.child (LAZY)',
        'Transition #0-R:               <- Resolved  Resolvable(token: "later", requires: []) to: "L"',
      ],
    },
  },
  {
    label:
      'RESOLVE logs what resolved beside a failed resolve, clips a long value, and leaves a retained value out',
    states: [
      {
        name: 'parent',
        resolve: [{ token: 'kept', deps: [], resolveFn: () => 'K' }],
      },
      {
        name: 'parent.fails',
        resolve: [
          {
            token: 'bad',
            deps: [],
            resolveFn: () => Promise.reject(new Error('nope')),
          },
          { token: 'long', deps: [], resolveFn: () => 'x'.repeat(300) },
        ],
      },
    ],
    async run({ router, trace }) {
      await router.stateService.go('parent');
      trace.enable('RESOLVE');
      await router.stateService.go('parent.fails').catch(ignore);
    },
    expected: [
      'Transition #1-R:         Resolving [object Object],[object Object],[object Object] (EAGER)',
      'Transition #1-R:         Resolving [object Object],[object Object],[object Object] (LAZY)',
      `Transition #1-R:               <- Resolved  Resolvable(token: "long", requires: []) to: "${'x'.repeat(196)}...`,
    ],
    runtime: {
      why: "a path prints its state names, where core's nodes print as [object Object]",
      lines: [
        'Transition #1-R:         Resolving (root),parent,parent.fails (EAGER)',
        'Transition #1-R:         Resolving (root),parent,parent.fails (LAZY)',
        `Transition #1-R:               <- Resolved  Resolvable(token: "long", requires: []) to: "${'x'.repeat(196)}...`,
      ],
    },
  },
  {
    label:
      'TRANSITION logs the rejection of a transition its router is disposed under',
    states: [{ name: 'home' }],
    async run({ router, trace }) {
      trace.enable('TRANSITION');
      router.transitionService.onStart({}, () => {
        router.dispose();
      });
      await router.stateService.go('home').catch(() => undefined);
    },
    expected: [
      `Transition #0-R: Started  -> "Transition#0( ''{} -> 'home'{} )"`,
      `Transition #0-R: <- Rejected "Transition#0( ''{} -> 'home'{} )", reason: Transition Rejection($id: N type: 3, message: The transition has been aborted, detail: UIRouter instance #R has been stopped (disposed))`,
    ],
  },
  {
    label: 'disable() during a transition stops its lines',
    states: [{ name: 'home' }],
    async run({ router, trace }) {
      trace.enable('TRANSITION');
      router.transitionService.onStart({}, () => {
        trace.disable('TRANSITION');
      });
      await router.stateService.go('home');
    },
    expected: [
      `Transition #0-R: Started  -> "Transition#0( ''{} -> 'home'{} )"`,
    ],
  },
  {
    label: 'enable() during a transition logs the rest of it',
    states: [{ name: 'home' }, { name: 'about' }],
    async run({ router, trace }) {
      const off = router.transitionService.onStart({}, () => {
        trace.enable('TRANSITION');
      });

      await router.stateService.go('home');
      off();
      await router.stateService.go('about');
    },
    expected: [
      `Transition #0-R: <- Success  "Transition#0( ''{} -> 'home'{} )", final state: home`,
      `Transition #1-R: Started  -> "Transition#1( 'home'{} -> 'about'{} )"`,
      `Transition #1-R: <- Success  "Transition#1( 'home'{} -> 'about'{} )", final state: about`,
    ],
    runtime: {
      why: 'a transition gets hooks for the categories on when it is created, so enable() applies from the next one',
      lines: [
        `Transition #1-R: Started  -> "Transition#1( 'home'{} -> 'about'{} )"`,
        `Transition #1-R: <- Success  "Transition#1( 'home'{} -> 'about'{} )", final state: about`,
      ],
    },
  },
  {
    label:
      'VIEWCONFIG lists the ui-views of a sync in name order, after a config no ui-view takes',
    states: [{ name: 'home', views: { missing: {} } }],
    async run({ router: { stateService, viewService }, trace, uiView }) {
      trace.enable('VIEWCONFIG');
      viewService.registerUIView(uiView('b'));
      viewService.registerUIView(uiView('a'));
      await stateService.go('home');
    },
    expected: [
      'VIEWCONFIG: -> Registering [ui-view#0 test:b (b@(root))]',
      'table [{"uiview component fqn":"b"}]',
      'VIEWCONFIG: -> Registering [ui-view#1 test:a (a@(root))]',
      'table [{"uiview component fqn":"a"},{"uiview component fqn":"b"}]',
      "VIEWCONFIG: -> Registering [View#0 from 'home' state]: target ui-view: 'missing@'",
      'table [{"view config state (view name)":"home: (missing)"},{"uiview component fqn":"a"},{"uiview component fqn":"b"}]',
    ],
  },
  {
    label: "UIVIEW logs a nested state's context by its ancestors' names",
    states: [
      { name: 'home' },
      { name: 'home.child', views: { '$default@': {} } },
    ],
    async run({ router: { stateService, viewService }, trace, uiView }) {
      trace.enable('UIVIEW');
      viewService.registerUIView(uiView());
      await stateService.go('home.child');
    },
    expected: [
      `ui-view: Updating                       ${DEFAULT_VIEW} with ViewConfig from context='home.home.child'`,
    ],
  },
  {
    label:
      'VIEWCONFIG and UIVIEW log a ui-view, the configs each transition activates and removes, and each sync',
    states: [
      { name: 'home', views: { $default: {} } },
      { name: 'about', views: { $default: {} } },
      { name: 'bare' },
    ],
    async run({ router: { stateService, viewService }, trace, uiView }) {
      trace.enable('VIEWCONFIG', 'UIVIEW');
      const deregister = viewService.registerUIView(uiView());
      await stateService.go('home');
      await stateService.go('about');
      await stateService.go('bare');
      deregister();
      viewService.sync();
    },
    expected: [
      `VIEWCONFIG: -> Registering ${DEFAULT_VIEW}`,
      SYNC_EMPTY,
      "VIEWCONFIG: -> Registering [View#0 from 'home' state]: target ui-view: '$default@'",
      `ui-view: Updating                       ${DEFAULT_VIEW} with ViewConfig from context='home'`,
      pairedWith('home'),
      "VIEWCONFIG: <- Removing [View#0 from 'home' state]: target ui-view: '$default@'",
      "VIEWCONFIG: -> Registering [View#1 from 'about' state]: target ui-view: '$default@'",
      `ui-view: Updating                       ${DEFAULT_VIEW} with ViewConfig from context='about'`,
      pairedWith('about'),
      "VIEWCONFIG: <- Removing [View#1 from 'about' state]: target ui-view: '$default@'",
      SYNC_EMPTY,
      `VIEWCONFIG: <- Deregistering ${DEFAULT_VIEW}`,
      'table []',
    ],
  },
  {
    label: 'UIVIEW logs a renderer event, with and without its ui-view',
    states: [],
    run({ router, trace, uiView }) {
      trace.enable('UIVIEW');
      router.trace!.traceUIViewEvent('Fill', uiView('header'), ' with: html');
      router.trace!.traceUIViewEvent('Gone', undefined);
    },
    expected: [
      'ui-view: Fill                           [ui-view#0 test:header (header@(root))] with: html',
      'ui-view: Gone                           ui-view (defunct)',
    ],
  },
  {
    label:
      'enable(), disable() and enabled() take names and numbers, and every category with none',
    states: [],
    run({ trace }) {
      const read = () =>
        (['RESOLVE', 'TRANSITION', 'HOOK', 'UIVIEW', 'VIEWCONFIG'] as const)
          .flatMap((name, index) => [
            trace.enabled(name),
            // SAFETY: the five indexes are the five category numbers.
            trace.enabled(index as 0 | 1 | 2 | 3 | 4),
          ])
          .map(Number)
          .join('');

      console.log(read());
      trace.enable();
      console.log(read());
      trace.disable('UIVIEW', 4);
      console.log(read());
      trace.disable();
      console.log(read());
      trace.enable(1, 'VIEWCONFIG');
      console.log(read());
    },
    expected: [
      '0000000000',
      '1111111111',
      '1111110000',
      '0000000000',
      '0011000011',
    ],
  },
];
