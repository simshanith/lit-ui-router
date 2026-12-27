import {
  ViewService,
  type ActiveUIView,
  type StateObject,
  type UIRouter,
  type ViewConfig,
  type _ViewDeclaration,
} from '@uirouter/core';

const TYPE = 'demo';

// The ui-views a page of the demo would hold: a root view, a header nothing fills, and one inside each galaxy level.
const UI_VIEWS = [
  { name: '$default', fqn: '$default', context: '' },
  { name: 'header', fqn: 'header', context: '' },
  { name: '$default', fqn: '$default.$default', context: 'galaxy' },
  {
    name: '$default',
    fqn: '$default.$default.$default',
    context: 'galaxy.stars',
  },
];

/**
 * Gives every state a default view and registers stub ui-views, so the Views and the Map's view path have data.
 * Core ships no views builder or view config; a renderer brings both, so these stand in for one.
 */
export const demoViews = (router: UIRouter): void => {
  let configs = 0;

  router.stateRegistry.decorator('views', (state: StateObject) => {
    const target = ViewService.normalizeUIViewTarget(state, '$default');

    const decl: _ViewDeclaration = {
      $context: state,
      $name: '$default',
      $type: TYPE,
      $uiViewName: target.uiViewName,
      $uiViewContextAnchor: target.uiViewContextAnchor,
    };

    return { $default: decl };
  });

  router.viewService._pluginapi._viewConfigFactory(TYPE, (path, viewDecl) => {
    const config: ViewConfig = {
      $id: configs++,
      viewDecl,
      path,
      loaded: true,
      load: () => Promise.resolve(config),
    };

    return config;
  });

  UI_VIEWS.forEach(({ name, fqn, context }, id) => {
    const view: Omit<ActiveUIView, 'config'> = {
      $type: TYPE,
      id,
      name,
      fqn,
      // SAFETY: core's sync reads only the creation context's name
      creationContext: { name: context } as ActiveUIView['creationContext'],
      configUpdated: () => {},
    };

    // SAFETY: a ui-view starts with no config; core sets one on its first sync
    router.viewService.registerUIView(view as ActiveUIView);
  });
};
