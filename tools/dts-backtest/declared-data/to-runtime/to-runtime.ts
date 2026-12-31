// A simulate hook passes its transition's state on to the runtime.
import type { StateDeclaration, UIRouter } from 'ui-router-runtime';
import type {
  SimulateStateDeclaration,
  SimulateTransition,
} from 'ui-router-server';

declare global {
  interface UIRouterAppTypes {
    data: { title?: string };
  }
}

declare const simulated: SimulateStateDeclaration;

export const declaration: StateDeclaration = simulated;

export const hrefTo = (
  router: UIRouter,
  transition: SimulateTransition,
): string | null => router.stateService.href(transition.to());
