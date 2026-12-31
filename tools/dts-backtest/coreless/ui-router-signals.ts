import { type Signal } from 'signal-polyfill';
import { UIRouter, type Rejection, type Transition } from 'ui-router-runtime';
import {
  RouterSignals,
  watchSelection,
  type RouterSignalsRouter,
  type RouteSnapshot,
  type SnapshotRouter,
  type TransitionStatusRouter,
  type TypedRouteSnapshot,
} from 'ui-router-signals';

const router = new UIRouter();

export const signalsRouter: RouterSignalsRouter = router;

export const snapshotRouter: SnapshotRouter = router;

export const statusRouter: TransitionStatusRouter = router;

// Typed by the router: the runtime's own Transition and Rejection.
const signals: RouterSignals<Transition, Rejection> = RouterSignals.for(router);

export const route: Signal.Computed<TypedRouteSnapshot> = signals.route;

export const pending: Signal.Computed<Transition | undefined> = signals.pending;

export const error: Signal.Computed<Rejection | undefined> = signals.error;

const now: RouteSnapshot = signals.route.get();

export const inAdmin: boolean = now.includes('admin.**', { id: '1' });

export const names: (string | undefined)[] = [];

export const stop: () => void = watchSelection(
  () => signals.current.get()?.name,
  undefined,
  (name) => {
    names.push(name);
  },
);
