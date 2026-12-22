import { nothing } from 'lit';
import type {
  ChildPart,
  ReactiveController,
  ReactiveControllerHost,
  ReactiveElement,
  TemplateResult,
} from 'lit';
import { AsyncDirective } from 'lit/async-directive.js';
import {
  directive,
  type DirectiveResult,
  type PartInfo,
  PartType,
} from 'lit/directive.js';
import type {
  ActiveUIView,
  ResolveContext,
  ViewConfig,
  ViewContext,
} from '@uirouter/core';

import { contextRequestEventName } from './context.js';
import type { UIRouterLit } from './core.js';
import { warnMissingRouter } from './dev-warn.js';
import type { UiViewContextEvent } from './events.js';
import {
  contextRequester,
  seekRegistrationParent,
  uiViewContextEventName,
} from './events.js';
import type { RoutedLitTemplate } from './interface.js';
import { keyedView } from './keyed-view.js';
import { routedElementOf } from './routed-element.js';
import { LitViewConfig } from './lit-view-config.js';
import { isFunction } from './predicates.js';
import {
  routedViewTemplate,
  runtimeRoutedViewTemplate,
} from './routed-view.js';
import { resolveContextOf } from './router-hooks.js';
import { RouterSubscribers, subscribeRouter } from './router-subscription.js';
import { setViewHost } from './view-rendered.js';
import {
  createViewRegistration,
  type DeregisterFn,
  markParamsSeen,
  nextViewId,
  registerView,
  replayMissedParams,
  routedComponentOf,
} from './view-registration.js';

/**
 * Options for {@link UiViewController}.
 *
 * @category controllers
 */
export interface UiViewControllerOptions {
  /** The view name the outlet fills; omitted or empty selects the `$default` view, as on `<ui-view>`. */
  name?: string;

  /**
   * The {@link UIRouterLit} instance to render for.
   *
   * The controller offers it to the host's descendants over the router
   * `context-request`, so `uiSref` links in the host's template and views in
   * the routed component find it with no <code>&lt;ui-router&gt;</code>.
   *
   * When omitted, the controller discovers the router from an ancestor
   * <code>&lt;ui-router&gt;</code> (or <code>&lt;ui-view&gt;</code>) each time
   * the host connects, and follows the placeholder router a
   * <code>&lt;ui-router&gt;</code> mints for itself to the one that replaces it.
   */
  router?: UIRouterLit;
}

/** The outlet each host holds; a host fills one view. */
const outlets = new WeakMap<HTMLElement, UiViewController>();

type OutletPartCallback = (part: ChildPart, connected: boolean) => void;

type OutletValue = TemplateResult | DirectiveResult | typeof nothing;

/** Renders the outlet's output and reports the child part holding it. */
class OutletDirective extends AsyncDirective {
  private part?: ChildPart;

  private onPart?: OutletPartCallback;

  constructor(partInfo: PartInfo) {
    super(partInfo);

    if (partInfo.type !== PartType.CHILD) {
      throw new Error(
        'UiViewController.outlet() must be used in child position',
      );
    }
  }

  render(_onPart: OutletPartCallback, value: OutletValue): OutletValue {
    return value;
  }

  override update(
    part: ChildPart,
    [onPart, value]: Parameters<this['render']>,
  ): OutletValue {
    this.part = part;
    this.onPart = onPart;
    onPart(part, true);

    return this.render(onPart, value);
  }

  protected override disconnected(): void {
    this.onPart?.(this.part!, false);
  }

  protected override reconnected(): void {
    this.onPart?.(this.part!, true);
  }
}

const outletDirective = directive(OutletDirective);

/** Whether `node` lies in `part`'s content, through any shadow roots between them. */
function isInPart(part: ChildPart, node: Node | null): boolean {
  const { parentNode: container, startNode, endNode } = part;

  while (node && node.parentNode !== container) {
    node = node instanceof ShadowRoot ? node.host : node.parentNode;
  }

  if (!node || node === startNode || node === endNode) {
    return false;
  }

  return (
    (!startNode ||
      !!(
        startNode.compareDocumentPosition(node) &
        Node.DOCUMENT_POSITION_FOLLOWING
      )) &&
    (!endNode ||
      !!(
        node.compareDocumentPosition(endNode) & Node.DOCUMENT_POSITION_FOLLOWING
      ))
  );
}

/** The first element in `part`'s content, as `firstElementChild` is to a `<ui-view>`. */
function firstElementIn(part: ChildPart): Element | null {
  const { parentNode, startNode, endNode } = part;

  for (
    let node = startNode ? startNode.nextSibling : parentNode.firstChild;
    node && node !== endNode;
    node = node.nextSibling
  ) {
    if (node instanceof Element) {
      return node;
    }
  }

  return null;
}

/**
 * A Lit
 * {@link https://lit.dev/docs/composition/controllers/ | ReactiveController}
 * that fills a view from the host's own template, without a
 * <code>&lt;ui-view&gt;</code> element: call {@link UiViewController.outlet}
 * where the routed component belongs.
 *
 * It registers with the router the way a <code>&lt;ui-view&gt;</code> in the
 * host's place would: named under the enclosing view, and the parent of any
 * <code>&lt;ui-view&gt;</code> (or another outlet's host) the routed
 * component renders. The routed component's `uiCanExit` and
 * `uiOnParamsChanged` hooks run as they do under
 * <code>&lt;ui-view&gt;</code>.
 *
 * A host holds one outlet: a second `UiViewController` on the same host
 * throws. A host with named views renders
 * <code>&lt;ui-view name="…"&gt;</code> elements in place of the outlet.
 *
 * Passed a `router`, the outlet needs no lit-ui-router elements at all: plain
 * lit templates, this controller and `uiSref` on plain anchors, all from
 * `lit-ui-router/pure`.
 *
 * It renders on the client only: `lit-ui-router-ssr` neither prerenders nor
 * hydrates an outlet.
 *
 * @example Render the routed view inside the host's layout
 * ```ts
 * import { html, LitElement } from 'lit';
 * import { UiViewController } from 'lit-ui-router';
 *
 * class AppShell extends LitElement {
 *   private readonly view = new UiViewController(this);
 *
 *   render() {
 *     return html`<nav>…</nav><main>${this.view.outlet()}</main>`;
 *   }
 * }
 * ```
 *
 * @example With no lit-ui-router elements
 * ```ts
 * import { html, LitElement } from 'lit';
 * import { UIRouterLit, UiViewController, uiSref } from 'lit-ui-router/pure';
 *
 * const router = new UIRouterLit();
 * // …plugins and states…
 *
 * class HelloApp extends LitElement {
 *   private readonly view = new UiViewController(this, { router });
 *
 *   render() {
 *     return html`<a ${uiSref('hello')}>Hello</a>
 *       <main>${this.view.outlet()}</main>`;
 *   }
 * }
 * ```
 *
 * @category controllers
 */
export class UiViewController implements ReactiveController {
  private readonly host: ReactiveControllerHost & HTMLElement;

  private readonly options: UiViewControllerOptions;

  private readonly id = nextViewId();

  private router?: UIRouterLit;

  /** The router the registration was made with; a late provider supersedes it. */
  private registeredRouter?: UIRouterLit;

  private registration?: ActiveUIView;

  // Outlives the per-connect registration, so a re-attached host keeps its routed element.
  private appliedConfig?: LitViewConfig;

  private component: RoutedLitTemplate | null = null;

  private resolveContext?: ResolveContext;

  /** The element a class component rendered; a template component's is read from the outlet part. */
  private classElement?: Element;

  private readonly deregisterFns: DeregisterFn[] = [];

  /** drops the subscription to a provider that may still replace its router */
  private unsubscribe?: DeregisterFn;

  private readonly routerSubscribers = new RouterSubscribers();

  /** The child part `outlet()` renders into, until the host's template drops it. */
  private outletPart?: ChildPart;

  /**
   * @throws an `Error` when `host` already holds a `UiViewController`
   */
  constructor(
    host: ReactiveControllerHost & HTMLElement,
    options: UiViewControllerOptions = {},
  ) {
    if (outlets.has(host)) {
      throw new Error(
        `lit-ui-router: <${host.localName}> already has a UiViewController, and a host holds one outlet. Render <ui-view name="…"> elements in its place for named views.`,
      );
    }

    outlets.set(host, this);
    this.host = host;
    this.options = options;
    this.router = options.router;
    host.addController(this);
  }

  /**
   * The routed view, or nothing while no component fills the view. Call it
   * once in the host's `render`, in child position.
   *
   * Only views and `uiSref` links inside this output take the outlet as their
   * parent view; a <code>&lt;ui-view name="…"&gt;</code> or link elsewhere in
   * the host's template belongs to the view above.
   */
  outlet(): DirectiveResult {
    const { component, router, resolveContext, appliedConfig } = this;

    if (!component || !router || !appliedConfig) {
      this.classElement = undefined;

      return outletDirective(this.onOutletPart, nothing);
    }

    // `ui-router-runtime`'s path nodes carry no resolvables, so there is no resolve context to read.
    const result = resolveContext
      ? routedViewTemplate(component, router, resolveContext)
      : runtimeRoutedViewTemplate(component, router, appliedConfig.path);

    this.classElement = routedElementOf(result);

    return outletDirective(
      this.onOutletPart,
      // Two states sharing a template would otherwise reuse its nodes, which read the old state's context at connect.
      this.classElement ? result : keyedView(appliedConfig, result),
    );
  }

  private readonly onOutletPart = (
    part: ChildPart,
    connected: boolean,
  ): void => {
    if (connected) {
      this.outletPart = part;

      return;
    }

    // A detached host keeps its part: the re-attach replays missed params to the template root in it.
    if (this.outletPart === part && this.host.isConnected) {
      this.outletPart = undefined;
      this.classElement = undefined;
    }
  };

  /**
   * The element the routed component rendered, once {@link outlet} has
   * rendered it: a class component's instance, or the first element a
   * template component rendered. `null` for a template that renders no
   * element, while no component fills the view, or after the host's template
   * stops rendering the outlet.
   */
  get routedElement(): Element | null {
    if (this.classElement) {
      return this.classElement;
    }

    return this.component && this.outletPart
      ? firstElementIn(this.outletPart)
      : null;
  }

  /** @internal */
  get fqn(): string | undefined {
    return this.registration?.fqn;
  }

  /** @internal */
  get viewContext(): ViewContext | undefined {
    return this.registration?.config?.viewDecl.$context;
  }

  /**
   * The router this outlet renders for; a parent seek made for another gets no parent.
   *
   * @internal
   */
  get uiRouter(): UIRouterLit | undefined {
    return this.router;
  }

  /** @internal */
  get isUpdatePending(): boolean {
    // SAFETY: a `ReactiveControllerHost` that reports pending updates is a `ReactiveElement`
    return !!(this.host as Partial<ReactiveElement>).isUpdatePending;
  }

  /** @internal */
  get updateComplete(): Promise<boolean> {
    return this.host.updateComplete;
  }

  /** @internal */
  requestUpdate(): void {
    this.host.requestUpdate();

    const instance:
      | (Partial<Pick<ReactiveElement, 'requestUpdate'>> & Element)
      | null = this.routedElement;

    if (isFunction(instance?.requestUpdate)) {
      instance.requestUpdate();
    }
  }

  /** @internal */
  hostConnected(): void {
    this.host.addEventListener(
      uiViewContextEventName,
      // SAFETY: only `UiViewContextEvent`s are dispatched under this name
      this.onUiViewContextEvent as EventListener,
    );

    if (this.options.router) {
      this.host.addEventListener(
        contextRequestEventName,
        this.onContextRequest,
      );
    } else {
      this.seekRouter();
    }

    this.register();
  }

  /** @internal */
  hostUpdate(): void {
    // A provider that upgraded after the host connected answers now, ahead of the render that reads the outlet.
    if (
      !this.registeredRouter &&
      !this.options.router &&
      this.host.isConnected
    ) {
      this.seekRouter();
      this.register();
    }
  }

  /** @internal */
  hostUpdated(): void {
    // Only after an update: `hostUpdate` re-seeks first, so a provider that upgraded late has answered.
    if (!this.router) {
      warnMissingRouter(
        this.host,
        `new UiViewController() on <${this.host.localName}>`,
        'will never render a routed view',
      );
    }
  }

  /** @internal */
  hostDisconnected(): void {
    this.host.removeEventListener(
      uiViewContextEventName,
      // SAFETY: only `UiViewContextEvent`s are dispatched under this name
      this.onUiViewContextEvent as EventListener,
    );
    this.host.removeEventListener(
      contextRequestEventName,
      this.onContextRequest,
    );
    this.unsubscribe?.();
    this.unsubscribe = undefined;
    this.deregister();
  }

  private seekRouter(): void {
    this.unsubscribe?.();

    const { router, unsubscribe } = subscribeRouter(
      this.host,
      this.onRouterReplaced,
    );

    // A reconnect outside any provider keeps the router it had.
    this.router = router ?? this.router;
    this.unsubscribe = unsubscribe;
  }

  private readonly onRouterReplaced = (router: UIRouterLit): void => {
    this.router = router;
    this.register();
  };

  /** Counts deregistrations, so a registration overtaken while it synced can tell. */
  private deregistrations = 0;

  private register(): void {
    this.deregister();

    const { router, id, deregistrations } = this;

    this.registration = createViewRegistration({
      id,
      name: this.options.name ?? '',
      parentView: seekRegistrationParent(this.host, router),
      router,
      configUpdated: this.configUpdated,
    });
    setViewHost(this.registration, this);

    if (!router) {
      return;
    }

    // Core lists the view before a sync that throws, so a retry from hostUpdate would list it twice.
    this.registeredRouter = router;

    const deregisters = registerView(router, this.registration, this);

    // The sync above ran app code that registered this outlet again, or detached its host.
    if (deregistrations !== this.deregistrations || !this.host.isConnected) {
      for (const deregister of deregisters) deregister();

      return;
    }

    this.deregisterFns.push(...deregisters);
  }

  private deregister(): void {
    this.deregistrations++;
    this.registeredRouter = undefined;

    while (this.deregisterFns.length) {
      this.deregisterFns.shift()?.();
    }
  }

  private readonly configUpdated = (config: ViewConfig): void => {
    const registration = this.registration;

    if (!config) {
      this.appliedConfig = undefined;
      this.component = null;
      this.host.requestUpdate();

      return;
    }

    const applied = this.appliedConfig === config;

    if (
      !registration ||
      !(config instanceof LitViewConfig) ||
      (applied && registration.config === config)
    ) {
      return;
    }

    // A new registration after a re-attach: the kept element missed the transitions that ran while detached.
    if (applied) {
      registration.config = config;
      replayMissedParams(this.router, registration, this);

      return;
    }

    this.router?.trace?.traceUIViewConfigUpdated(
      registration,
      config.viewDecl.$context!,
    );
    this.appliedConfig = config;
    markParamsSeen(this.router, this);
    registration.config = config;
    this.resolveContext = resolveContextOf(config.path, this.router);
    this.component = routedComponentOf(config);
    this.host.requestUpdate();
  };

  /** Offers the router from the options to the host's descendants. */
  private readonly onContextRequest = (event: Event): void => {
    // The host's own requests belong to the provider above.
    if (contextRequester(event) === this.host) {
      return;
    }

    this.routerSubscribers.answer(event, this.options.router, false);
  };

  /** Answers the parent seek of a view inside the outlet's output with this outlet. */
  private readonly onUiViewContextEvent = (event: UiViewContextEvent) => {
    // A seek from outside the output, the host's own included, belongs to the view above.
    const { outletPart } = this;

    // SAFETY: a `UiViewContextEvent` is dispatched from an element
    const seeker = event.composedPath()[0] as Node;

    if (!outletPart || !isInPart(outletPart, seeker)) {
      return;
    }

    event.stopImmediatePropagation();
    event.detail.parentView = this;
  };
}
