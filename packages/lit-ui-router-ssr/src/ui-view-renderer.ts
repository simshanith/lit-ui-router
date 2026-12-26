// The server half of `<ui-view>`: the element's own registration and resolve reads, run against the scoped router and written into the light DOM.
import { ElementRenderer, LitElementRenderer } from '@lit-labs/ssr';
import { renderLight } from '@lit-labs/ssr-client/directives/render-light.js';
import type { RenderInfo } from '@lit-labs/ssr';
import type { ThunkedRenderResult } from '@lit-labs/ssr/lib/render-result.js';
import { collectResultSync } from '@lit-labs/ssr/lib/render-result.js';
import { renderValue } from '@lit-labs/ssr/lib/render-value.js';
import { LitElement } from 'lit';
import type { TemplateResult } from 'lit';
import { html as staticHtml, unsafeStatic } from 'lit/static-html.js';
import {
  LitViewConfig,
  isRoutedClassRenderer,
  isRoutedLitElement,
  routedElementOf,
  routedViewTemplateFor,
} from 'lit-ui-router/view';
import { getScopedRouter } from 'lit-ui-router/context';
import { isLightDomClass } from './light-dom-brand.js';
import { LightElementRenderer } from './light-element-renderer.js';
import { PART_CLOSE, prefixInterior } from './served-interior.js';

/** The router a render is scoped to, on either router package. */
type ScopedRouter = NonNullable<ReturnType<typeof getScopedRouter>>;

/** What that router's view service takes from a `<ui-view>`. */
type ActiveUIView = Parameters<
  ScopedRouter['viewService']['registerUIView']
>[0];

/** What it hands one back. */
type ViewConfig = Parameters<ActiveUIView['configUpdated']>[0];

/** The tag this renderer answers for. */
const TAG = 'ui-view';

/** `<ui-view name>` selects a named view; an empty name is the `$default` one. */
const DEFAULT_VIEW = '$default';

// Server-render ids live in their own sequence: nothing on this side shares a registry with the client's `<ui-view>` counter.
let viewIdCounter = 0;

// Every `<ui-view>` between the render root and the one now rendering. A render is synchronous and depth-first, so the last entry is the parent view.
const openViews: UiViewRenderer[] = [];

// The fqn of each view the render in progress drew a routed component into, when a caller collects them.
let drawnViews: string[] | undefined;

/**
 * Runs `draw`, collecting the fully qualified name of every `<ui-view>` it
 * drew a routed component into, parent first.
 *
 * @internal
 */
export const collectDrawnViews = <T>(draw: () => T): [T, string[]] => {
  const outer = drawnViews;
  const views: string[] = [];
  drawnViews = views;

  try {
    return [draw(), views];
  } finally {
    drawnViews = outer;
  }
};

/**
 * Keys, on the render's router, the state the served view now rendering is
 * for; `lit-ui-router` reads it as the relative base of an sref. A
 * `Symbol.for` key, not an import, so a `lit-ui-router` that predates it
 * ignores it.
 */
const viewContextSlot: unique symbol = Symbol.for('lit-ui-router#view-context');

/** A router as the served view writes it; the router's type declares no such member. */
interface ViewContextSlot {
  [viewContextSlot]?: string;
}

/** The registration a server `<ui-view>` hands core, before any config arrives. */
type Registration = Omit<ActiveUIView, 'config'> & { config?: ViewConfig };

const escapeAttribute = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/"/g, '&quot;');

/** Stands in for the element's markup while lit writes the slot markers around it. */
const SLOT_SENTINEL = 'ui-view-routed-element-slot';

// Anchored: only the wrapper template's own marker leads; the element's render keeps the ones it binds against.
const NODE_MARKER = /^<!--lit-node \d+-->/;

/**
 * Writes `element` itself through `LitElementRenderer`: the renderer's own
 * instance is replaced by the one core built, so its render reads the props
 * core assigned. A `LightDomHydrating` class goes through
 * `LightElementRenderer`, which writes its render into its light DOM.
 */
const renderElement = (element: LitElement, renderInfo: RenderInfo): string => {
  const tag = element.localName;

  if (!tag) {
    throw new Error(
      `lit-ui-router-ssr: a routed LitElement class must be on the customElements registry to prerender: ${element.constructor.name}`,
    );
  }

  // SAFETY: a LitElement's constructor is its custom element class.
  const hydratesLight = isLightDomClass(
    element.constructor as typeof HTMLElement,
  );

  // Only an override can render into the element itself, so lit's own `createRenderRoot()`, which attaches a shadow root, is never called here.
  const lightRoot =
    // oxlint-disable-next-line typescript/dot-notation -- dot access to a protected member does not typecheck
    element['createRenderRoot'] !== LitElement.prototype['createRenderRoot'] &&
    // oxlint-disable-next-line typescript/dot-notation -- dot access to a protected member does not typecheck
    element['createRenderRoot']() === element;

  class Seated extends (hydratesLight
    ? LightElementRenderer
    : LitElementRenderer) {
    static override matchesClass(ctor: typeof HTMLElement): boolean {
      return ctor === element.constructor;
    }

    constructor(tagName: string) {
      super(tagName);
      this.element = element;
    }

    // A declarative shadow root would hide a light-DOM render, so an unbranded one is served empty and renders cold.
    override renderShadow(info: RenderInfo): ThunkedRenderResult | undefined {
      return lightRoot ? undefined : super.renderShadow(info);
    }
  }

  const name = unsafeStatic(tag);

  // `@lit-labs/ssr` reaches a renderer's `renderLight()` only through this directive in the element's child part.
  const template = hydratesLight
    ? staticHtml`<${name}>${renderLight()}</${name}>`
    : staticHtml`<${name}></${name}>`;

  const markup = collectResultSync(
    renderValue(template, {
      ...renderInfo,
      elementRenderers: [Seated, ...renderInfo.elementRenderers],
    }),
  );

  // The element is a leaf value of the client's slot part: its own pair and node marker belong to a template the client never renders.
  return markup
    .slice(markup.indexOf('-->') + 3, markup.length - PART_CLOSE.length)
    .replace(NODE_MARKER, '');
};

/** A class view's markup: core's template, with the element written into the slot it places it in. */
const renderClassView = (
  result: TemplateResult,
  element: LitElement,
  renderInfo: RenderInfo,
): string => {
  // @lit-labs/ssr writes a node value as text, so the sentinel holds the slot while lit writes its markers.
  const slots: TemplateResult = {
    ...result,
    values: result.values.map((value) =>
      value === element ? SLOT_SENTINEL : value,
    ),
  };

  return collectResultSync(renderValue(slots, renderInfo)).replace(
    SLOT_SENTINEL,
    () => renderElement(element, renderInfo),
  );
};

/**
 * Renders the routed component of a `<ui-view>` into the element's light DOM,
 * between the part markers its client-side `render()` hydrates against.
 *
 * The renderer does what the element does on connect: it registers an
 * `ActiveUIView` with the router's view service under the address its `name`
 * attribute and its enclosing `<ui-view>`s spell, takes the `ViewConfig` the
 * registration syncs back, and renders the view declaration's component over
 * that config's path, with the same `{ router, resolves, transition }` props
 * the element hands it. The registration is dropped again as soon as the markup is written, so a render
 * leaves the view service as it found it.
 *
 * The router comes from the `withRouterSync` scope {@link prerender} opens, so
 * the renderer needs no configuration of its own and goes into
 * `elementRenderers` as a class.
 *
 * An address no state routes renders nothing between its markers, which is what
 * the client's own first render of that view produces.
 *
 * The template comes from `routedViewTemplateFor` in `lit-ui-router/view`, over
 * the same render `<ui-view>` runs, so the served markup and the client's first render share
 * one source. A routed `LitElement` class, plain or `sticky`, is built by core
 * and written through `LitElementRenderer` into the first of the two element
 * slots `<ui-view>` places a class in, with its props assigned before it
 * renders; the served view hands that element back to core at its wake. A
 * `LightDomHydrating` class is written through `LightElementRenderer`, its
 * render in its light DOM, and hydrates there in place. Any other class that
 * renders into its own light DOM is written bare, with no shadow root, and
 * renders cold into the element the client adopts.
 *
 * The pair around the component is written plain, so the walk hydrating the
 * view's surroundings reads it as the `uiViewSlot()` child part and stops
 * there; every marker between that pair carries the served-marker prefix, so
 * the same walk reads past the view's interior and `lit-ui-router-ssr/client`
 * reveals it at that view's own wake. Collecting the component's markup to
 * prefix it is synchronous, so a component whose render awaits is not served.
 *
 * @example
 * ```ts
 * import { html } from 'lit';
 * import type { UIRouterLit } from 'lit-ui-router';
 * import { uiViewSlot } from 'lit-ui-router-ssr/client';
 *
 * // `uiViewSlot()` is the use site's opt-in: it is what reaches this
 * // renderer's `renderLight()`, and it commits nothing on the client.
 * const page = (router: UIRouterLit) =>
 *   html`<ui-router .uiRouter=${router}><ui-view>${uiViewSlot()}</ui-view></ui-router>`;
 * ```
 */
export class UiViewRenderer extends ElementRenderer {
  /** Answers for `<ui-view>`, whatever class the tag is registered with. */
  static override matchesClass(
    _ceClass: typeof HTMLElement,
    tagName: string,
  ): boolean {
    return tagName === TAG;
  }

  /** No element instance is created, so attributes are held here and written back verbatim. */
  private readonly attributes: Map<string, string> = new Map();

  // oxlint-disable-next-line no-unused-private-class-members -- used through openViews.at(-1), a receiver oxlint 1.98 misses
  private data?: Registration;

  private config?: ViewConfig & LitViewConfig;

  /** @internal */
  override setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }

  /** @internal */
  override renderAttributes(): ThunkedRenderResult {
    return [...this.attributes].map(([name, value]) =>
      value === '' ? ` ${name}` : ` ${name}="${escapeAttribute(value)}"`,
    );
  }

  /** The view's fully qualified name — `$default.detail` under a parent view. */
  private get fqn(): string {
    const name = this.attributes.get('name') || DEFAULT_VIEW;
    const parent = openViews.at(-1)?.data?.fqn;

    return parent ? `${parent}.${name}` : name;
  }

  /** The state context the view was created in: the parent view's, or the root. */
  private creationContext(
    router: ScopedRouter,
  ): ActiveUIView['creationContext'] {
    const parent = openViews.at(-1)?.config?.viewDecl.$context;

    return parent ?? router.stateRegistry.root();
  }

  private register(router: ScopedRouter): () => void {
    const name = this.attributes.get('name') || DEFAULT_VIEW;

    const data: Registration = {
      $type: 'lit',
      id: viewIdCounter++,
      name,
      fqn: this.fqn,
      creationContext: this.creationContext(router),
      configUpdated: (config: ViewConfig) => {
        if (config instanceof LitViewConfig) this.config = config;
      },
      config: undefined,
    };

    this.data = data;

    // registerUIView syncs, so `configUpdated` has already run when this returns.
    // SAFETY: core never reads `config`; the view takes its config from `configUpdated`.
    return router.viewService.registerUIView(data as ActiveUIView);
  }

  /** @internal */
  override renderLight(
    renderInfo: RenderInfo,
  ): ThunkedRenderResult | undefined {
    const router = getScopedRouter();

    if (!router) return undefined;
    const deregister = this.register(router);
    const config = this.config;

    const component = config?.viewDecl.component;

    if (!config || !component) {
      deregister();

      return undefined;
    }

    drawnViews?.push(this.fqn);

    return [
      () => {
        openViews.push(this);
        // SAFETY: the slot is an optional member the router's type does not declare
        const slot = router as ViewContextSlot;
        const outer = slot[viewContextSlot];
        // Relative sref names inside, constructors included, resolve against this view's state, as the client's `viewContext` does.
        slot[viewContextSlot] = config.viewDecl.$context?.name;

        try {
          const result = routedViewTemplateFor(component, router, config.path);

          const isClass =
            isRoutedLitElement(component) || isRoutedClassRenderer(component);

          // SAFETY: core renders a routed class as an instance of that LitElement subclass
          const element = isClass
            ? (routedElementOf(result) as LitElement | undefined)
            : undefined;

          // renderValue writes the `<!--lit-part digest-->` pair the element's own render() hydrates against; collecting it here is what lets the interior be prefixed.
          return prefixInterior(
            element
              ? renderClassView(result, element, renderInfo)
              : collectResultSync(renderValue(result, renderInfo)),
          );
        } finally {
          // the outermost view leaves the router as it found it, with no own slot
          if (outer === undefined) delete slot[viewContextSlot];
          else slot[viewContextSlot] = outer;
          openViews.pop();
          deregister();
        }
      },
    ];
  }
}
