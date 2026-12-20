import type * as Root from '../index.js';
import type * as Runtime from '../runtime.js';

// Type-level pin of lit-ui-router/runtime against the `.` entry; the compile is the assertion.

type Equal<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;

declare function accepts<T>(value: T): T;

// The runtime exports no value the `.` entry lacks.
accepts<Equal<Exclude<keyof typeof Runtime, keyof typeof Root>, never>>(true);

// `.` values the runtime leaves out; adding one to `.` means deciding here.
type RootOnly =
  | 'SrefActiveClassDirective'
  | 'SrefAriaCurrentDirective'
  | 'SrefHrefDirective'
  | 'SrefStatusDirective'
  | 'TRANSITION_STATE_CHANGE_EVENT'
  | 'TransitionStateChange'
  | 'UI_SREF_TARGET_EVENT'
  | 'UI_SREF_TARGET_REMOVED_EVENT'
  | 'UiSrefActiveDirective'
  | 'UiSrefDirective'
  | 'adoptServedElement'
  | 'clickBelongsToBrowser'
  | 'inLitDevMode'
  | 'isLitViewDeclarationTemplate'
  | 'isNativeLink'
  | 'isRoutedClassRenderer'
  | 'litViewsBuilder'
  | 'mergeSrefStatus'
  | 'routedClass'
  | 'routedElementOf'
  | 'routedViewTemplate'
  | 'sameTarget'
  | 'srefEventLink'
  | 'srefStatus'
  | 'srefTransitionOptions'
  | 'uiSrefTargetEvent'
  | 'uiSrefTargetRemovedEvent';

accepts<Equal<Exclude<keyof typeof Root, keyof typeof Runtime>, RootOnly>>(
  true,
);

// Shared types keep the `.` entry's member names.
type SameKeys<A, B> = Equal<keyof A, keyof B>;

accepts<
  [
    SameKeys<Runtime.UIViewInjectedProps, Root.UIViewInjectedProps>,
    SameKeys<Runtime.SrefStatus, Root.SrefStatus>,
    SameKeys<Runtime.UiSrefActiveParams, Root.UiSrefActiveParams>,
    SameKeys<Runtime.SrefActiveClassParams, Root.SrefActiveClassParams>,
    SameKeys<Runtime.SrefAriaCurrentParams, Root.SrefAriaCurrentParams>,
    SameKeys<
      Runtime.SrefStatusControllerOptions,
      Root.SrefStatusControllerOptions
    >,
    SameKeys<
      Runtime.TransitionControllerOptions,
      Root.TransitionControllerOptions
    >,
    SameKeys<Runtime.UiViewControllerOptions, Root.UiViewControllerOptions>,
    Equal<Runtime.AriaCurrentValue, Root.AriaCurrentValue>,
    Equal<Runtime.TransitionEventType, Root.TransitionEventType>,
  ] extends true[]
    ? true
    : false
>(true);

// ui-router-runtime has no lazyLoad, so its declarations leave it out.
accepts<
  [
    Equal<
      Exclude<
        keyof Root.LitStateDeclaration,
        keyof Runtime.LitStateDeclaration
      >,
      'lazyLoad'
    >,
    Equal<
      Exclude<
        keyof Runtime.LitStateDeclaration,
        keyof Root.LitStateDeclaration
      >,
      never
    >,
  ] extends true[]
    ? true
    : false
>(true);
