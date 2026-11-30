import {
  BrowserLocationConfig,
  PushStateLocationService,
  root,
  type LocationPlugin,
  type UIRouter,
} from '@tools/uirouter-core-patched';
import * as v from 'valibot';

// SAFETY: @uirouter/core types `root` as `any`; it is the global object in browsers.
const globalRoot = root as typeof globalThis;

const INDEX_KEY = '__uiRouterRollbackIndex';

const IndexedState = v.looseObject({ [INDEX_KEY]: v.number() });

const indexOf = (event: PopStateEvent): number | undefined => {
  const result = v.safeParse(IndexedState, event.state);

  return result.success ? result.output[INDEX_KEY] : undefined;
};

/**
 * A push-state service for the patched core: core calls `rollback()` instead
 * of replacing the entry a rejected URL sync landed on.
 */
export class RollbackPushStateLocationService extends PushStateLocationService {
  private _index = 0;

  private _previous: number | undefined;

  private readonly _onPopState = (event: PopStateEvent): void => {
    this._previous = this._index;
    this._index = indexOf(event) ?? this._index + 1;
  };

  constructor(router: UIRouter) {
    super(router);

    globalRoot.history.replaceState({ [INDEX_KEY]: 0 }, '');
    // Capture runs before the service's own popstate listener.
    globalRoot.addEventListener('popstate', this._onPopState, {
      capture: true,
    });
  }

  // Core's BaseLocationServices.url() passes null; the index is the only key this service writes.
  protected override _set(
    state: v.InferOutput<typeof IndexedState> | null,
    title: string,
    url: string,
    replace: boolean,
  ): void {
    const index = replace ? this._index : this._index + 1;

    this._previous = this._index;
    super._set({ ...state, [INDEX_KEY]: index }, title, url, replace);
    this._index = index;
  }

  /** The hook the core patch adds to `LocationServices`. */
  rollback(url: string): void {
    if (this._previous === undefined || this._previous === this._index) {
      this.url(url, true);

      return;
    }

    globalRoot.history.go(this._previous - this._index);
  }

  override dispose(router: UIRouter): void {
    super.dispose(router);

    globalRoot.removeEventListener('popstate', this._onPopState, {
      capture: true,
    });
  }
}

/** Installs {@link RollbackPushStateLocationService} in place of `pushStateLocationPlugin`. */
export function rollbackPushStatePlugin(router: UIRouter): LocationPlugin {
  const service = (router.locationService =
    new RollbackPushStateLocationService(router));

  const configuration = (router.locationConfig = new BrowserLocationConfig(
    router,
    true,
  ));

  return {
    name: 'vanilla.rollbackPushStateLocation',
    service,
    configuration,
    dispose(r: UIRouter) {
      r.dispose(service);
      r.dispose(configuration);
    },
  };
}
