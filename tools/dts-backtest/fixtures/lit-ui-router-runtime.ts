import { html, LitElement, type TemplateResult } from 'lit';
import type { RawParams, Transition } from 'ui-router-runtime';
import { memoryLocationPlugin } from 'ui-router-runtime/location/memory';
import {
  LitViewConfig,
  SrefStatusController,
  TransitionController,
  UIRouterLit,
  UIRouterLitElement,
  type UiView,
  isRoutedLitElement,
  srefActiveClass,
  srefAriaCurrent,
  srefHref,
  uiSref,
  uiSrefActive,
  viewRendered,
  type LitStateDeclaration,
  type RoutedLitTemplate,
  type SrefStatus,
  type TransitionCallback,
  type TypedLitStateDeclaration,
  type UIViewInjectedProps,
  type UiOnExit,
  type UiOnParamsChanged,
} from 'lit-ui-router/runtime';
import * as pure from 'lit-ui-router/runtime/pure';

class Detail extends LitElement implements UiOnParamsChanged, UiOnExit {
  uiViewProps?: UIViewInjectedProps;

  uiOnParamsChanged(params: RawParams, trans?: Transition): void {
    void params.id;
    void trans?.to().name;
  }

  uiCanExit(): boolean {
    return true;
  }

  render(): TemplateResult {
    return html`<p>${this.uiViewProps?.router.globals.current.name}</p>`;
  }
}

const home: RoutedLitTemplate = ({ router, resolves }) =>
  html`<a ${uiSref('detail', { id: 1 })}>${String(resolves.$transition$)}</a>
    <a
      href=${srefHref('home')}
      class=${srefActiveClass({ state: 'home' })}
      aria-current=${srefAriaCurrent({ state: 'home' })}
    ></a>
    <a ${uiSref('home')} ${uiSrefActive({ activeClasses: ['on'] })}
      >${router.globals.current.name}</a
    >`;

const states: LitStateDeclaration[] = [
  { name: 'home', url: '/', component: home },
  { name: 'detail', url: '/detail/:id', component: Detail, views: {} },
];

const typed: TypedLitStateDeclaration = {
  name: 'typed',
  component: (props: UIViewInjectedProps) => void props.router,
};

export const router: UIRouterLit = new UIRouterLit();

router.plugin(memoryLocationPlugin);

states.forEach((state) => router.stateRegistry.register(state));

router.stateRegistry.register(typed);

router.start();

const routerEl: UIRouterLitElement = new UIRouterLitElement();

routerEl.uiRouter = router;

const view: UiView = new pure.UiView();

view.name = 'main';

routerEl.append(view);

export const isElement: boolean = isRoutedLitElement(Detail);

export const loadView = (config: LitViewConfig): Promise<LitViewConfig> =>
  config.load();

export const configType: typeof LitViewConfig = LitViewConfig;

class Host extends LitElement {
  status = new SrefStatusController(this, { state: 'home' });
  transitions = new TransitionController(this, {
    events: ['onSuccess'],
    callback: ((trans) => void trans?.to()) satisfies TransitionCallback,
  });

  render(): TemplateResult {
    const status: SrefStatus | undefined = this.status.status;

    return html`${status?.active} ${this.transitions.current?.name}`;
  }
}

export const host: Host = new Host();

export const rendered: Promise<void> = viewRendered(router);
