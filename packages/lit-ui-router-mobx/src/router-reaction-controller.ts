import { ReactiveController, ReactiveControllerHost } from 'lit';
import { IReactionDisposer, reaction } from 'mobx';
import { requestRouter } from 'lit-ui-router/context';
// Not `lit-ui-router/context`: `moduleResolution: "node"` can't find that path, and these types would go loose.
import type { getScopedRouter } from 'lit-ui-router/dist/context.js';
import {
  type RejectionOf,
  RouterStore,
  type TransitionOf,
} from 'ui-router-mobx';

import { warnMissingRouter } from './dev-warn.js';
import { ReactionControllerOptions } from './reaction-controller.js';

// Derived, not named: `lit-ui-router/context` before 1.26 has no `RouterContextTypes`.
type ProgramRouter = NonNullable<ReturnType<typeof getScopedRouter>>;

type ProgramTransition = TransitionOf<ProgramRouter>;

/** Options for {@link RouterReactionController}. */
export interface RouterReactionControllerOptions<
  T,
> extends ReactionControllerOptions<T> {
  /**
   * Explicit router instance. When omitted, the controller asks the nearest
   * router provider on `hostConnected` over `context-request` (via
   * [requestRouter](https://lit-ui-router.dev/reference/lit-ui-router/core/requestRouter)
   * with `subscribe: true`). It rebinds when a subscribed provider hands it
   * the router that replaces its placeholder.
   *
   * Its type is the program's router: `@uirouter/core`'s `UIRouter`, or the
   * `lit-ui-router/runtime` one in a program that loads
   * `lit-ui-router/runtime/types` (`runtime/tag-map` on 1.26 to 1.30).
   */
  router?: ProgramRouter;
}

/**
 * A {@link ReactionController} preselected on the router: observes the
 * {@link RouterStore} of the router the host's nearest provider supplies.
 *
 * On `hostConnected` it requests the router over the `context-request`
 * protocol, so `<ui-router>`, `<ui-view>`, a `@lit/context` `ContextProvider`
 * of `routerContext` and `provideRouter` all answer. There is no prop drilling and no store wiring in
 * router configuration: {@link RouterStore.for} attaches lazily on first use.
 * It then runs a MobX `reaction` over the selector while the host is
 * connected. When the provider hands it a new router, it rebinds to that
 * router's store:
 *
 * ```ts
 * class App extends LitElement {
 *   private active = new RouterReactionController(
 *     this,
 *     (route) => route.includes('admin.**'),
 *   );
 *
 *   render() {
 *     return html`...${this.active.value ? 'admin' : ''}...`;
 *   }
 * }
 * ```
 *
 * The selector's `transition`, `pending` and `error` carry the program's
 * router's own types: `@uirouter/core`'s `Transition` and `Rejection`, or
 * `ui-router-runtime`'s in a program that loads
 * `lit-ui-router/runtime/types` (`runtime/tag-map` on `lit-ui-router` 1.26 to
 * 1.30).
 *
 * The reaction fires immediately on every (re)connect, so sticky routed
 * components resynchronize with the current route instead of rendering
 * stale values. If no provider answers (and no explicit `router` option is
 * given), the controller is a no-op until reconnected under one.
 */
export class RouterReactionController<T> implements ReactiveController {
  /** The selected value, for use in `render()`. */
  value: T;

  /** The observed store; set while connected to a router context. */
  store?: RouterStore<ProgramTransition, RejectionOf<ProgramTransition>>;

  /** The router whose store the running reaction reads. */
  private followed?: ProgramRouter | undefined;

  private dispose?: IReactionDisposer;

  private unsubscribe?: () => void;

  constructor(
    private readonly host: ReactiveControllerHost & Element,
    private readonly selector: (
      store: RouterStore<ProgramTransition, RejectionOf<ProgramTransition>>,
    ) => T,
    private readonly options: RouterReactionControllerOptions<T> = {},
  ) {
    // SAFETY: undefined unless `initialValue` is given, the pre-connect shape either way; `.value` stays `T` for render code.
    this.value = options.initialValue as T;
    host.addController(this);
  }

  hostConnected(): void {
    const router = this.options.router ?? this.seekRouter();

    if (!router) {
      warnMissingRouter(
        this.host,
        'RouterReactionController',
        'will not observe the router',
      );

      return;
    }

    this.react(router);
  }

  hostDisconnected(): void {
    this.unsubscribe?.();
    this.unsubscribe = undefined;
    this.dispose?.();
    this.dispose = undefined;
    this.followed = undefined;
  }

  private seekRouter(): ProgramRouter | undefined {
    let live = true;
    let seeking = true;
    let offered: (() => void) | undefined;

    const router = requestRouter(this.host, {
      subscribe: true,
      callback: (next, unsubscribe) => {
        if (seeking) {
          offered ??= unsubscribe;

          return;
        }

        if (!live) {
          unsubscribe?.();

          return;
        }

        // Another provider took this request over: the one before it would keep calling.
        if (unsubscribe && unsubscribe !== offered) {
          const previous = offered;
          offered = unsubscribe;
          previous?.();
        }

        // A `@lit/context` provider with no value calls back with undefined.
        if (!next || next === this.followed) return;
        this.dispose?.();
        this.react(next);
      },
    });

    seeking = false;
    // A provider that ignores unsubscribe must not reach a disconnected host.
    this.unsubscribe = () => {
      live = false;
      offered?.();
    };

    return router;
  }

  private react(router: ProgramRouter): void {
    this.followed = router;
    const store = (this.store = RouterStore.for(router));
    this.dispose = reaction(
      () => this.selector(store),
      (value) => {
        this.value = value;
        this.options.onChange?.(value);
        this.host.requestUpdate();
      },
      { fireImmediately: true, equals: this.options.equals },
    );
  }
}
