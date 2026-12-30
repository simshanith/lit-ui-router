// Every export infers a state's `data` from a package's types. No slot is filled, so each must print as `unknown`.
import type { ObservableRouter as DevtoolsRouter } from 'ui-router-devtools';
import type { RouteSnapshot, StateEffectHook } from 'ui-router-effect';
import type { RouterStore } from 'ui-router-mobx';
import type { ObservableRouter as OtelRouter } from 'ui-router-otel';
import type { SimulateState, SimulateTransition } from 'ui-router-server';
import type { RouterSignals, RouterStateDeclaration } from 'ui-router-signals';

type HookState = Parameters<StateEffectHook<never, never>>[1];

export const signalsSpread = (signals: RouterSignals) => ({
  ...signals.current.get(),
});

export const signalsRest = ({ name: _name, ...rest }: RouterStateDeclaration) =>
  rest;

export const mobxSpread = (store: RouterStore) => ({ ...store.current });

export const effectSpread = (route: RouteSnapshot) => ({ ...route.current });

export const effectHookSpread = (state: HookState) => ({ ...state });

export const devtoolsSpread = (router: DevtoolsRouter) => ({
  ...router.globals.current,
});

export const otelSpread = (router: OtelRouter) => ({
  ...router.globals.current,
});

export const simulateSpread = (state: SimulateState) => ({ ...state });

export const simulateRest = ({ name: _name, ...rest }: SimulateState) => rest;

export const simulateToSpread = (transition: SimulateTransition) => ({
  ...transition.to(),
});
