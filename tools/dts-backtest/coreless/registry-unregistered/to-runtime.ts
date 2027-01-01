// What of the stand-ins passes to code typed with the runtime's own types, as the README says.
import type {
  FallbackTransitionOptions,
  TypedRouteSnapshot,
  TypedStateService,
} from 'ui-router-registry';
import type { StateService, Transition } from 'ui-router-runtime';

declare const service: StateService;

declare const typed: TypedStateService;

declare const current: NonNullable<TypedRouteSnapshot['current']>;

declare const transition: NonNullable<TypedRouteSnapshot['transition']>;

declare const options: FallbackTransitionOptions;

declare function onTransition(transition: Transition): void;

void service.go(transition.to(), transition.params());

void service.go(current);

void service.go('home', {}, { relative: current });

service.href(transition.to());

// @ts-expect-error -- the stand-in lacks members the runtime's `Transition` has
onTransition(transition);

// @ts-expect-error -- and its `StateObject`
void service.go(transition.$to());

// @ts-expect-error -- and its `TargetState`
export const target: ReturnType<StateService['target']> = typed.target('home');

// @ts-expect-error -- its `transition` is a stand-in too
export const going: ReturnType<StateService['go']> = typed.go('home');

// @ts-expect-error -- its `relative` and `reload` may hold a registered state
void service.go('home', {}, options);
