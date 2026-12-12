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

import type { PathNode } from '../src/path.ts';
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
  data?: TestData;
};

type AnyState = StateObject | CoreStateObject;

type DecoratorResult =
  | Record<string, _ViewDeclaration>
  | TestData
  | number
  | string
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

describe('differential: ViewService and StateRegistry.decorator()', () => {
  it('normalizes UIView targets identically across all syntax forms', async () => {
    const root: ViewContext = { name: '', parent: null };
    const a: ViewContext = { name: 'a', parent: root };
    const ab: ViewContext = { name: 'a.b', parent: a };
    const abc: ViewContext = { name: 'a.b.c', parent: ab };

    const inputs: (string | undefined)[] = [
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

    await runBoth(({ normalize }) => {
      const results = inputs.map((raw) => [raw, normalize(abc, raw)]);

      let pastRootThrew = false;

      try {
        normalize(a, 'foo@^.^');
      } catch {
        pastRootThrew = true;
      }

      return { results, pastRootThrew };
    });
  });

  it('matches StateRegistry.decorator() chaining, built-ins, custom props, queries, and throw rollback', async () => {
    await runBoth(({ router }) => {
      const reg = router.stateRegistry;

      // Without a views decorator, state.views is undefined.
      reg.register({
        name: 'noDec',
        views: { $default: { $type: 'test' } },
      });

      const noDecViews = reg.matcher.find('noDec')?.views;
      const beforeQuery = reg.decorator('views');
      const seen: { rawKeys: string[]; parentResult: DecoratorResult }[] = [];

      reg.decorator('views', (state, parent) => {
        seen.push({
          rawKeys: Object.keys(state.views ?? {}),
          parentResult: parent(state),
        });

        return { first: { $type: 't1' } };
      });

      const oneIsFunction = reg.decorator('views') instanceof Function;

      reg.decorator('views', (state, parent) => ({
        // SAFETY: the previous 'views' decorator returns a view declaration map.
        ...(parent(state) as Record<string, _ViewDeclaration>),
        second: { $type: 't2' },
      }));

      const twoQuery = Array.isArray(reg.decorator('views'));

      reg.decorator('data', (state, parent) => ({
        // SAFETY: the built-in 'data' builder returns the inherited TestData object.
        ...(parent(state) as TestData),
        decorated: true,
      }));

      reg.decorator(
        'custom',
        (state, parent) => (Number(parent(state)) || 0) + 1,
      );
      reg.decorator('custom', (state, parent) => Number(parent(state)) + 10);

      reg.register({ name: 'p', data: { base: 'p' } });
      reg.register({
        name: 'p.c',
        data: { child: 'c' },
        views: { main: { $type: 'raw' } },
      });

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

      const pc = reg.matcher.find('p.c')!;
      // SAFETY: `p.c` inherits TestData from `p` and is augmented by the 'data' decorator.
      const data = pc.data as TestData | undefined;

      return {
        noDecViews,
        beforeQuery,
        oneIsFunction,
        twoQuery,
        seen,
        views: pc.views,
        data: {
          base: data?.base,
          child: data?.child,
          decorated: data?.decorated,
        },
        custom: pc.custom,
        threw,
        badRegistered: Boolean(reg.matcher.find('bad')),
      };
    });
  });

  it('matches nested, named, anchored, and segmented views with deepest-child specificity', async () => {
    await runBoth(async (h) => {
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

      const vRoot = makeUIView('$default', '$default', root);
      const vHeader = makeUIView('header', 'header', root);
      const vFoo = makeUIView('foo', '$default.foo', aState);
      const vMid = makeUIView('$default', '$default.foo.$default', abState);
      const vBar = makeUIView('bar', '$default.foo.$default.bar', abcState);
      const vBaz = makeUIView('baz', '$default.foo.$default.baz', abcState);

      const vOtherType = makeUIView('$default', '$default', root, {
        $type: 'other',
      });

      for (const v of [vRoot, vHeader, vFoo, vMid, vBar, vBaz, vOtherType])
        viewService.registerUIView(v);

      await stateService.go('A');

      const atA = {
        root: vRoot.history.at(-1),
        header: vHeader.history.at(-1),
        otherType: vOtherType.history.at(-1),
      };

      await stateService.go('A.B.C');

      const atABC = {
        root: vRoot.history.at(-1),
        header: vHeader.history.at(-1),
        foo: vFoo.history.at(-1),
        bar: vBar.history.at(-1),
        baz: vBaz.history.at(-1),
        otherType: vOtherType.history.at(-1),
      };

      // Exiting A.B.C and A.B restores A's header and clears child views.
      await stateService.go('A');

      const backAtA = {
        root: vRoot.history.at(-1),
        header: vHeader.history.at(-1),
        foo: vFoo.history.at(-1),
        bar: vBar.history.at(-1),
        baz: vBaz.history.at(-1),
      };

      return {
        available: viewService.available(),
        atA,
        atABC,
        backAtA,
      };
    });
  });

  it('handles enter/exit/retain, dynamic params, reload, async load() success/failure, and hook order', async () => {
    await runBoth(async (h) => {
      const { loadLog, registerViewsBuilder } = h.setupTestViews();
      registerViewsBuilder();

      const { stateRegistry, stateService, viewService, globals } = h.router;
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
          $default: {
            tag: 'broken',
            loadError: new Error('load failed'),
          },
        },
      });
      stateRegistry.register({
        name: 'other',
        views: { $default: { tag: 'other' } },
      });

      const parentState = stateRegistry.matcher.find('parent')!;

      const vRoot = makeUIView('$default', '$default', root, {
        onUpdate(config) {
          events.push(
            `root:${tagOf(config) ?? 'none'}@${globals.$current.name}`,
          );
        },
      });

      const vChild = makeUIView('child', '$default.child', parentState, {
        onUpdate(config) {
          events.push(
            `child:${tagOf(config) ?? 'none'}@${globals.$current.name}`,
          );
        },
      });

      viewService.registerUIView(vRoot);
      viewService.registerUIView(vChild);

      await stateService.go('parent.a');
      const parentConfigBefore = vRoot.config;

      // Dynamic param change: neither state enters nor exits; same config stays active.
      await stateService.go('parent.a', { q: '2' });
      const sameAfterDynamic = vRoot.config === parentConfigBefore;

      // Sibling navigation retains parent config, swaps child config.
      await stateService.go('parent.b');
      const sameAfterSibling = vRoot.config === parentConfigBefore;

      // Reload creates a brand-new ViewConfig for parent.
      await stateService.go('parent.b', {}, { reload: 'parent' });
      const newAfterReload = vRoot.config !== parentConfigBefore;

      // Failed view.load() rejects transition and leaves existing views active.
      let loadFailed = false;

      try {
        await stateService.go('broken');
      } catch {
        loadFailed = true;
      }

      const afterBroken = {
        current: globals.$current.name,
        root: tagOf(vRoot.config),
        child: tagOf(vChild.config),
      };

      // Exiting parent deactivates both parent and parent.b.
      await stateService.go('other');

      return {
        loadLog,
        events,
        sameAfterDynamic,
        sameAfterSibling,
        newAfterReload,
        loadFailed,
        afterBroken,
        activeCountAtOther: viewService._pluginapi._activeViewConfigs().length,
      };
    });
  });

  it('handles late registration, deregistration mid-sync, _onSync tuples, multi-config factories, and missing factory errors', async () => {
    await runBoth(async (h) => {
      const { registerViewsBuilder } = h.setupTestViews();
      registerViewsBuilder();

      const { stateRegistry, stateService, viewService } = h.router;
      const root = stateRegistry.root();

      stateRegistry.register({
        name: 'home',
        views: {
          $default: { tag: 'home-main' },
          aside: { tag: 'home-aside' },
        },
      });
      stateRegistry.register({
        name: 'multi',
        views: {
          $default: { tag: 'm', multi: 2 },
        },
      });
      stateRegistry.register({
        name: 'unknownType',
        views: {
          $default: { $type: 'missing', tag: 'x' },
        },
      });

      const syncSnapshots: {
        uiView: string | undefined;
        tag: string | undefined;
      }[][] = [];

      const unSync = viewService._pluginapi._onSync((tuples) => {
        syncSnapshots.push(
          tuples.map(({ uiView, viewConfig }) => ({
            uiView: uiView?.fqn,
            tag: tagOf(viewConfig),
          })),
        );
      });

      await stateService.go('home');

      // Late registration picks up the already-active ViewConfig immediately.
      const vMain = makeUIView('$default', '$default', root);
      const deregMain = viewService.registerUIView(vMain);

      const lookupById = viewService._pluginapi._registeredUIView(
        `${h.router.$id}.${vMain.id}`,
      )?.fqn;

      // Parent configUpdated deregistering a child mid-sync skips the removed child.
      const homeState = stateRegistry.matcher.find('home')!;
      let childCalledAfterRemoval = false;

      const vChild = makeUIView('child', '$default.child', homeState, {
        onUpdate() {
          if (!viewService.available().includes('$default.child'))
            childCalledAfterRemoval = true;
        },
      });

      const deregChild = viewService.registerUIView(vChild);
      const originalUpdate = vMain.configUpdated;

      vMain.configUpdated = (config) => {
        originalUpdate(config);
        deregChild();
      };

      viewService.sync();
      deregMain();
      unSync();

      // Multi-config factory produces multiple ViewConfigs.
      await stateService.go('multi');
      const multiCount = viewService._pluginapi._activeViewConfigs().length;

      // Missing factory throws core's error message.
      let missingFactoryError = '';

      try {
        await stateService.go('unknownType');
      } catch (error) {
        missingFactoryError = error instanceof Error ? error.message : '';
      }

      return {
        syncSnapshots,
        lookupById,
        childCalledAfterRemoval,
        availableAfterDereg: viewService.available(),
        multiCount,
        missingFactoryError,
        rootContextName: viewService._pluginapi._rootViewContext()?.name,
      };
    });
  });
});
