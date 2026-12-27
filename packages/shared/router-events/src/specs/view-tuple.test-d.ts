import type {
  ObservableRouter,
  RouterActiveUIView,
  RouterViewConfig,
} from '../observable-router.ts';
import { observe } from '../router-events.ts';

// As ui-router-runtime's ViewTuple and core's sync(): a ui-view that nothing fills pairs with no config.
type ViewTuple =
  | { uiView: RouterActiveUIView; viewConfig: RouterViewConfig | undefined }
  | { uiView: undefined; viewConfig: RouterViewConfig };

declare const router: Omit<ObservableRouter, 'viewService'> & {
  readonly viewService: {
    readonly _pluginapi: {
      _activeViewConfigs(): RouterViewConfig[];
      _registeredUIViews(): RouterActiveUIView[];
      _onSync(listener: (tuples: ViewTuple[]) => void): () => void;
    };
  };
};

export const observesUnfilledViews = (): (() => void) =>
  observe(router, () => {});
