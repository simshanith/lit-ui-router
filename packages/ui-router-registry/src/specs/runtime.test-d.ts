// `tsc --noEmit` is the assertion, so this file rides typecheck:tsc. The states
// are the ones registry.test-d.ts registers, in the same program.
import type {
  HrefOptions,
  RawParams,
  StateDeclaration as CoreDeclaration,
  StateObject as CoreObject,
  TargetState,
  TransitionOptions,
  TransitionPromise,
} from '@uirouter/core';
import {
  UIRouter,
  type RawParams as RuntimeParams,
  type StateDeclaration,
  type StateService,
} from 'ui-router-runtime';

import type * as Root from '../index.js';
import type * as Runtime from '../runtime.js';
import type { ParamsOf, TypedStateService, UncheckedRef } from '../runtime.js';
import type { Engine, TypedMethods } from '../typed-methods.js';

declare function accepts<T>(value: T): T;

/** Identity, which assignability can't show: methods compare bivariantly. */
/* oxlint-disable typescript/no-unnecessary-type-parameters -- the one-use G defers both conditionals, so they compare by identity */
type Same<A, B> =
  (<G>() => G extends A ? 1 : 2) extends <G>() => G extends B ? 1 : 2
    ? true
    : false;
/* oxlint-enable typescript/no-unnecessary-type-parameters */

const router = new UIRouter();

declare const stateService: TypedStateService;

// -- assignable to the runtime's types ----------------------------------------

accepts<TypedStateService>(router.stateService);

accepts<StateService>(stateService);

interface TypedRouter extends UIRouter {
  stateService: TypedStateService;
}

declare const typedRouter: TypedRouter;

accepts<UIRouter>(typedRouter);

class TypedUIRouter extends UIRouter {
  declare stateService: TypedStateService;
}

declare const typedSubclass: TypedUIRouter;

accepts<UIRouter>(typedSubclass);

// -- names --------------------------------------------------------------------

void stateService.go('contacts.contact', { contactId: 'c1' });

// @ts-expect-error a misspelled state name
void stateService.go('contcts');

// @ts-expect-error a misspelled state name
void stateService.transitionTo('contcts');

// @ts-expect-error a misspelled state name
stateService.target('contcts');

// @ts-expect-error a misspelled state name
stateService.href('contcts');

// @ts-expect-error a misspelled state name
void stateService.reload('contcts');

// @ts-expect-error a misspelled state name
stateService.is('contcts');

// @ts-expect-error a misspelled state name
stateService.includes('contcts');

// @ts-expect-error a misspelled state name through the extended interface
void typedRouter.stateService.go('contcts');

// @ts-expect-error a misspelled state name through the subclass
typedSubclass.stateService.href('contcts');

// -- params and targets ---------------------------------------------------------

accepts<ParamsOf<'contacts.contact'>>({ contactId: 'c1' });

// @ts-expect-error a missing required param
void stateService.go('contacts.contact');

// @ts-expect-error a wrong param type: a path placeholder is a string
stateService.href('contacts.contact', { contactId: 1 });

void stateService.go('^.edit', { anything: 1 });

// @ts-expect-error a relative tail that ends no registered name
void stateService.go('.contcat');

declare const declaration: StateDeclaration;

declare const unchecked: UncheckedRef;

void stateService.go(declaration, { anything: 1 }, { location: 'replace' });

void stateService.reload(unchecked);

accepts<boolean | undefined>(stateService.includes('contacts.**'));

// @ts-expect-error `is` takes no glob, unlike `includes`
stateService.is('contacts.**');

// -- the root's types, from one specifier -----------------------------------------

type Contact = 'contacts.contact';

type Args = TransitionOptions;

accepts<
  [
    Same<Runtime.StateName, Root.StateName>,
    Same<Runtime.RegisteredStates, Root.RegisteredStates>,
    Same<Runtime.ParamsOf<Contact>, Root.ParamsOf<Contact>>,
    Same<Runtime.ResolvedParamsOf<Contact>, Root.ResolvedParamsOf<Contact>>,
    Same<Runtime.ParamArgs<Contact, Args>, Root.ParamArgs<Contact, Args>>,
    Same<Runtime.TargetArgs<Contact, Args>, Root.TargetArgs<Contact, Args>>,
  ]
>([true, true, true, true, true, true]);

// -- the runtime's returns and options, not core's --------------------------------

type Typed =
  | 'go'
  | 'transitionTo'
  | 'target'
  | 'href'
  | 'reload'
  | 'is'
  | 'includes';

/** Which typed methods still return what the runtime's own do. */
type Returns<S extends Pick<StateService, Typed>> = {
  [K in Typed]: Same<ReturnType<TypedStateService[K]>, ReturnType<S[K]>>;
};

/** Which typed methods still take the runtime's options; `is` narrows `relative`. */
type Options<S extends Pick<StateService, Typed>> = {
  [K in Exclude<Typed, 'reload' | 'is'>]: Same<
    Parameters<TypedStateService[K]>[2],
    Parameters<S[K]>[2]
  >;
};

/** Which typed methods still take the runtime's object targets. */
type Refs<S extends Pick<StateService, Typed>> = {
  [K in 'reload' | 'is' | 'includes']: Same<
    Exclude<Parameters<TypedStateService[K]>[0], string>,
    Exclude<Parameters<S[K]>[0], string>
  >;
};

accepts<Returns<StateService>>({
  go: true,
  transitionTo: true,
  target: true,
  href: true,
  reload: true,
  is: true,
  includes: true,
});

accepts<Options<StateService>>({
  go: true,
  transitionTo: true,
  target: true,
  href: true,
  includes: true,
});

accepts<Refs<StateService>>({ reload: true, is: true, includes: true });

// The runtime's own parameters, which the view retypes: a new or dropped one fails here.
accepts<{
  [K in Typed]: Same<
    Parameters<StateService[K]>['length'],
    K extends 'reload' ? 0 | 1 : 1 | 2 | 3
  >;
}>({
  go: true,
  transitionTo: true,
  target: true,
  href: true,
  reload: true,
  is: true,
  includes: true,
});

accepts<
  Same<Parameters<StateService['href']>[1], RuntimeParams | null | undefined>
>(true);

// The checks above can fail: a changed return and a changed option each turn one false.
interface ChangedService extends Omit<StateService, 'href' | 'includes'> {
  href(...args: Parameters<StateService['href']>): string;
  includes(
    stateOrName: Parameters<StateService['includes']>[0],
    params?: Parameters<StateService['includes']>[1],
    options?: { relative?: string; exact?: boolean },
  ): boolean | undefined;
}

accepts<Returns<ChangedService>['href']>(false);

accepts<Options<ChangedService>['includes']>(false);

// -- core's hand-written methods against the template -------------------------------

interface CoreEngine extends Engine {
  ref: CoreDeclaration | CoreObject;
  params: RawParams;
  options: TransitionOptions;
  hrefOptions: HrefOptions;
  includesOptions: TransitionOptions;
  target: TargetState;
  promise: TransitionPromise;
  reloaded: Promise<CoreObject>;
  href: string;
  active: boolean;
}

/** Which of the root's methods are identical to the template's. */
type Pinned<E extends Engine> = {
  [K in keyof TypedMethods<E>]: Same<
    Root.TypedStateService[K],
    TypedMethods<E>[K]
  >;
};

accepts<Pinned<CoreEngine>>({
  go: true,
  transitionTo: true,
  target: true,
  href: true,
  reload: true,
  is: true,
  includes: true,
});

interface NullableHref extends Omit<CoreEngine, 'href'> {
  href: string | null;
}

accepts<Pinned<NullableHref>['href']>(false);
