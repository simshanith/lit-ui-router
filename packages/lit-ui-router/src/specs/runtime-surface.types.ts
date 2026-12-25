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

// Both engines' declarations have the same properties.
accepts<
  [
    Equal<
      Exclude<
        keyof Root.LitStateDeclaration,
        keyof Runtime.LitStateDeclaration
      >,
      never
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

// `Equal` reads `any` as equal to anything, and the default resolves hold `any`.
type Identical<A, B> =
  // oxlint-disable-next-line typescript/no-unnecessary-type-parameters -- comparing two deferred conditionals is how TypeScript tests type identity
  (<G>() => G extends A ? 1 : 2) extends <G>() => G extends B ? 1 : 2
    ? true
    : false;

// Where a declaration types its view's resolves. The rest names each engine's own router types.
// Left out: the deprecated `_uiViewProps`, which only `.` types.
type ResolvesOf<D> = D extends ((component?: unknown) => component is infer C)
  ? { guards: ResolvesOf<C> }
  : D extends abstract new (props: infer P) => { uiViewProps?: infer V }
    ? { constructed: ResolvesOf<P>; assigned: ResolvesOf<V> }
    : D extends (props: infer P) => void
      ? { called: ResolvesOf<P> }
      : D extends { resolves: infer R }
        ? { resolves: R }
        : D extends { component: infer C }
          ? { component: ResolvesOf<C> }
          : D extends { component?: infer C; views?: Record<string, infer V> }
            ? { state: ResolvesOf<C>; views: ResolvesOf<V> }
            : D;

interface UserResolves {
  user: { name: string };
}

// The last member keeps a pass from being vacuous: the type argument has to reach the extracted resolves.
type SameResolves<RootTyped, RuntimeTyped, RootDefault, RuntimeDefault> = [
  Identical<ResolvesOf<RootTyped>, ResolvesOf<RuntimeTyped>>,
  Identical<ResolvesOf<RootDefault>, ResolvesOf<RuntimeDefault>>,
  Identical<ResolvesOf<RootTyped>, ResolvesOf<RootDefault>>,
];

// Each `.` declaration the runtime shares takes the same resolves parameter, with the same default.
interface ResolvesParity {
  LitStateDeclaration: SameResolves<
    Root.LitStateDeclaration<UserResolves>,
    Runtime.LitStateDeclaration<UserResolves>,
    Root.LitStateDeclaration,
    Runtime.LitStateDeclaration
  >;
  LitViewDeclaration: SameResolves<
    Root.LitViewDeclaration<UserResolves>,
    Runtime.LitViewDeclaration<UserResolves>,
    Root.LitViewDeclaration,
    Runtime.LitViewDeclaration
  >;
  LitViewDeclarationElement: SameResolves<
    Root.LitViewDeclarationElement<UserResolves>,
    Runtime.LitViewDeclarationElement<UserResolves>,
    Root.LitViewDeclarationElement,
    Runtime.LitViewDeclarationElement
  >;
  LitViewDeclarationObject: SameResolves<
    Root.LitViewDeclarationObject<UserResolves>,
    Runtime.LitViewDeclarationObject<UserResolves>,
    Root.LitViewDeclarationObject,
    Runtime.LitViewDeclarationObject
  >;
  LitViewDeclarationTemplate: SameResolves<
    Root.LitViewDeclarationTemplate<UserResolves>,
    Runtime.LitViewDeclarationTemplate<UserResolves>,
    Root.LitViewDeclarationTemplate,
    Runtime.LitViewDeclarationTemplate
  >;
  NormalizedLitViewDeclaration: SameResolves<
    Root.NormalizedLitViewDeclaration<UserResolves>,
    Runtime.NormalizedLitViewDeclaration<UserResolves>,
    Root.NormalizedLitViewDeclaration,
    Runtime.NormalizedLitViewDeclaration
  >;
  RoutedLitComponent: SameResolves<
    Root.RoutedLitComponent<UserResolves>,
    Runtime.RoutedLitComponent<UserResolves>,
    Root.RoutedLitComponent,
    Runtime.RoutedLitComponent
  >;
  RoutedLitElement: SameResolves<
    Root.RoutedLitElement<UserResolves>,
    Runtime.RoutedLitElement<UserResolves>,
    Root.RoutedLitElement,
    Runtime.RoutedLitElement
  >;
  RoutedLitTemplate: SameResolves<
    Root.RoutedLitTemplate<UserResolves>,
    Runtime.RoutedLitTemplate<UserResolves>,
    Root.RoutedLitTemplate,
    Runtime.RoutedLitTemplate
  >;
  TypedLitStateDeclaration: SameResolves<
    Root.TypedLitStateDeclaration<UserResolves>,
    Runtime.TypedLitStateDeclaration<UserResolves>,
    Root.TypedLitStateDeclaration,
    Runtime.TypedLitStateDeclaration
  >;
  TypedLitViewComponent: SameResolves<
    Root.TypedLitViewComponent<UserResolves>,
    Runtime.TypedLitViewComponent<UserResolves>,
    Root.TypedLitViewComponent,
    Runtime.TypedLitViewComponent
  >;
  TypedLitViewDeclaration: SameResolves<
    Root.TypedLitViewDeclaration<UserResolves>,
    Runtime.TypedLitViewDeclaration<UserResolves>,
    Root.TypedLitViewDeclaration,
    Runtime.TypedLitViewDeclaration
  >;
  UIViewInjectedProps: SameResolves<
    Root.UIViewInjectedProps<UserResolves>,
    Runtime.UIViewInjectedProps<UserResolves>,
    Root.UIViewInjectedProps,
    Runtime.UIViewInjectedProps
  >;
  UIViewResolves: SameResolves<
    Root.UIViewResolves<UserResolves>,
    Runtime.UIViewResolves<UserResolves>,
    Root.UIViewResolves,
    Runtime.UIViewResolves
  >;
  isRoutedLitElement: SameResolves<
    typeof Root.isRoutedLitElement<UserResolves>,
    typeof Runtime.isRoutedLitElement<UserResolves>,
    typeof Root.isRoutedLitElement,
    typeof Runtime.isRoutedLitElement
  >;
}

declare const resolvesParity: ResolvesParity;

accepts<Record<keyof ResolvesParity, [true, true, false]>>(resolvesParity);

accepts<Identical<Root.DefaultResolvesType, Runtime.DefaultResolvesType>>(true);

// `ResolvesOf` reads a bare record and an uninstantiated guard alike whatever their defaults.
accepts<Identical<Root.UIViewResolves, Runtime.UIViewResolves>>(true);

declare const rootGuard: typeof Root.isRoutedLitElement;

declare const runtimeGuard: typeof Runtime.isRoutedLitElement;

declare const rootComponent: unknown;

declare const runtimeComponent: unknown;

if (rootGuard(rootComponent) && runtimeGuard(runtimeComponent)) {
  accepts<
    Identical<
      ResolvesOf<typeof rootComponent>,
      ResolvesOf<typeof runtimeComponent>
    >
  >(true);
}

// @ts-expect-error -- `.` refuses resolves that aren't a record
accepts<Root.UIViewResolves<string>>('');

// @ts-expect-error -- so does the runtime; every other declaration passes its parameter here
accepts<Runtime.UIViewResolves<string>>('');
