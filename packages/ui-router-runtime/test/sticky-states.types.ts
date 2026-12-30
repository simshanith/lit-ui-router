import { UIRouter } from '../src/compat.ts';
import type { Path, StateDeclaration, Transition } from '../src/compat.ts';

// Pure type-level: compat types what @uirouter/sticky-states adds, as its own typings do on core's modules.

const { stateRegistry, stateService, transitionService } = new UIRouter();

export const inbox: StateDeclaration = {
  name: 'inbox',
  sticky: true,
  onInactivate: (transition, state) => {
    transition.to();
    state.name?.trim();
  },
  onReactivate: () => undefined,
};

stateRegistry.register(inbox).sticky?.valueOf();

void stateService.go('inbox', {}, { exitSticky: ['compose', inbox] });

transitionService.onInactivate?.(
  { inactivating: 'inbox' },
  () => undefined,
)?.();

transitionService.onReactivate?.(
  { reactivating: (state) => !!state.sticky },
  () => true,
);

export const kept = (transition: Transition): Path =>
  transition.treeChanges('inactivating');

// @ts-expect-error -- not a path of core's or the plugin's
transitionService.onStart({ activating: 'inbox' }, () => undefined);

// @ts-expect-error -- there only once the plugin is installed
transitionService.onInactivate({}, () => undefined);
