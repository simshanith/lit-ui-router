import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { UIRouter as CoreRouter } from '@uirouter/core';

import { memoryLocationPlugin } from '../src/location-memory.ts';
import type { PathNode } from '../src/path.ts';
import { resolvesPlugin } from '../src/resolves.ts';
import { UIRouter } from '../src/router.ts';
import type { StateDeclaration, StateObject } from '../src/state-tree.ts';
import { urlRulesPlugin } from '../src/url-rules.ts';

import { ViewService, viewsPlugin } from '../src/views.ts';
import type {
  ActiveUIView,
  ViewConfig,
  _ViewDeclaration,
} from '../src/views.ts';

// Runtime-specific view and decorator behavior beyond what @uirouter/core's
// differential suite covers: what the plugin installs and removes, decorator
// deregistration, ViewService.active(), the PathNode._transition seam
// lit-ui-router/runtime reads, hook order, and dispose().

type MiniComponent = string | (() => string);

interface MiniDecl extends _ViewDeclaration {
  component?: MiniComponent;
}

interface MiniState extends StateDeclaration {
  component?: MiniComponent;
  views?: Record<string, MiniDecl>;
}

const componentOf = (
  decl: _ViewDeclaration | undefined,
): MiniComponent | undefined => {
  if (!decl || !('component' in decl)) return undefined;

  // SAFETY: `'component' in decl` guards reading MiniDecl.component.
  return (decl as MiniDecl).component;
};

const wireTestViews = (router: UIRouter) => {
  let id = 0;

  router.viewService!._pluginapi._viewConfigFactory(
    'lit',
    (path: PathNode[], viewDecl: _ViewDeclaration): ViewConfig => ({
      $id: id++,
      path,
      viewDecl,
      loaded: true,
      load() {
        return Promise.resolve(this);
      },
    }),
  );

  router.stateRegistry.decorator('views', (state) => {
    // SAFETY: test states pass MiniComponent values for `component`, which builders read off the state.
    const { component } = state as StateObject & { component?: MiniComponent };

    const raw: Record<string, MiniDecl> =
      state.views ??
      (component === undefined ? {} : { $default: { component } });

    const out: Record<string, MiniDecl> = {};

    for (const [key, decl] of Object.entries(raw)) {
      const name = key || '$default';
      const target = ViewService.normalizeUIViewTarget(state, name);

      out[name] = {
        ...decl,
        $type: 'lit',
        $context: state,
        $name: name,
        $uiViewName: target.uiViewName,
        $uiViewContextAnchor: target.uiViewContextAnchor,
      };
    }

    return out;
  });
};

const rootView = (
  router: UIRouter,
  onUpdate?: (config?: ViewConfig) => void,
): ActiveUIView => ({
  $type: 'lit',
  id: 1,
  name: '$default',
  fqn: '$default',
  creationContext: router.stateRegistry.root(),
  config: undefined,
  configUpdated(config) {
    this.config = config;
    onUpdate?.(config);
  },
});

const register = (router: UIRouter, state: MiniState) =>
  router.stateRegistry.register(state);

const creationOf = (config: ViewConfig | undefined) =>
  config?.path.at(-1)?._transition;

describe('viewsPlugin installation', () => {
  it('leaves a headless router without viewService, decorator() or views()', async () => {
    const router = new UIRouter();
    assert.equal(router.viewService, undefined);
    assert.equal('decorator' in router.stateRegistry, false);

    register(router, { name: 'alpha' });
    const going = router.stateService.go('alpha');
    assert.equal(router.transitionService.getHooks('onSuccess').length, 1);
    await going;
  });

  it('removes decorator() and its compile wrapper on dispose()', () => {
    const router = new UIRouter();
    const compile = router._compileState;
    router.plugin(viewsPlugin);
    assert.notEqual(router._compileState, compile);

    router.dispose();
    assert.equal('decorator' in router.stateRegistry, false);
    assert.equal(router._compileState, compile);
  });

  it('keeps the first install and its factories on a second install', async () => {
    const router = new UIRouter();
    const first = router.plugin(viewsPlugin);
    wireTestViews(router);
    const { viewService } = router;

    assert.equal(router.plugin(viewsPlugin), first);
    assert.equal(router.viewService, viewService);

    register(router, { name: 'home', component: 'home' });
    router.viewService!.registerUIView(rootView(router));
    await router.stateService.go('home');
    assert.equal(router.globals.current.name, 'home');
  });

  it('decorates states a url plugin installed after it compiles', () => {
    const router = new UIRouter();
    router.plugin(viewsPlugin);
    router.stateRegistry.decorator('tag', (state) => state.name.toUpperCase());
    router.plugin(urlRulesPlugin);
    router.stateRegistry.register({ name: 'alpha', url: '/alpha' });

    const alpha = router.stateRegistry.matcher.find('alpha')!;
    // SAFETY: the 'tag' decorator above returns a string.
    assert.equal((alpha as StateObject & { tag?: string }).tag, 'ALPHA');
    assert.equal(alpha.url?.format({}), '/alpha');
  });
});

describe('StateRegistry.decorator()', () => {
  it("removes only the builder it registered, where core's removes the last", () => {
    const core = new CoreRouter();
    const runtime = new UIRouter();
    runtime.plugin(viewsPlugin);
    const first = () => 'first';
    const second = () => 'second';

    // The slice of both registries this case drives; core types only the two-argument form.
    interface Decorating {
      decorator(name: string, fn: () => string): () => void;
      decorator(name: string): object | undefined;
    }

    const remaining = (registry: Decorating) => {
      const deregister = registry.decorator('x', first);
      registry.decorator('x', second);
      deregister();

      return registry.decorator('x');
    };

    // Core's deregister splices from indexOf(fn, 1), which is -1 for the first builder.
    // SAFETY: core's decorator() takes one argument at runtime to query.
    // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- core's typing omits the query overload
    assert.equal(remaining(core.stateRegistry as unknown as Decorating), first);
    assert.equal(remaining(runtime.stateRegistry), second);
  });

  it('removes a sole builder', () => {
    const router = new UIRouter();
    router.plugin(viewsPlugin);
    const deregister = router.stateRegistry.decorator('tag', () => 'x');
    deregister();
    assert.equal(router.stateRegistry.decorator('tag'), undefined);

    router.stateRegistry.register({ name: 'beta' });
    assert.equal('tag' in router.stateRegistry.matcher.find('beta')!, false);
  });

  it('builds views from a component the declaration carries', () => {
    const router = new UIRouter();
    router.plugin(viewsPlugin);
    wireTestViews(router);

    const HomeComponent = () => 'home';
    const home: MiniState = { name: 'home', component: HomeComponent };
    router.stateRegistry.register(home);

    const state = router.stateRegistry.matcher.find('home')!;
    assert.equal(componentOf(state.views?.$default), HomeComponent);
  });
});

describe('ViewService', () => {
  it('tracks active() by config presence (fqn)', async () => {
    const router = new UIRouter();
    const { viewService } = router.plugin(viewsPlugin);
    wireTestViews(router);

    const appState: MiniState = {
      name: 'app',
      views: { $default: { component: 'App' } },
    };

    const detailState: MiniState = {
      name: 'app.detail',
      views: { detail: { component: 'Detail' } },
    };

    router.stateRegistry.register(appState);
    router.stateRegistry.register(detailState);

    const vDetail: ActiveUIView = {
      ...rootView(router),
      id: 2,
      name: 'detail',
      fqn: '$default.detail',
      creationContext: router.stateRegistry.matcher.find('app')!,
    };

    viewService.registerUIView(rootView(router));
    viewService.registerUIView(vDetail);

    assert.deepEqual(viewService.available(), ['$default', '$default.detail']);
    assert.deepEqual(viewService.active(), []);

    await router.stateService.go('app.detail');
    assert.deepEqual(viewService.active(), ['$default', '$default.detail']);

    const detailConfig = vDetail.config!;
    viewService.deactivateViewConfig(detailConfig);
    viewService.sync();
    assert.deepEqual(viewService.active(), ['$default']);

    viewService.activateViewConfig(detailConfig);
    viewService.sync();
    assert.deepEqual(viewService.active(), ['$default', '$default.detail']);
  });

  it('returns false from matches() for an orphan nested ui-view whose parent is unregistered', () => {
    const router = new UIRouter();
    router.plugin(viewsPlugin);
    router.stateRegistry.register({ name: 'a' });
    const a = router.stateRegistry.matcher.find('a')!;

    const orphan: ActiveUIView = {
      ...rootView(router),
      id: 10,
      name: 'child',
      fqn: '$default.child',
      creationContext: a,
    };

    const config: ViewConfig = {
      $id: 0,
      path: [],
      loaded: true,
      load() {
        return Promise.resolve(this);
      },
      viewDecl: {
        $type: 'lit',
        $uiViewName: '$default.child',
        $uiViewContextAnchor: '',
        $context: a,
      },
    };

    const matches = ViewService.matches({ '$default.child': orphan }, orphan);
    assert.equal(matches(config), false);
  });

  it('throws from matches() for a declaration no builder normalized, as core does', () => {
    const router = new UIRouter();
    const view = rootView(router);

    const config: ViewConfig = {
      $id: 0,
      path: [],
      loaded: true,
      load() {
        return Promise.resolve(this);
      },
      viewDecl: { $type: 'lit' },
    };

    assert.throws(() => ViewService.matches({}, view)(config), TypeError);
  });
});

describe('Transition.views()', () => {
  it("filters a path's view configs to one state", async () => {
    const router = new UIRouter();
    router.plugin(viewsPlugin);
    wireTestViews(router);
    router.stateRegistry.register({
      name: 'p',
      views: { $default: {} },
    });
    register(router, {
      name: 'p.c',
      views: { child: {} },
    });

    const { transition } = router.stateService.go('p.c');
    const p = router.stateRegistry.matcher.find('p')!;

    assert.deepEqual(
      transition!.views('entering', p).map((config) => config.viewDecl.$name),
      ['$default'],
    );
    assert.equal(transition!.views().length, 2);
    await transition!.promise;
  });
});

describe('PathNode._transition', () => {
  const setup = () => {
    const router = new UIRouter();
    router.stateService.defaultErrorHandler(() => undefined);
    const { viewService } = router.plugin(viewsPlugin);
    wireTestViews(router);

    const parent: MiniState = {
      name: 'parent',
      params: { q: { value: '1', dynamic: true } },
      component: 'Parent',
    };

    router.stateRegistry.register(parent);
    register(router, {
      name: 'parent.a',
      component: 'ChildA',
    });
    register(router, {
      name: 'parent.b',
      component: 'ChildB',
    });
    register(router, {
      name: 'failing',
      component: 'Failing',
      onEnter: () => false,
    });

    let parentConfig: ViewConfig | undefined;

    viewService.registerUIView(
      rootView(router, (config) => {
        parentConfig = config;
      }),
    );

    return { router, parentConfig: () => parentConfig };
  };

  it('records the transition that created the node', async () => {
    const { router, parentConfig } = setup();
    const t1 = router.stateService.go('parent.a');
    await t1;

    assert.equal(creationOf(parentConfig()), t1.transition);
  });

  it('keeps the creating transition while the next one is pending', async () => {
    const { router, parentConfig } = setup();
    const t1 = router.stateService.go('parent.a');
    await t1;
    let release!: () => void;

    router.transitionService.onStart(
      { to: 'parent.b' },
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );

    const t2 = router.stateService.go('parent.b');
    await Promise.resolve();
    assert.equal(creationOf(parentConfig()), t1.transition);

    release();
    await t2;
  });

  it('keeps the creating transition when the next one fails', async () => {
    const { router, parentConfig } = setup();
    const t1 = router.stateService.go('parent.a');
    await t1;
    await router.stateService.go('failing').catch(() => undefined);

    assert.equal(creationOf(parentConfig()), t1.transition);
  });

  it("keeps it for the creating transition's later onSuccess hooks", async () => {
    const { router, parentConfig } = setup();
    const seen: unknown[] = [];

    router.transitionService.onSuccess({ to: 'parent.a' }, () => {
      seen.push(creationOf(parentConfig()));
      void router.stateService.go('parent.b');
    });

    const t1 = router.stateService.go('parent.a');
    await t1;
    assert.deepEqual(seen, [t1.transition]);
  });

  it('clears it once a later transition succeeds', async () => {
    const { router, parentConfig } = setup();
    const t1 = router.stateService.go('parent.a');
    await t1;
    await router.stateService.go('parent.a', { q: '2' });

    assert.equal(creationOf(parentConfig()), null);

    const t3 = router.stateService.go('parent.b');
    await t3;
    assert.equal(
      creationOf(t3.transition!.views('entering')[0]),
      t3.transition,
    );
  });
});

describe('view hook order', () => {
  it('activates views before an onSuccess hook registered before the plugin', async () => {
    const router = new UIRouter();
    const seen: (ViewConfig | undefined)[] = [];
    let current: ViewConfig | undefined;

    router.transitionService.onSuccess({}, () => {
      seen.push(current);
    });

    const { viewService } = router.plugin(viewsPlugin);
    wireTestViews(router);
    register(router, {
      name: 'home',
      component: 'Home',
    });
    viewService.registerUIView(
      rootView(router, (config) => {
        current = config;
      }),
    );

    await router.stateService.go('home');
    assert.equal(componentOf(seen[0]?.viewDecl), 'Home');
  });

  it("runs a decorated onExit and onRetain, and keeps the app's removal of a built-in", async () => {
    const router = new UIRouter();
    router.transitionService._deregisterHookFns.onRetain();
    router.plugin(viewsPlugin);
    const log: string[] = [];

    router.stateRegistry.decorator('onExit', () => () => {
      log.push('exit');
    });
    router.stateRegistry.decorator('onRetain', () => () => {
      log.push('retain');
    });
    register(router, { name: 'a' });
    router.stateRegistry.register({ name: 'a.b' });
    router.stateRegistry.register({ name: 'c' });

    await router.stateService.go('a.b');
    await router.stateService.go('a');
    await router.stateService.go('c');
    assert.deepEqual(log, ['exit', 'exit']);
  });
});

describe('viewsPlugin with a location', () => {
  it('writes the url with memoryLocationPlugin and urlRulesPlugin', async () => {
    const router = new UIRouter();
    router.plugin(memoryLocationPlugin, { html5Mode: true });
    router.plugin(urlRulesPlugin);
    const { viewService } = router.plugin(viewsPlugin);
    wireTestViews(router);

    register(router, { name: 'home', url: '/home', component: 'Home' });

    let lastComponent: MiniComponent | undefined;

    viewService.registerUIView(
      rootView(router, (config) => {
        lastComponent = componentOf(config?.viewDecl);
      }),
    );

    await router.stateService.go('home');
    assert.equal(router.urlService!.url(), '/home');
    assert.equal(router.stateService.href('home'), '/home');
    assert.equal(lastComponent, 'Home');
  });

  it('works with memoryLocationPlugin without urlRulesPlugin and cleans up on dispose()', async () => {
    const router = new UIRouter();
    router.plugin(memoryLocationPlugin, { html5Mode: true });
    const { viewService } = router.plugin(viewsPlugin);
    wireTestViews(router);

    register(router, { name: 'home', url: '/home', component: 'Home' });

    let lastComponent: MiniComponent | undefined;

    viewService.registerUIView(
      rootView(router, (config) => {
        lastComponent = componentOf(config?.viewDecl);
      }),
    );

    await router.stateService.go('home');
    assert.equal(router.urlService!.url(), '');
    assert.equal(router.stateService.href('home'), null);
    assert.equal(lastComponent, 'Home');

    router.dispose();
    assert.deepEqual(viewService.available(), []);
    assert.deepEqual(viewService._pluginapi._activeViewConfigs(), []);
    assert.equal(viewService._pluginapi._rootViewContext(), undefined);
  });

  it("leaves a declaration's own resolvables to resolvesPlugin, installed after a decorated state", async () => {
    const router = new UIRouter();
    router.plugin(viewsPlugin);
    router.stateRegistry.decorator('title', () => 'built');

    const state = router.stateRegistry.register(
      Object.assign({ name: 'home' }, { resolvables: 'mine' }),
    );

    router.plugin(resolvesPlugin);
    await router.stateService.go('home');

    assert.deepEqual(state.resolvables, []);
  });
});
