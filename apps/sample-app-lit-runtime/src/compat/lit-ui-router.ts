/**
 * `lit-ui-router` in this app, for vite and tsc alike: the runtime entry, with
 * the view types the shared code takes a resolves type argument on.
 */
import type { LitElement, TemplateResult } from 'lit';
import type {
  DefaultResolvesType,
  UIViewInjectedProps as RuntimeProps,
} from 'lit-ui-router/runtime';
import type { _ViewDeclaration } from 'ui-router-runtime/views';

export * from 'lit-ui-router/runtime';

// The runtime entry's view types take no resolves type yet (#2841).
export interface UIViewInjectedProps<
  T extends DefaultResolvesType = DefaultResolvesType,
> extends Omit<RuntimeProps, 'resolves'> {
  resolves: T;
}

export type RoutedLitTemplate<
  T extends DefaultResolvesType = DefaultResolvesType,
> = (props: UIViewInjectedProps<T>) => TemplateResult;

export interface RoutedLitElement<
  T extends DefaultResolvesType = DefaultResolvesType,
> {
  new (props: UIViewInjectedProps<T>): LitElement & {
    uiViewProps?: UIViewInjectedProps<T>;
  };

  sticky?: boolean;
}

export type LitViewDeclaration<
  T extends DefaultResolvesType = DefaultResolvesType,
> =
  | (_ViewDeclaration & {
      component: RoutedLitTemplate<T> | RoutedLitElement<T>;
    })
  | (RoutedLitElement<T> & _ViewDeclaration)
  | (RoutedLitTemplate<T> & _ViewDeclaration);
