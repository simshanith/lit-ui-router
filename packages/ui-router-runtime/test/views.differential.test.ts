import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  servicesPlugin,
  UIRouter as CoreRouter,
  ViewService as CoreViewService,
} from '@uirouter/core';
import type {
  PathNode as CorePathNode,
  StateObject as CoreStateObject,
  ViewConfig as CoreViewConfig,
  ViewContext as CoreViewContext,
  _ViewDeclaration as CoreViewDeclaration,
} from '@uirouter/core';

import type { PathNode, TreeChanges } from '../src/path.ts';
import { UIRouter } from '../src/router.ts';
import type { StateDeclaration, StateObject } from '../src/state-tree.ts';
import { ViewService, viewsPlugin } from '../src/views.ts';
import type {
  ActiveUIView,
  ViewConfig,
  ViewContext,
  _ViewDeclaration,
} from '../src/views.ts';

// Differential suite comparing ui-router-runtime/views and StateRegistry.decorator()
// against @uirouter/core 6.1.x.

interface TestViewDecl extends _ViewDeclaration {
  tag?: string;
  loadDelay?: Promise<void>;
  loadError?: Error;
  multi?: number;
}

interface TestStateDeclaration extends StateDeclaration {
  views?: Record<string, TestViewDecl>;
  component?: string;
}

interface TestViewConfig extends ViewConfig {
  viewDecl: TestViewDecl;
}

interface TestData {
  base?: string;
  child?: string;
  decorated?: boolean;
}

type DecoratedState = (StateObject | CoreStateObject) & {
  custom?: number;
  label?: string;
  data?: TestData;
};

type AnyState = StateObject | CoreStateObject;

type DecoratorResult =
  | Record<string, _ViewDeclaration>
  | TestData
  | number
  | string
  | (() => void)
  | undefined;

type DecoratorFn = (
  state: AnyState,
  parent: (state: AnyState) => DecoratorResult,
) => DecoratorResult;

interface Harness {
  readonly name: string;
  readonly router: {
    readonly $id: number;
    readonly stateRegistry: {
      root(): ViewContext;
      register(state: TestStateDeclaration): StateObject | CoreStateObject;
      matcher: { find(name: string): DecoratedState | undefined };
      decorator(
        name: string,
        fn?: DecoratorFn,
      ): (() => void) | DecoratorFn | DecoratorFn[] | undefined;
    };
    readonly transitionService: {
      onCreate(
        criteria: { to?: string },
        callback: (transition: { treeChanges(): TreeChanges }) => void,
      ): () => void;
      onSuccess(criteria: { to?: string }, callback: () => void): () => void;
    };
    readonly stateService: {
      go(
        to: string,
        params?: Record<string, string>,
        options?: { reload?: boolean | string },
      ): Promise<StateDeclaration>;
    };
    readonly viewService: {
      available(): string[];
      sync(): void;
      registerUIView(view: ActiveUIView): () => void;
      createViewConfig(path: PathNode[], decl: TestViewDecl): ViewConfig[];
      activateViewConfig(config: ViewConfig): void;
      deactivateViewConfig(config: ViewConfig): void;
      _pluginapi: {
        _rootViewContext(context?: ViewContext): ViewContext | undefined;
        _viewConfigFactory(
          viewType: string,
          factory: (
            path: PathNode[],
            decl: TestViewDecl,
          ) => ViewConfig | ViewConfig[],
        ): void;
        _registeredUIView(id: string): ActiveUIView | undefined;
        _registeredUIViews(): ActiveUIView[];
        _activeViewConfigs(): ViewConfig[];
        _onSync(
          listener: (
            tuples: { uiView?: ActiveUIView; viewConfig?: ViewConfig }[],
          ) => void,
        ): () => void;
      };
    };
    readonly globals: {
      $current: { name: string };
    };
  };
  normalize(
    context: ViewContext,
    rawViewName?: string,
  ): { uiViewName: string; uiViewContextAnchor: string };
  setupTestViews(viewType?: string): {
    loadLog: string[];
    registerViewsBuilder(): void;
  };
}

const tagOf = (config: ViewConfig | undefined): string | undefined => {
  if (!config) return undefined;

  // SAFETY: every view config in this suite is built from a TestViewDecl.
  const decl = config.viewDecl as TestViewDecl;

  return decl.tag;
};

const createCoreHarness = (): Harness => {
  const router = new CoreRouter();
  router.plugin(servicesPlugin);
  router.stateService.defaultErrorHandler(() => undefined);

  let nextConfigId = 0;

  return {
    name: '@uirouter/core',
    // SAFETY: CoreRouter implements the narrow structural harness slice.
    // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- comparing two distinct router classes through one harness
    router: router as unknown as Harness['router'],
    normalize: (context, rawViewName) =>
      CoreViewService.normalizeUIViewTarget(
        // SAFETY: ViewContext is structurally compatible with CoreViewContext.
        context as CoreViewContext,
        rawViewName,
      ),
    setupTestViews(viewType = 'test') {
      const loadLog: string[] = [];

      router.viewService._pluginapi._viewConfigFactory(
        viewType,
        (path: CorePathNode[], decl: CoreViewDeclaration) => {
          // SAFETY: all test states declare TestViewDecl entries.
          const testDecl = decl as TestViewDecl;

          const make = (suffix = ''): CoreViewConfig => {
            const viewDecl: TestViewDecl = {
              ...testDecl,
              tag: `${testDecl.tag ?? ''}${suffix}`,
            };

            return {
              $id: nextConfigId++,
              // SAFETY: TestViewDecl extends _ViewDeclaration, structurally matching CoreViewDeclaration.
              viewDecl: viewDecl as CoreViewDeclaration,
              path,
              loaded: false,
              async load() {
                loadLog.push(testDecl.tag ?? testDecl.$name ?? '');

                if (testDecl.loadDelay) await testDecl.loadDelay;

                if (testDecl.loadError) throw testDecl.loadError;

                this.loaded = true;

                return this;
              },
            };
          };

          if (testDecl.multi)
            return Array.from({ length: testDecl.multi }, (_, index) =>
              make(`#${index}`),
            );

          return make();
        },
      );

      const registerViewsBuilder = () => {
        router.stateRegistry.decorator('views', (state) => {
          // SAFETY: all test states declare TestViewDecl entries under state.views.
          const raw = (state.views ?? {}) as Record<string, TestViewDecl>;
          const built: Record<string, TestViewDecl> = {};

          for (const [key, decl] of Object.entries(raw)) {
            const name = key || '$default';
            const target = CoreViewService.normalizeUIViewTarget(state, name);

            built[name] = {
              ...decl,
              $type: decl.$type ?? viewType,
              $context: state,
              $name: name,
              $uiViewName: target.uiViewName,
              $uiViewContextAnchor: target.uiViewContextAnchor,
            };
          }

          return built;
        });
      };

      return { loadLog, registerViewsBuilder };
    },
  };
};

const createRuntimeHarness = (): Harness => {
  const router = new UIRouter();
  router.plugin(viewsPlugin);
  router.stateService.defaultErrorHandler(() => undefined);

  let nextConfigId = 0;

  return {
    name: 'ui-router-runtime',
    // SAFETY: UIRouter with viewsPlugin implements the narrow structural harness slice.
    // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- comparing two distinct router classes through one harness
    router: router as unknown as Harness['router'],
    normalize: (context, rawViewName) =>
      ViewService.normalizeUIViewTarget(context, rawViewName),
    setupTestViews(viewType = 'test') {
      const loadLog: string[] = [];

      router.viewService!._pluginapi._viewConfigFactory(
        viewType,
        (path, decl) => {
          // SAFETY: all test states declare TestViewDecl entries.
          const testDecl = decl as TestViewDecl;

          const make = (suffix = ''): TestViewConfig => ({
            $id: nextConfigId++,
            viewDecl: { ...testDecl, tag: `${testDecl.tag ?? ''}${suffix}` },
            path,
            loaded: false,
            async load() {
              loadLog.push(testDecl.tag ?? testDecl.$name ?? '');

              if (testDecl.loadDelay) await testDecl.loadDelay;

              if (testDecl.loadError) throw testDecl.loadError;

              this.loaded = true;

              return this;
            },
          });

          if (testDecl.multi)
            return Array.from({ length: testDecl.multi }, (_, index) =>
              make(`#${index}`),
            );

          return make();
        },
      );

      const registerViewsBuilder = () => {
        router.stateRegistry.decorator('views', (state) => {
          // SAFETY: all test states declare TestViewDecl entries under state.views.
          const raw = (state.views ?? {}) as Record<string, TestViewDecl>;
          const built: Record<string, TestViewDecl> = {};

          for (const [key, decl] of Object.entries(raw)) {
            const name = key || '$default';
            const target = ViewService.normalizeUIViewTarget(state, name);

            built[name] = {
              ...decl,
              $type: decl.$type ?? viewType,
              $context: state,
              $name: name,
              $uiViewName: target.uiViewName,
              $uiViewContextAnchor: target.uiViewContextAnchor,
            };
          }

          return built;
        });
      };

      return { loadLog, registerViewsBuilder };
    },
  };
};

const runBoth = async <T>(
  scenario: (harness: Harness) => Promise<T> | T,
): Promise<T> => {
  const expected = await scenario(createCoreHarness());
  const actual = await scenario(createRuntimeHarness());

  assert.deepEqual(actual, expected);

  return actual;
};

let viewIdCounter = 0;

const makeUIView = (
  name: string,
  fqn: string,
  creationContext: ViewContext,
  options: {
    $type?: string;
    onUpdate?: (config: ViewConfig | undefined, view: ActiveUIView) => void;
  } = {},
): ActiveUIView & { history: (string | undefined)[] } => {
  const history: (string | undefined)[] = [];

  const view: ActiveUIView & { history: (string | undefined)[] } = {
    $type: options.$type ?? 'test',
    id: viewIdCounter++,
    name,
    fqn,
    creationContext,
    config: undefined,
    history,
    configUpdated(config) {
      view.config = config;
      history.push(tagOf(config));
      options.onUpdate?.(config, view);
    },
  };

  return view;
};

// One scenario per case, so a failing case doesn't hide the others.
const differential = <T>(
  name: string,
  scenario: (harness: Harness) => Promise<T> | T,
) =>
  it(name, async () => {
    await runBoth(scenario);
  });

const goSafely = async (
  h: Harness,
  to: string,
  params?: Record<string, string>,
  options?: { reload?: boolean | string },
): Promise<string> => {
  try {
    await h.router.stateService.go(to, params, options);

    return 'ok';
  } catch (error) {
    return error instanceof Error ? error.message : 'rejected';
  }
};

const ABC = () => {
  const root: ViewContext = { name: '', parent: null };
  const a: ViewContext = { name: 'a', parent: root };
  const ab: ViewContext = { name: 'a.b', parent: a };
  const abc: ViewContext = { name: 'a.b.c', parent: ab };

  return { root, abc, a };
};

const TARGETS: (string | undefined)[] = [
  undefined,
  '',
  '@',
  '$default',
  'foo',
  'foo@',
  'foo@a',
  'foo@a.b',
  'foo@^',
  'foo@^.^',
  'foo@^.^.^',
  '^.foo',
  '^.^.foo',
  '^.^.foo.bar',
  '!$default',
  '!foo',
  '!foo.bar',
  '!foo@bar',
  'foo@.',
  '@.',
  '@^',
  '@a',
  'foo.bar@a',
  'a@b@c',
  '^.^.foo@bar',
  '!',
  '^.',
];

describe('differential: ViewService.normalizeUIViewTarget()', () => {
  for (const raw of TARGETS)
    differential(`normalizes ${JSON.stringify(raw)}`, ({ normalize }) =>
      normalize(ABC().abc, raw),
    );

  differential('throws for an anchor past the root', ({ normalize }) => {
    try {
      normalize(ABC().a, 'foo@^.^');

      return 'no throw';
    } catch {
      return 'threw';
    }
  });
});

describe('differential: StateRegistry.decorator()', () => {
  differential(
    'leaves views undefined without a views decorator',
    ({ router }) => {
      const reg = router.stateRegistry;
      reg.decorator('custom', () => 1);
      reg.register({ name: 'noDec', views: { $default: { $type: 'test' } } });

      return reg.matcher.find('noDec')?.views;
    },
  );

  differential(
    'returns undefined, the builder, then an array for views',
    ({ router }) => {
      const reg = router.stateRegistry;
      const none = reg.decorator('views');
      reg.decorator('views', () => ({}));
      const one = reg.decorator('views') instanceof Function;
      reg.decorator('views', () => ({}));
      const two = reg.decorator('views');

      return { none, one, two: Array.isArray(two) && two.length };
    },
  );

  differential(
    "returns the built-in builder for 'data', then an array with the app's",
    ({ router }) => {
      const reg = router.stateRegistry;
      const builtIn = reg.decorator('data') instanceof Function;
      reg.decorator('data', (state, parent) => parent(state));
      const both = reg.decorator('data');

      return { builtIn, both: Array.isArray(both) && both.length };
    },
  );

  differential(
    'chains views builders, the first reading the declared views',
    ({ router }) => {
      const reg = router.stateRegistry;
      const seen: { rawKeys: string[]; parentResult: DecoratorResult }[] = [];

      reg.decorator('views', (state, parent) => {
        seen.push({
          rawKeys: Object.keys(state.views ?? {}),
          parentResult: parent(state),
        });

        return { first: { $type: 't1' } };
      });

      reg.decorator('views', (state, parent) => ({
        // SAFETY: the previous 'views' decorator returns a view declaration map.
        ...(parent(state) as Record<string, _ViewDeclaration>),
        second: { $type: 't2' },
      }));

      reg.register({ name: 'p' });
      reg.register({ name: 'p.c', views: { main: { $type: 'raw' } } });

      return { seen, views: reg.matcher.find('p.c')!.views };
    },
  );

  differential("passes the built-in 'data' to a data builder", ({ router }) => {
    const reg = router.stateRegistry;

    reg.decorator('data', (state, parent) => ({
      // SAFETY: the built-in 'data' builder returns the inherited TestData object.
      ...(parent(state) as TestData),
      decorated: true,
    }));

    reg.register({ name: 'p', data: { base: 'p' } });
    reg.register({ name: 'p.c', data: { child: 'c' } });

    // SAFETY: `p.c` inherits TestData from `p` and is augmented by the 'data' decorator.
    const data = reg.matcher.find('p.c')!.data as TestData;

    return { base: data.base, child: data.child, decorated: data.decorated };
  });

  differential('chains a custom property from undefined', ({ router }) => {
    const reg = router.stateRegistry;
    reg.decorator(
      'custom',
      (state, parent) => (Number(parent(state)) || 0) + 1,
    );
    reg.decorator('custom', (state, parent) => Number(parent(state)) + 10);
    reg.register({ name: 'p' });

    return reg.matcher.find('p')!.custom;
  });

  differential('lets a builder read any declared property', ({ router }) => {
    const reg = router.stateRegistry;

    reg.decorator('label', (state) =>
      // SAFETY: the declaration below sets `component` to a string.
      String((state as { component?: string }).component),
    );

    reg.register({ name: 'c', component: 'Comp' });

    return reg.matcher.find('c')!.label;
  });

  differential(
    "runs a decorated onEnter instead of the declaration's",
    async (h) => {
      const reg = h.router.stateRegistry;
      const log: string[] = [];

      reg.decorator('onEnter', () => () => {
        log.push('decorated');
      });

      reg.register({
        name: 'entered',
        onEnter: () => {
          log.push('declared');
        },
      });

      await h.router.stateService.go('entered');

      return log;
    },
  );

  differential(
    "skips the declaration's onEnter when its builder returns undefined",
    async (h) => {
      const reg = h.router.stateRegistry;
      const log: string[] = [];

      reg.decorator('onEnter', () => undefined);

      reg.register({
        name: 'entered',
        onEnter: () => {
          log.push('declared');
        },
      });

      await h.router.stateService.go('entered');

      return log;
    },
  );

  differential('ignores a builder that is not a function', ({ router }) => {
    const reg = router.stateRegistry;
    // SAFETY: a non-function builder, as untyped callers pass.
    // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- a deliberately ill-typed builder
    const added = reg.decorator('data', 'nope' as unknown as DecoratorFn);
    reg.register({ name: 'plain', data: { base: 'b' } });

    // SAFETY: 'plain' declares TestData, and no builder ran on it.
    const data = reg.matcher.find('plain')!.data as TestData;

    return { added, base: data.base };
  });

  differential(
    'leaves a state whose builder throws unregistered',
    ({ router }) => {
      const reg = router.stateRegistry;

      reg.decorator('boom', (state) => {
        if (state.name === 'bad') throw new Error('boom');

        return 'ok';
      });

      let threw = false;

      try {
        reg.register({ name: 'bad' });
      } catch {
        threw = true;
      }

      return { threw, registered: Boolean(reg.matcher.find('bad')) };
    },
  );
});

// Three levels of named, anchored and segmented views, and a view of another type.
const nested = (h: Harness) => {
  const { registerViewsBuilder } = h.setupTestViews();
  registerViewsBuilder();

  const { stateRegistry, stateService, viewService } = h.router;
  const root = stateRegistry.root();

  stateRegistry.register({
    name: 'A',
    views: {
      $default: { tag: 'A-root' },
      'header@': { tag: 'A-header' },
    },
  });
  stateRegistry.register({
    name: 'A.B',
    views: {
      foo: { tag: 'AB-foo' },
      'header@': { tag: 'AB-header' },
    },
  });
  stateRegistry.register({
    name: 'A.B.C',
    views: {
      '$default.bar@A': { tag: 'ABC-seg-bar' },
      '!$default.foo.$default.baz': { tag: 'ABC-abs-baz' },
    },
  });

  const aState = stateRegistry.matcher.find('A')!;
  const abState = stateRegistry.matcher.find('A.B')!;
  const abcState = stateRegistry.matcher.find('A.B.C')!;

  const views = {
    root: makeUIView('$default', '$default', root),
    header: makeUIView('header', 'header', root),
    foo: makeUIView('foo', '$default.foo', aState),
    mid: makeUIView('$default', '$default.foo.$default', abState),
    bar: makeUIView('bar', '$default.foo.$default.bar', abcState),
    baz: makeUIView('baz', '$default.foo.$default.baz', abcState),
    otherType: makeUIView('$default', '$default', root, { $type: 'other' }),
  };

  for (const view of Object.values(views)) viewService.registerUIView(view);

  const snapshot = () =>
    Object.fromEntries(
      Object.entries(views).map(([key, view]) => [key, view.history.at(-1)]),
    );

  return { stateService, viewService, snapshot };
};

describe('differential: view matching', () => {
  differential('registers every ui-view', (h) =>
    nested(h).viewService.available(),
  );

  differential('fills the root and header views on entering A', async (h) => {
    const { stateService, snapshot } = nested(h);
    await stateService.go('A');

    return snapshot();
  });

  differential(
    'lets the deepest state win segmented and absolute targets',
    async (h) => {
      const { stateService, snapshot } = nested(h);
      await stateService.go('A.B.C');

      return snapshot();
    },
  );

  differential(
    "restores A's views and clears the children on exiting",
    async (h) => {
      const { stateService, snapshot } = nested(h);
      await stateService.go('A.B.C');
      await stateService.go('A');

      return snapshot();
    },
  );
});

// A parent with a dynamic param and two children, a state whose view fails to load, and another.
const lifecycle = (h: Harness) => {
  const { loadLog, registerViewsBuilder } = h.setupTestViews();
  registerViewsBuilder();

  const { stateRegistry, viewService, globals } = h.router;
  const root = stateRegistry.root();
  const events: string[] = [];

  stateRegistry.register({
    name: 'parent',
    params: { q: { value: '1', dynamic: true } },
    views: { $default: { tag: 'parent' } },
  });
  stateRegistry.register({
    name: 'parent.a',
    views: { child: { tag: 'child-a' } },
  });
  stateRegistry.register({
    name: 'parent.b',
    views: { child: { tag: 'child-b' } },
  });
  stateRegistry.register({
    name: 'broken',
    views: {
      $default: { tag: 'broken', loadError: new Error('load failed') },
    },
  });
  stateRegistry.register({
    name: 'other',
    views: { $default: { tag: 'other' } },
  });
  stateRegistry.register({ name: 'bare' });

  const parentState = stateRegistry.matcher.find('parent')!;

  const track = (label: string) => (config: ViewConfig | undefined) => {
    events.push(`${label}:${tagOf(config) ?? 'none'}@${globals.$current.name}`);
  };

  const vRoot = makeUIView('$default', '$default', root, {
    onUpdate: track('root'),
  });

  const vChild = makeUIView('child', '$default.child', parentState, {
    onUpdate: track('child'),
  });

  viewService.registerUIView(vRoot);
  viewService.registerUIView(vChild);

  return { loadLog, events, vRoot, vChild };
};

describe('differential: view lifecycle', () => {
  differential(
    'loads entering views and syncs after the globals update',
    async (h) => {
      const { loadLog, events } = lifecycle(h);
      await h.router.stateService.go('parent.a');

      return { loadLog, events };
    },
  );

  differential('keeps the config through a dynamic param change', async (h) => {
    const { vRoot } = lifecycle(h);
    await h.router.stateService.go('parent.a');
    const before = vRoot.config;
    await h.router.stateService.go('parent.a', { q: '2' });

    return vRoot.config === before;
  });

  differential(
    "keeps the parent's config through a sibling change",
    async (h) => {
      const { vRoot, vChild } = lifecycle(h);
      await h.router.stateService.go('parent.a');
      const before = vRoot.config;
      await h.router.stateService.go('parent.b');

      return { same: vRoot.config === before, child: tagOf(vChild.config) };
    },
  );

  differential('builds a new config on reload', async (h) => {
    const { vRoot } = lifecycle(h);
    await h.router.stateService.go('parent.b');
    const before = vRoot.config;
    await h.router.stateService.go('parent.b', {}, { reload: 'parent' });

    return vRoot.config === before;
  });

  differential(
    'rejects on a failed load and keeps the active views',
    async (h) => {
      const { vRoot, vChild, loadLog } = lifecycle(h);
      await h.router.stateService.go('parent.b');
      const result = await goSafely(h, 'broken');

      return {
        result,
        loadLog,
        current: h.router.globals.$current.name,
        root: tagOf(vRoot.config),
        child: tagOf(vChild.config),
      };
    },
  );

  differential('deactivates exiting views', async (h) => {
    const { events } = lifecycle(h);
    await h.router.stateService.go('parent.b');
    await h.router.stateService.go('other');

    return {
      events,
      active: h.router.viewService._pluginapi._activeViewConfigs().length,
    };
  });

  differential('enters a state without views', async (h) => {
    const { events } = lifecycle(h);
    await h.router.stateService.go('parent.a');
    await h.router.stateService.go('bare');

    return {
      events,
      active: h.router.viewService._pluginapi._activeViewConfigs().length,
    };
  });

  differential(
    'activates views before an onSuccess hook the app registers',
    async (h) => {
      const { vRoot } = lifecycle(h);
      const seen: (string | undefined)[] = [];

      h.router.transitionService.onSuccess({}, () => {
        seen.push(tagOf(vRoot.config));
      });

      await h.router.stateService.go('parent.a');

      return seen;
    },
  );
});

// Going to a.b.c, with the outermost `count` nodes reactivated as a sticky-states plugin does: out of `entering`, still in `to`.
const pathsReactivating = async (h: Harness, count: number) => {
  h.setupTestViews().registerViewsBuilder();

  const { stateRegistry, stateService, transitionService, viewService } =
    h.router;

  for (const name of ['a', 'a.b', 'a.b.c'])
    stateRegistry.register({ name, views: { $default: { tag: name } } });

  transitionService.onCreate({ to: 'a.b.c' }, (transition) => {
    const changes = transition.treeChanges();
    Object.assign(changes, { entering: changes.entering.slice(count) });
  });

  await stateService.go('a.b.c');

  return viewService._pluginapi
    ._activeViewConfigs()
    .map(({ path }) => path.map(({ state }) => state.name));
};

describe('differential: view config paths', () => {
  const PATHS = [
    ['', 'a'],
    ['', 'a', 'a.b'],
    ['', 'a', 'a.b', 'a.b.c'],
  ];

  for (const count of [0, 1, 2])
    it(`end at the view's own state with ${count} ancestors reactivated`, async () => {
      assert.deepEqual(
        await runBoth((h) => pathsReactivating(h, count)),
        PATHS.slice(count),
      );
    });
});

// Two views on home, a multi-config factory, and a view type without a factory.
const registration = (h: Harness) => {
  const { registerViewsBuilder } = h.setupTestViews();
  registerViewsBuilder();

  const { stateRegistry } = h.router;

  stateRegistry.register({
    name: 'home',
    views: {
      $default: { tag: 'home-main' },
      aside: { tag: 'home-aside' },
    },
  });
  stateRegistry.register({
    name: 'multi',
    views: { $default: { tag: 'm', multi: 2 } },
  });
  stateRegistry.register({
    name: 'unknownType',
    views: { $default: { $type: 'missing', tag: 'x' } },
  });
};

describe('differential: ui-view registration and sync', () => {
  differential(
    'fills a ui-view registered after its state entered',
    async (h) => {
      registration(h);
      await h.router.stateService.go('home');

      const view = makeUIView(
        '$default',
        '$default',
        h.router.stateRegistry.root(),
      );

      h.router.viewService.registerUIView(view);

      return view.history;
    },
  );

  differential('finds a registered ui-view by router and view id', (h) => {
    registration(h);

    const view = makeUIView(
      '$default',
      '$default',
      h.router.stateRegistry.root(),
    );

    h.router.viewService.registerUIView(view);

    return h.router.viewService._pluginapi._registeredUIView(
      `${h.router.$id}.${view.id}`,
    )?.fqn;
  });

  differential('reports paired and unmatched tuples to _onSync', async (h) => {
    registration(h);
    const { viewService } = h.router;
    const snapshots: { uiView?: string; tag?: string }[][] = [];

    const unSync = viewService._pluginapi._onSync((tuples) => {
      snapshots.push(
        tuples.map(({ uiView, viewConfig }) => ({
          uiView: uiView?.fqn,
          tag: tagOf(viewConfig),
        })),
      );
    });

    await h.router.stateService.go('home');
    viewService.registerUIView(
      makeUIView('$default', '$default', h.router.stateRegistry.root()),
    );
    unSync();
    viewService.sync();

    return snapshots;
  });

  differential('skips a ui-view a parent deregisters mid-sync', async (h) => {
    registration(h);
    const { stateRegistry, viewService } = h.router;
    await h.router.stateService.go('home');
    const main = makeUIView('$default', '$default', stateRegistry.root());
    viewService.registerUIView(main);
    let calledAfterRemoval = false;

    const child = makeUIView(
      'child',
      '$default.child',
      stateRegistry.matcher.find('home')!,
      {
        onUpdate() {
          if (!viewService.available().includes('$default.child'))
            calledAfterRemoval = true;
        },
      },
    );

    const deregChild = viewService.registerUIView(child);
    const update = main.configUpdated;

    main.configUpdated = (config) => {
      update(config);
      deregChild();
    };

    viewService.sync();

    return { calledAfterRemoval, available: viewService.available() };
  });

  differential('activates every config a factory returns', async (h) => {
    registration(h);
    await h.router.stateService.go('multi');

    return h.router.viewService._pluginapi._activeViewConfigs().length;
  });

  differential(
    "throws core's error for a view type without a factory",
    async (h) => {
      registration(h);

      return goSafely(h, 'unknownType');
    },
  );

  differential('throws for a declaration without a $type factory', (h) => {
    h.setupTestViews();

    try {
      h.router.viewService.createViewConfig([], {});

      return 'no throw';
    } catch (error) {
      return error instanceof Error ? error.message : 'threw';
    }
  });

  differential(
    'roots view contexts at the root state',
    (h) => h.router.viewService._pluginapi._rootViewContext()?.name,
  );
});
