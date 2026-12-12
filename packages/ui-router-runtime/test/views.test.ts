import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { memoryLocationPlugin } from '../src/location-memory.ts';
import type { PathNode } from '../src/path.ts';
import { UIRouter } from '../src/router.ts';
import type { StateDeclaration, StateObject } from '../src/state-tree.ts';
import type { Transition } from '../src/transition.ts';
import { ViewService, viewsPlugin } from '../src/views.ts';
import type {
  ActiveUIView,
  ViewConfig,
  _ViewDeclaration,
} from '../src/views.ts';

// Runtime-specific view and decorator behavior beyond what @uirouter/core's
// differential suite covers: headless absence, decorator deregistration,
// StateObject.component, ViewService.active(), PathNode.transition eviction
// seam (for lit-ui-router/runtime), memory location pairing, and dispose().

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
    const raw: Record<string, MiniDecl> =
      state.views ??
      (state.component !== undefined
        ? {
            // SAFETY: test states pass MiniComponent values for `component`.
            $default: { component: state.component as MiniComponent },
          }
        : {});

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

describe('runtime views and StateRegistry.decorator()', () => {
  it('keeps viewService absent on a headless router while decorator() still works', async () => {
    const router = new UIRouter();
    assert.equal(router.viewService, undefined);

    const deregister = router.stateRegistry.decorator('tag', (state) =>
      state.name.toUpperCase(),
    );

    const tagOfState = (state: StateObject): string | undefined => {
      if (!('tag' in state)) return undefined;

      // SAFETY: the 'tag' decorator above returns a string.
      return (state as StateObject & { tag: string }).tag;
    };

    router.stateRegistry.register({ name: 'alpha' });
    const alpha = router.stateRegistry.matcher.find('alpha')!;

    assert.equal(tagOfState(alpha), 'ALPHA');

    // Deregistering removes even the sole builder (fixing core's indexOf(fn, 1) quirk).
    deregister();
    assert.equal(router.stateRegistry.decorator('tag'), undefined);

    router.stateRegistry.register({ name: 'beta' });
    const beta = router.stateRegistry.matcher.find('beta')!;

    assert.equal(tagOfState(beta), undefined);

    const going = router.stateService.go('alpha');
    assert.deepEqual(going.transition!.views(), []);
    await going;
  });

  it('copies StateDeclaration.component onto StateObject and leaves it outside built-in builders', () => {
    const router = new UIRouter();
    router.plugin(viewsPlugin);
    wireTestViews(router);

    const HomeComponent = () => 'home';
    router.stateRegistry.register({ name: 'home', component: HomeComponent });

    const home = router.stateRegistry.matcher.find('home')!;
    assert.equal(home.component, HomeComponent);
    assert.equal(componentOf(home.views?.$default), HomeComponent);
  });

  it('tracks active() by config presence (fqn) and exposes _activateViewConfig/_deactivateViewConfig', async () => {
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

    const vRoot: ActiveUIView = {
      $type: 'lit',
      id: 1,
      name: '$default',
      fqn: '$default',
      creationContext: router.stateRegistry.root(),
      config: undefined,
      configUpdated(config) {
        this.config = config;
      },
    };

    const vDetail: ActiveUIView = {
      $type: 'lit',
      id: 2,
      name: 'detail',
      fqn: '$default.detail',
      creationContext: router.stateRegistry.matcher.find('app')!,
      config: undefined,
      configUpdated(config) {
        this.config = config;
      },
    };

    viewService.registerUIView(vRoot);
    viewService.registerUIView(vDetail);

    assert.deepEqual(viewService.available(), ['$default', '$default.detail']);
    assert.deepEqual(viewService.active(), []);

    await router.stateService.go('app.detail');
    assert.deepEqual(viewService.active(), ['$default', '$default.detail']);

    // Direct _pluginapi activate/deactivate delegation.
    const detailConfig = vDetail.config!;
    viewService._pluginapi._deactivateViewConfig(detailConfig);
    viewService.sync();
    assert.deepEqual(viewService.active(), ['$default']);

    viewService._pluginapi._activateViewConfig(detailConfig);
    viewService.sync();
    assert.deepEqual(viewService.active(), ['$default', '$default.detail']);
  });

  it('returns false from ViewService.matches() for an orphan nested ui-view whose parent is unregistered', () => {
    const router = new UIRouter();
    router.plugin(viewsPlugin);
    router.stateRegistry.register({ name: 'a' });

    const orphan: ActiveUIView = {
      $type: 'lit',
      id: 10,
      name: 'child',
      fqn: '$default.child',
      creationContext: router.stateRegistry.matcher.find('a')!,
      config: undefined,
      configUpdated: () => undefined,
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
        $context: router.stateRegistry.matcher.find('a')!,
      },
    };

    const matches = ViewService.matches({ '$default.child': orphan }, orphan);
    assert.equal(matches(config), false);
  });

  it('records creation transition on PathNode.transition and nulls it on history eviction (Lane 1b seam)', async () => {
    const router = new UIRouter();
    const { viewService } = router.plugin(viewsPlugin);
    wireTestViews(router);

    router.stateRegistry.register({
      name: 'parent',
      params: { q: { value: '1', dynamic: true } },
      component: 'Parent',
    });
    router.stateRegistry.register({
      name: 'parent.a',
      component: 'ChildA',
    });
    router.stateRegistry.register({
      name: 'parent.b',
      component: 'ChildB',
    });

    let activeParentConfig: ViewConfig | undefined;

    const vRoot: ActiveUIView = {
      $type: 'lit',
      id: 1,
      name: '$default',
      fqn: '$default',
      creationContext: router.stateRegistry.root(),
      config: undefined,
      configUpdated(config) {
        this.config = config;
        activeParentConfig = config;
      },
    };

    viewService.registerUIView(vRoot);

    const seenOnSuccess: {
      trans: Transition;
      creationTrans: Transition | null | undefined;
    }[] = [];

    router.transitionService.onSuccess({}, (trans) => {
      seenOnSuccess.push({
        trans,
        creationTrans: activeParentConfig?.path.at(-1)?.transition,
      });
    });

    // Transition 1: entering parent + parent.a.
    const t1 = router.stateService.go('parent.a');
    await t1;

    assert.equal(seenOnSuccess[0].creationTrans, t1.transition);
    assert.equal(activeParentConfig?.path.at(-1)?.transition, t1.transition);

    // Ignored transition does not evict t1.
    await router.stateService.go('parent.a');
    assert.equal(activeParentConfig?.path.at(-1)?.transition, t1.transition);

    // Transition 2 (dynamic param change): evicts t1 -> retained config's node.transition becomes null.
    const t2 = router.stateService.go('parent.a', { q: '2' });
    await t2;

    assert.equal(seenOnSuccess[1].trans, t2.transition);
    assert.equal(seenOnSuccess[1].creationTrans, null);
    assert.notEqual(seenOnSuccess[1].creationTrans, t2.transition);
    assert.equal(
      router.globals.successfulTransitions.peekTail(),
      t2.transition,
    );

    // Transition 3 (sibling): parent stays retained (null), child B gets t3.
    const t3 = router.stateService.go('parent.b');
    await t3;

    assert.equal(activeParentConfig?.path.at(-1)?.transition, null);
    const childBConfig = t3.transition!.views('entering')[0];
    assert.equal(childBConfig.path.at(-1)?.transition, t3.transition);
  });

  it('works with memoryLocationPlugin without urlRulesPlugin and cleans up on dispose()', async () => {
    const router = new UIRouter();
    router.plugin(memoryLocationPlugin, { html5Mode: true });
    const { viewService } = router.plugin(viewsPlugin);
    wireTestViews(router);

    router.stateRegistry.register({
      name: 'home',
      url: '/home',
      component: 'Home',
    });

    let lastComponent: MiniComponent | undefined;

    viewService.registerUIView({
      $type: 'lit',
      id: 1,
      name: '$default',
      fqn: '$default',
      creationContext: router.stateRegistry.root(),
      config: undefined,
      configUpdated(config) {
        this.config = config;
        lastComponent = componentOf(config?.viewDecl);
      },
    });

    await router.stateService.go('home');
    assert.equal(router.urlService!.url(), '/home');
    assert.equal(lastComponent, 'Home');

    router.dispose();
    assert.deepEqual(viewService.available(), []);
    assert.deepEqual(viewService._pluginapi._activeViewConfigs(), []);
    assert.equal(viewService._pluginapi._rootViewContext(), undefined);
  });
});
