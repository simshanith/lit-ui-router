/**
 * The views plugin: `ViewService`, transition view lifecycle hooks,
 * `StateRegistry.decorator()`, `Transition.views()` and core-neutral view
 * types, opt-in so headless bundles hold none of them.
 *
 * @module views
 */

export { ViewService, viewsPlugin } from './view-service.ts';

export type {
  ActiveUIView,
  BuilderFunction,
  NormalizedUIViewTarget,
  ViewConfig,
  ViewConfigFactory,
  ViewContext,
  ViewServicePluginAPI,
  ViewsPlugin,
  ViewSyncListener,
  ViewTuple,
  _ViewDeclaration,
} from './view-service.ts';
