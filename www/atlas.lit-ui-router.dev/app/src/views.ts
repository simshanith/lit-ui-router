/**
 * The views. Everything renders into the LIGHT DOM so the generated
 * `sheets/atlas.css` — the drawing set's own chrome, lifted verbatim out of
 * www/atlas.lit-ui-router.dev/generator/chrome.mjs — styles the plates.
 */
import type { Rejection, Transition, UIRouter } from 'ui-router-runtime';
import type { SubscriptionRef } from 'effect';
import { LitElement, ReactiveElement, html, isServer, noChange, nothing, svg } from 'lit';
import type { PropertyValues, TemplateResult } from 'lit';
import { live } from 'lit/directives/live.js';
import { ref } from 'lit/directives/ref.js';
import { unsafeHTML } from 'lit/directives/unsafe-html.js';
import { srefActiveClass, srefAriaCurrent, srefHref } from 'lit-ui-router/runtime/pure';
import type { RoutedLitTemplate, UIRouterLit } from 'lit-ui-router/runtime';
import { LightDomHydrating, lightSlot, uiViewSlot } from 'lit-ui-router-ssr/client';
import { RefController } from 'lit-ui-router-effect';
import { errorRef, pendingRef, routeRef } from 'ui-router-effect';
import type { TypedRouteSnapshot } from 'ui-router-effect';
import type { TypedStateService } from 'ui-router-registry/runtime';
import type {
  AscentRow,
  Band,
  ExtraRow,
  Filter,
  IssueEntry,
  LabelKey,
  Manifest,
  SheetLabels,
  SheetRow,
  SliceRow,
  Thumb,
} from './manifest.ts';
import {
  ARTICLE,
  BASIS_SUBJECT,
  CARD,
  EMPTY_FILTER,
  LABEL_KEYS,
  ascent,
  bands,
  entryTitle,
  facet,
  findExtra,
  findSheet,
  isAppendix,
  isFiltered,
  kvVocabulary,
  labelledRows,
  matchesFilter,
  readFilter,
  sceneState,
  sheetAt,
  thumbSrc,
  sliceWalk,
  walkOf,
  without,
} from './manifest.ts';
import { loadCytoscape, runScripts } from './fragment.ts';
import type { FocusDetail } from './fragment.ts';
import { ICON_SPRITE, iconId } from './generated/icons.js';
import { FLAME_URL, GLOW_DARK_URL, GLOW_URL, LOGO_URL, UIROUTER_URL } from './generated/brand.js';
import { initCity } from './generated/city-init.js';
import type { CityScene } from './generated/city-init.js';
import { initSlice } from './generated/slice-init.js';
import type { SliceScene } from './generated/slice-init.js';
import { initBricks } from './generated/bricks-init.js';
import type { BricksScene } from './generated/bricks-init.js';
import { initBuilds } from './generated/builds-init.js';
import type { BuildsScene } from './generated/builds-init.js';
import { ARTIFACT } from './mode.ts';
import { readPref, setDevtools, setTrace } from './prefs.ts';
import type { PrefName, PrefState } from './prefs.ts';
import { SITE, href, sheetParams } from './routes.ts';
import type { SheetAddress } from './routes.ts';
import { titleFor } from './titles.ts';
import { runtime } from './runtime.ts';
import type { ThemeChoice } from './theme.ts';
import { applyTheme, readTheme } from './theme.ts';

/**
 * The rail's and the cards' active class. `srefActiveClass` writes no
 * `aria-current` — a `class` binding cannot reach a second attribute — so every
 * link that takes it takes `srefAriaCurrent` beside it, which is the behaviour
 * `uiSrefActive` used to supply implicitly on an anchor.
 */
const ACTIVE_CLASSES = ['is-active'];

/**
 * THE ARTICLE (T9, shipped 2026-09-06): a title keeps its THE, drawn as a
 * lowercase superior in the data face (`sup.art`, styled in the generated
 * sheets/atlas.css so the app and the artifact draw it alike).
 * Twins: `articleTitle` in generator/chrome.mjs and in prerender.ts.
 */
const THE: TemplateResult = html`<sup class="art">the&nbsp;</sup>`;

/**
 * THE WORDMARK — the atlas's one name for itself, plain uppercase THE ALTITUDE
 * ATLAS in the display face. The rail head and the cover title carry it as
 * text; the ledger sites — the sheet-head PROJECT line and the plates' title
 * blocks — wrap it in `.project-mark` (styled in sheets/atlas.css, so the face
 * travels with the mark, not with the site) and only the size differs.
 * Twin: `PROJECT_MARK` in generator/chrome.mjs and in prerender.ts.
 */
const PROJECT_MARK: TemplateResult = html`<span class="project-mark">THE ALTITUDE ATLAS</span>`;

const articleTitle = (title: string): TemplateResult =>
  ARTICLE.test(title) ? html`${THE}${entryTitle(title)}` : html`${title}`;

/** The live site — where every page the artifact does not route lives. */
const DOCS = 'https://lit-ui-router.dev';
const GITHUB = 'https://github.com/simshanith/lit-ui-router';
// the homes the colophon names: packages at npmx.dev, the atlas's files on its branch, each tool's own site
const BRANCH = `${GITHUB}/blob/www/atlas/`;
const npmUrl = (name: string) => `https://npmx.dev/package/${name}`;
const HOME = {
  npm: 'https://npmx.dev/',
  modelViewer: 'https://modelviewer.dev/',
  three: 'https://threejs.org/',
  navigation: 'https://developer.mozilla.org/en-US/docs/Web/API/Navigation_API',
  vite: 'https://vite.dev/',
  redirects: 'https://developers.cloudflare.com/pages/configuration/redirects/',
  lucide: 'https://lucide.dev/',
};
const ext = (href: string, inner: unknown) => html`<a href=${href} target="_blank" rel="noopener">${inner}</a>`;
const pkg = (name: string) => ext(npmUrl(name), html`<code>${name}</code>`);

/**
 * An in-app path for the ONE site that is not a router link: the key box's
 * `<form action>`, a plain GET target that takes no directive. Every real link
 * asks the router through `srefHref`, so the artifact build's `#/…` comes from
 * `hashLocationPlugin` (src/router.ts) and not from a string prefix here.
 */
const to = (path: string): string => (ARTIFACT ? `#${path}` : path);

/** A link out to a bare plate: relative on the site, absolute in the artifact. */
const out = (path: string): string => (ARTIFACT ? `${SITE}${path}` : path);

/** Artifact-only: a page on the live site is a different document, so open a new tab. */
const outTarget = ARTIFACT ? '_blank' : nothing;

/**
 * A link to a page the artifact does not route — a sheet, a plate in the
 * round, the issue log. On the site it is the router's link, active class and
 * `aria-current`; the artifact routes only the gallery and the colophon
 * (src/router.ts), so there it is the live site's page and neither mark.
 */
const goHref = (state: string): ReturnType<typeof srefHref> | string =>
  ARTIFACT ? `${SITE}${href.gallery}${state.slice('atlas.'.length)}/` : srefHref(state);
/** The same for a sheet and for a slice, whose urls carry a param. */
const goSheet = (sheet: SheetAddress): ReturnType<typeof srefHref> | string =>
  ARTIFACT ? `${SITE}${href.sheet(sheet)}` : srefHref('atlas.sheet', sheetParams(sheet));
const goSlice = (slug: string): ReturnType<typeof srefHref> | string =>
  ARTIFACT ? `${SITE}${href.slice(slug)}` : srefHref('atlas.slice', { slug });
/** A link inside a routed page to another sheet: the artifact draws none of these pages. */
const sheetHref = (sheet: SheetAddress): ReturnType<typeof srefHref> => srefHref('atlas.sheet', sheetParams(sheet));
/** The sheet drawn under a number the generator wrote: a miss is the generator's fault, so it throws. */
const drawn = (manifest: Manifest, num: string): SheetRow => {
  const row = findSheet(manifest, num);
  if (!row) throw new Error(`views: no sheet ${num} in the manifest`);
  return row;
};
const goClass = (options: Parameters<typeof srefActiveClass>[0]): ReturnType<typeof srefActiveClass> | string =>
  ARTIFACT ? '' : srefActiveClass(options);
const goCurrent = (options: Parameters<typeof srefAriaCurrent>[0]): ReturnType<typeof srefAriaCurrent> | typeof nothing =>
  ARTIFACT ? nothing : srefAriaCurrent(options);

// --- <atlas-plate> — a generated fragment, inserted and brought to life ----

// The view template writes the fragment as the element's children, so the
// element renders nothing of its own: it runs the fragment's scripts. `pin` is
// the url's `focus`; generator/focus.mjs holds the contract the scripts read it by.
export class AtlasPlate extends ReactiveElement {
  static override properties = {
    fragment: { attribute: false },
    needsCytoscape: { attribute: false },
    pin: { attribute: false },
  };

  declare fragment: string;
  declare needsCytoscape: boolean;
  declare pin: string | null;
  #seq = 0;

  constructor() {
    super();
    this.fragment = '';
    this.needsCytoscape = false;
    this.pin = null;
  }

  // Light DOM: the plates' scripts find their JSON islands with
  // document.getElementById, and atlas.css is a plain stylesheet.
  override createRenderRoot(): HTMLElement {
    return this;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    // scroll does not bubble; capture it from the plate's own wrap
    this.addEventListener('scroll', this.#markEnd, true);
  }

  override disconnectedCallback(): void {
    this.removeEventListener('scroll', this.#markEnd, true);
    super.disconnectedCallback();
  }

  // The scrolled plate marks its end so the SCROLL → fade clears the drawing's
  // right edge — the rule chrome.mjs writes.
  #markEnd = (event: Event): void => {
    const wrap = event.target;
    if (!(wrap instanceof HTMLElement) || !wrap.classList.contains('figure-wrap')) return;
    wrap.parentElement?.toggleAttribute(
      'data-end',
      wrap.scrollLeft + wrap.clientWidth >= wrap.scrollWidth - 1,
    );
  };

  override updated(changed: Map<PropertyKey, unknown>): void {
    if (!changed.has('fragment')) {
      if (changed.has('pin')) {
        const detail: FocusDetail = { focus: this.pin };
        this.dispatchEvent(new CustomEvent('atlas-focus-set', { detail }));
      }
      return;
    }
    if (!this.fragment) return;
    const seq = (this.#seq += 1);
    const boot = (): void => {
      if (seq !== this.#seq) return;
      // always set, so a plate never falls back to the address bar (the artifact routes by hash)
      this.dataset.focus = this.pin ?? '';
      runScripts(this);
    };
    if (this.needsCytoscape) void loadCytoscape().then(boot);
    else boot();
  }
}
customElements.define('atlas-plate', AtlasPlate);

// --- <atlas-city> — the 3D plate, and the layer that tears it down --------

// The 3D plates read their own `focus`: every other state reads none.
const SCENE_STATES: ReadonlySet<string | undefined> = new Set([
  'atlas.city',
  'atlas.plant',
  'atlas.bricks',
]);
const bricksPin = (route: TypedRouteSnapshot): string | null =>
  route.includes('atlas.bricks') ? route.params.focus : null;
/** A pin of two params, one string so the ref's equality holds. */
const pairOf = (pin: string | null): [string | null, string | null] =>
  pin === null ? [null, null] : (JSON.parse(pin) as [string | null, string | null]);
/** The city's pin: the member, and which of the two cities stands. The plant has the one. */
const cityPin = (route: TypedRouteSnapshot): string | null => {
  if (route.includes('atlas.city')) return JSON.stringify([route.params.focus, route.params.city]);
  return route.includes('atlas.plant') ? JSON.stringify([route.params.focus, null]) : null;
};

/**
 * The city in the round: a generated fragment around a <model-viewer>, wired by
 * a generated module.
 *
 * WHY THE ELEMENT OWNS THE TEARDOWN. The wiring holds a MutationObserver on
 * <html>, a color-scheme media listener, listeners and pending animation
 * frames, and a window hook — none of which the DOM reclaims when the routed
 * view is swapped. A router hook could dispose them, but the experimental layer
 * is deletable by design and this is not optional; the element that CREATED the
 * wiring is the one thing whose lifetime already matches it, so
 * `disconnectedCallback` is the hook. `updated` waits on the plate's own
 * `updateComplete` for "the fragment is in the DOM" — the same promise
 * `experimental/view-rendered.ts` chains, owned locally so `src/*.ts` stays
 * free of that directory. The pin is the url's `focus`, read by a
 * `RefController` over the router's one `routeRef` on the page's runtime and
 * handed to the scene on boot and on every change after it. Each plate names
 * its pin, wires its scene and hands the pin on in its own subclass.
 */
export abstract class AtlasScene<S extends { dispose(): void }> extends ReactiveElement {
  static override properties = {
    fragment: { attribute: false },
    lib: { attribute: false },
    router: { attribute: false },
  };

  declare fragment: string;
  /** The plate's library, resolved on entry: the <model-viewer> module. */
  declare lib: unknown;
  declare router: UIRouter | undefined;
  #scene: S | null = null;
  #seq = 0;
  #pin: RefController<[SubscriptionRef.SubscriptionRef<TypedRouteSnapshot>], string | null> | undefined;

  constructor() {
    super();
    this.fragment = '';
    this.lib = undefined;
    this.router = undefined;
  }

  override willUpdate(): void {
    // Served, the city upgrades before hydration hands <ui-router> the app's router, and never reconnects.
    if (!this.router || this.#pin) return;
    this.#pin = new RefController(this, [routeRef(this.router)], (route) => this.pinOf(route), {
      runtime,
      onChange: () => this.#select(),
    });
  }

  override createRenderRoot(): HTMLElement {
    return this;
  }

  override updated(changed: Map<PropertyKey, unknown>): void {
    if (changed.has('fragment') || changed.has('lib')) void this.#boot();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#teardown();
  }

  async #boot(): Promise<void> {
    const seq = (this.#seq += 1);
    const plate = this.querySelector('atlas-plate');
    if (!plate || !this.fragment || !this.lib) return;
    await plate.updateComplete; // the fragment (and its JSON island) is in the DOM
    if (seq !== this.#seq || !this.isConnected) return;
    this.#teardown();
    const scene = await this.raise(this.#pin?.value ?? null);
    // undefined = nothing was wired (no plate); a superseded boot disposes at once
    if (seq !== this.#seq || !this.isConnected) {
      scene?.dispose();
      return;
    }
    this.#scene = scene ?? null;
    this.#select(); // the url may have moved while the scene was raised
  }

  /** The plate's pin as the route carries it; null off the plate's state. */
  protected abstract pinOf(route: TypedRouteSnapshot): string | null;

  /** Wires the plate over the adopted fragment, opening on `pin`. */
  protected abstract raise(pin: string | null): Promise<S | undefined>;

  /** Hands a later pin to the wired scene. */
  protected abstract apply(scene: S, pin: string | null): void;

  #select(): void {
    if (this.#scene) this.apply(this.#scene, this.#pin?.value ?? null);
  }

  #teardown(): void {
    this.#scene?.dispose();
    this.#scene = null;
  }
}

/** The city and its working twin: the pin is a member's number and the city it stands in. */
export class AtlasCity extends AtlasScene<CityScene> {
  protected pinOf(route: TypedRouteSnapshot): string | null {
    return cityPin(route);
  }

  protected raise(pin: string | null): Promise<CityScene | undefined> {
    return initCity(this, this.lib, ...pairOf(pin));
  }

  protected apply(scene: CityScene, pin: string | null): void {
    const [focus, city] = pairOf(pin);
    scene.select(focus === null ? null : Number(focus), city);
  }
}
customElements.define('atlas-city', AtlasCity);

/** A slice of the city: the same seam, the pin a member's number or a room's `<number>.<path>`. */
export class AtlasSlice extends AtlasScene<SliceScene> {
  protected pinOf(route: TypedRouteSnapshot): string | null {
    return route.includes('atlas.slice') ? route.params.focus : null;
  }

  protected raise(focus: string | null): Promise<SliceScene | undefined> {
    return initSlice(this, this.lib, focus);
  }

  protected apply(scene: SliceScene, pin: string | null): void {
    scene.select(pin);
  }
}
customElements.define('atlas-slice', AtlasSlice);

/** Sheet 2's model in the round: the same seam, the pin a brick's number or its package name. */
export class AtlasBricks extends AtlasScene<BricksScene> {
  protected pinOf(route: TypedRouteSnapshot): string | null {
    return bricksPin(route);
  }

  protected raise(focus: string | null): Promise<BricksScene | undefined> {
    return initBricks(this, this.lib, focus);
  }

  protected apply(scene: BricksScene, pin: string | null): void {
    scene.select(pin);
  }
}
customElements.define('atlas-bricks', AtlasBricks);

/** The builds' pin: the build and the focus. */
const buildsPin = (route: TypedRouteSnapshot): string | null =>
  route.includes('atlas.builds') ? JSON.stringify([route.params.build, route.params.focus]) : null;

/** Sheet 2C's builds in the round: the pin is the picked build and its part. */
export class AtlasBuilds extends AtlasScene<BuildsScene> {
  protected pinOf(route: TypedRouteSnapshot): string | null {
    return buildsPin(route);
  }

  protected raise(pin: string | null): Promise<BuildsScene | undefined> {
    return initBuilds(this, this.lib, ...pairOf(pin));
  }

  protected apply(scene: BuildsScene, pin: string | null): void {
    scene.select(...pairOf(pin));
  }
}
customElements.define('atlas-builds', AtlasBuilds);

// --- <atlas-themer> — the sheets' three-state theme control ----------------

export class AtlasThemer extends LightDomHydrating(LitElement) {
  static override properties = { choice: { state: true } };

  declare choice: ThemeChoice;

  constructor() {
    super();
    this.choice = 'auto';
  }

  // The stored choice lands after the wake adopts the served 'auto', so hydrate meets the markup it was served.
  override willUpdate(changed: PropertyValues<this>): void {
    super.willUpdate(changed);
    if (!isServer && !this.hasUpdated) this.choice = readTheme();
  }

  #pick(choice: ThemeChoice): void {
    this.choice = choice;
    applyTheme(choice);
  }

  override render(): TemplateResult {
    const button = (value: ThemeChoice, label: string): TemplateResult => html`
      <button
        type="button"
        data-choice=${value}
        aria-pressed=${this.choice === value ? 'true' : 'false'}
        @click=${() => this.#pick(value)}
      >
        ${label}
      </button>
    `;
    return html`
      <div class="themer" role="group" aria-label="color scheme">
        ${button('auto', 'AUTO')}${button('light', 'VELLUM')}${button('dark', 'CYANO')}
      </div>
    `;
  }
}
customElements.define('atlas-themer', AtlasThemer);

// --- <atlas-copy-link> — the page's own url, pin and all, onto the clipboard -

// The router writes the href, so the artifact build copies its `#/…` url.
export class AtlasCopyLink extends LightDomHydrating(LitElement) {
  static override properties = { router: { attribute: false }, copied: { state: true } };

  declare router: UIRouter | undefined;
  declare copied: boolean;
  #timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    super();
    this.router = undefined;
    this.copied = false;
  }

  override disconnectedCallback(): void {
    clearTimeout(this.#timer);
    super.disconnectedCallback();
  }

  async #copy(): Promise<void> {
    const router = this.router;
    if (!router) return;
    const stateService: TypedStateService = router.stateService;
    const url = stateService.href('.', router.globals.params, { absolute: true });
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      // no clipboard, or no permission for it: select the url and copy the selection
      const input = this.querySelector('input');
      if (!input) return;
      input.value = url;
      input.select();
      // oxlint-disable-next-line typescript/no-deprecated
      const copied = document.execCommand('copy');
      this.querySelector('button')?.focus();
      if (!copied) return;
    }
    this.copied = true;
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => {
      this.copied = false;
    }, 1500);
  }

  override render(): TemplateResult {
    return html`
      <button type="button" class="util-copy" @click=${() => void this.#copy()}>
        <span aria-live="polite">${this.copied ? 'COPIED' : 'COPY LINK'}</span>
      </button>
      <input class="util-copy-src" type="text" readonly tabindex="-1" aria-hidden="true" />
    `;
  }
}
customElements.define('atlas-copy-link', AtlasCopyLink);

// --- <atlas-prefs> — the two live switches, in a panel off the utility bar --

export class AtlasPrefs extends LightDomHydrating(LitElement) {
  static override properties = {
    open: { state: true },
    devtools: { state: true },
    trace: { state: true },
  };

  declare open: boolean;
  declare devtools: PrefState;
  declare trace: PrefState;

  constructor() {
    super();
    this.open = false;
    this.devtools = { on: false, forced: false };
    this.trace = { on: false, forced: false };
  }

  // The stored switches land after the wake adopts the served defaults, so hydrate meets the markup it was served.
  override willUpdate(changed: PropertyValues<this>): void {
    super.willUpdate(changed);
    if (isServer || this.hasUpdated) return;
    this.devtools = readPref('devtools');
    this.trace = readPref('trace');
  }

  #onPointerDown = (event: Event): void => {
    if (!this.contains(event.target as Node)) this.open = false;
  };

  #onKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape') return;
    this.open = false;
    this.querySelector<HTMLButtonElement>('.prefs-toggle')?.focus();
  };

  #listen(on: boolean): void {
    const method = on ? 'addEventListener' : 'removeEventListener';
    document[method]('pointerdown', this.#onPointerDown);
    document[method]('keydown', this.#onKeyDown as EventListener);
  }

  override updated(changed: PropertyValues<this>): void {
    if (changed.has('open')) this.#listen(this.open);
  }

  override disconnectedCallback(): void {
    this.#listen(false);
    super.disconnectedCallback();
  }

  #flip(name: PrefName, on: boolean): void {
    if (name === 'devtools') {
      this.devtools = { on, forced: false };
      void setDevtools(on);
    } else {
      this.trace = { on, forced: false };
      setTrace(on);
    }
  }

  #row(name: PrefName, label: string, description: string): TemplateResult {
    const pref = this[name];
    return html`
      <div class="pref-row">
        <span class="pref-text">
          <span class="pref-label">${label}</span>
          <span class="pref-desc">${description}${pref.forced ? ' · set by the url' : ''}</span>
        </span>
        <button
          type="button"
          class="pref-switch"
          role="switch"
          aria-checked=${pref.on ? 'true' : 'false'}
          aria-label=${label.toLowerCase()}
          ?disabled=${pref.forced}
          @click=${() => this.#flip(name, !pref.on)}
        >
          ${pref.on ? 'ON' : 'OFF'}
        </button>
      </div>
    `;
  }

  override render(): TemplateResult {
    return html`
      <button
        type="button"
        class="prefs-toggle"
        aria-expanded=${this.open ? 'true' : 'false'}
        @click=${() => {
          this.open = !this.open;
        }}
      >
        PREFS
      </button>
      ${this.open
        ? html`
            <div class="prefs-panel" role="group" aria-label="preferences">
              ${ARTIFACT
                ? nothing
                : this.#row(
                    'devtools',
                    'DEVTOOLS',
                    'the state map, views, and transition timeline in a floating panel',
                  )}
              ${this.#row('trace', 'TRACE', 'transition, resolve, view config, and ui-view logging in the console')}
            </div>
          `
        : nothing}
    `;
  }
}
customElements.define('atlas-prefs', AtlasPrefs);

// --- <atlas-status> — the transition in flight, and the last one that failed -

/** What the shell says about the transition itself. */
type RouteStatus =
  | { kind: 'idle' }
  | { kind: 'pending'; target: Transition }
  | { kind: 'error'; error: Rejection; target: Transition | undefined };

/** The page a transition heads for, lettered as the rail letters it. */
const targetLabel = (transition: Transition): string => {
  const name = transition.to().name ?? '';
  if (name === 'atlas.sheet') {
    // the page on screen has the manifest; a cold boot has no page yet
    const landed = transition.router.globals.successfulTransitions.peekTail();
    const row = landed && sheetAt(landed.injector().get('manifest') as Manifest, transition.params());
    return row ? `SHEET ${row.num}` : 'THE SHEET';
  }
  const title = titleFor(name).split(' — ')[0] ?? name;
  return title.toUpperCase();
};

/**
 * The shell's one line on the transition itself, from `ui-router-effect`'s
 * two refs beside `routeRef`: `pendingRef` holds the transition in flight and
 * `errorRef` the last resolve that threw, and one `RefController` over both
 * forks on the page's runtime. Idle it renders nothing, so the served page and
 * the boot match. While a plate's fragment is fetched it names the page coming;
 * when a resolve throws the router stays on the page it had, so it names the
 * page that did not load and links it again.
 */
export class AtlasStatus extends LightDomHydrating(LitElement) {
  static override properties = { router: { attribute: false } };

  declare router: UIRouter | undefined;
  #status:
    | RefController<
        [
          SubscriptionRef.SubscriptionRef<Transition | undefined>,
          SubscriptionRef.SubscriptionRef<Rejection | undefined>,
        ],
        RouteStatus
      >
    | undefined;
  // The newest transition that started: the one a rejection is about.
  #last: Transition | undefined;

  constructor() {
    super();
    this.router = undefined;
  }

  override willUpdate(changed: PropertyValues<this>): void {
    super.willUpdate(changed);
    // The served render has no transition to follow; the boot's own is the first.
    if (isServer || !this.router || this.#status) return;
    const router = this.router;
    this.#status = new RefController(
      this,
      [pendingRef(router), errorRef(router)],
      (pending, error): RouteStatus => {
        if (pending) this.#last = pending;
        if (pending) return { kind: 'pending', target: pending };
        if (error) return { kind: 'error', error, target: this.#last };
        return { kind: 'idle' };
      },
      { runtime },
    );
  }

  override render(): TemplateResult | typeof nothing {
    const status = this.#status?.value ?? { kind: 'idle' };
    if (status.kind === 'idle') return nothing;
    if (status.kind === 'pending')
      return html`<p class="route-status is-pending" aria-live="polite">LOADING ${targetLabel(status.target)}…</p>`;
    const { error, target } = status;
    // A hook that threw leaves its Error in `detail`; the rejection's own message otherwise.
    const detail: unknown = error.detail;
    const reason = detail instanceof Error ? detail.message : error.message;
    const again = target && this.router ? this.router.stateService.href(target.to(), target.params()) : null;
    return html`<p class="route-status is-error" role="alert">
      ${target ? `${targetLabel(target)} DID NOT LOAD` : 'THE PAGE DID NOT LOAD'} — ${reason}${again
        ? html` <a href=${again}>TRY AGAIN</a>`
        : nothing}
    </p>`;
  }
}
customElements.define('atlas-status', AtlasStatus);

const copyLink = (router: UIRouter | undefined): TemplateResult =>
  html`<atlas-copy-link .router=${router}>${lightSlot()}</atlas-copy-link>`;

// --- the utility bar: crumb left, utilities right, on every page ------------

function utilBar(
  crumb: TemplateResult,
  copy: TemplateResult | typeof nothing = nothing,
): TemplateResult {
  return html`
    <div class="util">
      <div class="crumb">${crumb}</div>
      <nav class="util-links" aria-label="utilities">
        <!-- The set's issue record: its own state since 2026-09-06, not a cover column. -->
        <a class="util-log" href=${goHref('atlas.log')} target=${outTarget}>LOG</a>
        <a class="util-docs" href="${DOCS}" target="_blank" rel="noopener">DOCS ↗</a>
        <a class="util-github" href="${GITHUB}" target="_blank" rel="noopener">GITHUB ↗</a>
        ${copy}
        <atlas-themer>${lightSlot()}</atlas-themer>
        <atlas-prefs>${lightSlot()}</atlas-prefs>
      </nav>
    </div>
  `;
}

const indexCrumb = (): TemplateResult =>
  html`<a href=${srefHref('atlas.gallery')}>← INDEX</a>`;

// --- the rail --------------------------------------------------------------

/** ≤900 the sheet list is a disclosure; a pick closes it over the new page. */
const railBox = (): HTMLInputElement | null => document.querySelector<HTMLInputElement>('#rail-open');

/** The disclosure's state as assistive technology reads it; the box itself is what the CSS reads. */
const tellRail = (box: HTMLInputElement): void => box.setAttribute('aria-expanded', String(box.checked));

const closeRail = (): void => {
  const box = railBox();
  if (!box) return;
  box.checked = false;
  tellRail(box);
};

// Safari leaves the page focused after a label's click, so the box takes the focus its Escape is heard from.
const onRailToggle = (event: Event): void => {
  const box = event.currentTarget as HTMLInputElement;
  tellRail(box);
  box.focus({ preventScroll: true });
};

// A box checked before the wake is told once hydrated.
const tellRailRef = (element?: Element): void => {
  if (element instanceof HTMLInputElement) tellRail(element);
};

const onRailKey = (event: KeyboardEvent): void => {
  const box = railBox();
  if (event.key !== 'Escape' || !box?.checked) return;
  event.preventDefault();
  closeRail();
  box.focus({ preventScroll: true });
};

/** Past the rail to the page's own column; it takes a focus only here, so a press in it never does. */
const skipToContent = (event: Event): void => {
  event.preventDefault();
  const content = document.querySelector<HTMLElement>('main.content');
  if (!content) return;
  content.tabIndex = -1;
  content.addEventListener('blur', () => content.removeAttribute('tabindex'), { once: true });
  content.focus();
};

/** The settled page's own url: a bare hash would resolve against the document's <base>. */
const hereHref = (router: UIRouter | undefined): string =>
  router?.globals.current.name ? (router.stateService.href(router.globals.current, router.globals.params) ?? '') : '';

// 'SHEET 7B · 3D' → '7B·3D': a 3D plate's number is its sheet head's
const railNum = (row: ExtraRow): string => row.shno.replace(/^SHEET /, '').replace(' · ', '·');

const sentence = (text: string): string => text.charAt(0) + text.slice(1).toLowerCase();

/** A plate whose number carries a suffix files under the plain-numbered sheet before it. */
const isVariant = (entry: AscentRow): boolean => entry.kind !== 'sheet' || !/^A?\d+$/.test(entry.row.num);

// 'SHEET 7 · SLICE 1' and 'S1' → '7·S1': a slice's number is its sheet's and its place in the family order
const sliceNum = (row: SliceRow): string => `${row.shno.replace(/^SHEET (\S+).*$/, '$1')}·${row.code}`;

// a variant named after its parent shows the rest; the parent's part stays in the link's name
const railTitle = (title: string, parent: string | undefined): TemplateResult => {
  const rest = parent && title.startsWith(parent) ? title.slice(parent.length).replace(/^[\s,—]+/, '') : '';
  return parent && rest ? html`<span class="stem">${sentence(parent)}, </span>${sentence(rest)}` : html`${sentence(title)}`;
};

const sliceEntry = (row: SliceRow): TemplateResult => html`
  <a
    href=${goSlice(row.slug)}
    target=${outTarget}
    @click=${closeRail}
    class=${goClass({ state: 'atlas.slice', params: { slug: row.slug }, activeClasses: ACTIVE_CLASSES })}
    aria-current=${goCurrent({ state: 'atlas.slice', params: { slug: row.slug } })}
    data-variant
  >
    <span class="n">${sliceNum(row)}</span><span class="t">${sentence(entryTitle(row.title))}</span>
  </a>
`;

const railEntry = (entry: AscentRow, parent: string | undefined): TemplateResult =>
  entry.kind === 'slice'
    ? sliceEntry(entry.row)
    : entry.kind === 'sheet'
    ? html`
        <a
          href=${goSheet(entry.row)}
          target=${outTarget}
          @click=${closeRail}
          class=${goClass({
            state: 'atlas.sheet',
            params: sheetParams(entry.row),
            activeClasses: ACTIVE_CLASSES,
          })}
          aria-current=${goCurrent({ state: 'atlas.sheet', params: sheetParams(entry.row) })}
          ?data-variant=${isVariant(entry)}
        >
          <span class="n">${entry.row.num}</span><span class="t">${railTitle(entryTitle(entry.row.title), parent)}</span>
        </a>
      `
    : html`
        <a
          href=${goHref(sceneState(entry.row))}
          target=${outTarget}
          @click=${closeRail}
          class=${goClass({ state: sceneState(entry.row), activeClasses: ACTIVE_CLASSES })}
          aria-current=${goCurrent({ state: sceneState(entry.row) })}
          data-variant
        >
          <span class="n">${railNum(entry.row)}</span><span class="t">${railTitle(entryTitle(entry.row.title), parent)}</span>
        </a>
      `;

/** A band's plates, each variant handed the title of the sheet it files under. */
const railRows = (rows: AscentRow[]): TemplateResult[] => {
  let parent: string | undefined;
  return rows.map((entry) => {
    if (isVariant(entry)) return railEntry(entry, parent);
    parent = entryTitle(entry.row.title);
    return railEntry(entry, undefined);
  });
};

/** Whether a rail entry is the page on screen. */
type Here = (entry: AscentRow) => boolean;

const OPEN_BANDS = 'atlas-rail-open';

/** The bands this viewer opened by hand, as space-separated keys. */
function readOpenBands(): Set<string> {
  try {
    return new Set(localStorage.getItem(OPEN_BANDS)?.split(' ').filter(Boolean));
  } catch {
    // private windows and blocked site data both throw here; every band starts shut
    return new Set();
  }
}

const writeOpenBands = (open: Set<string>): void => {
  try {
    localStorage.setItem(OPEN_BANDS, [...open].join(' '));
  } catch {
    // a remembered group is a convenience, never a requirement
  }
};

// The click lands before the details flips, so `open` is still the old state.
const rememberBand = (event: Event): void => {
  const group = (event.currentTarget as HTMLElement).parentElement as HTMLDetailsElement;
  const key = group.dataset.band;
  if (!key) return;
  const open = readOpenBands();
  if (group.open) open.delete(key);
  else open.add(key);
  writeOpenBands(open);
};

// Element parts never run on the server, so a remembered group opens after hydration.
const restoreBand = (element?: Element): void => {
  if (!(element instanceof HTMLDetailsElement)) return;
  const key = element.dataset.band;
  if (key && readOpenBands().has(key)) element.open = true;
};

const railGroups = (rail: HTMLElement): HTMLDetailsElement[] => [...rail.querySelectorAll<HTMLDetailsElement>('details.rail-group')];

/** The control folds while every group is open and unfolds otherwise; `data-all` picks the glyph. */
const labelAll = (button: HTMLButtonElement): void => {
  const rail = button.closest('nav.rail');
  if (!rail) return;
  const allOpen = railGroups(rail as HTMLElement).every((g) => g.open);
  const label = allOpen ? 'Collapse all' : 'Expand all';
  button.dataset.all = allOpen ? 'open' : 'shut';
  button.setAttribute('aria-label', label);
  button.title = label;
};

// Lucide chevrons-up-down and chevrons-down-up (ISC), in the house's 16-grid idiom.
const allGlyph = (glyph: 'expand' | 'collapse', paths: TemplateResult): TemplateResult => html`
  <svg
    class="rail-all-glyph"
    data-glyph=${glyph}
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <g transform="scale(.666667)" stroke-width="1.95">${paths}</g>
  </svg>
`;

const UNFOLD = svg`<path d="m7 15 5 5 5-5" /><path d="m7 9 5-5 5 5" />`;
// Lucide house (ISC): INDEX on the numbers-only strip, where the word has no room.
const HOUSE = svg`<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8" /><path d="M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />`;
const FOLD = svg`<path d="m7 20 5-5 5 5" /><path d="m7 4 5 5 5-5" />`;

// Opens every group when any is shut, else shuts them all; the choice is remembered per group.
const toggleAll = (event: Event): void => {
  const button = event.currentTarget as HTMLButtonElement;
  const rail = button.closest('nav.rail');
  if (!rail) return;
  const groups = railGroups(rail as HTMLElement);
  const open = !groups.every((g) => g.open);
  const remembered = readOpenBands();
  for (const g of groups) {
    g.open = open;
    if (!g.dataset.band) continue;
    if (open) remembered.add(g.dataset.band);
    else remembered.delete(g.dataset.band);
  }
  writeOpenBands(remembered);
  labelAll(button);
};

const relabelAll = (event: Event): void => {
  const rail = (event.currentTarget as HTMLElement).closest('nav.rail');
  const button = rail?.querySelector<HTMLButtonElement>('button.rail-all');
  // the toggle has fired and the details has flipped by the time this runs
  if (button) queueMicrotask(() => labelAll(button));
};

const labelAllRef = (element?: Element): void => {
  if (element instanceof HTMLButtonElement) labelAll(element);
};

/**
 * One altitude band as a native disclosure. The band holding the page on screen
 * is opened by `live(true)`, so arriving in a band the viewer shut reopens it;
 * the others are left as the viewer set them.
 */
const railGroup = (band: Band, here: Here): TemplateResult => html`
  <details
    class="rail-group"
    data-band=${band.key}
    ?open=${band.rows.some(here) ? live(true) : noChange}
    ${ref(restoreBand)}
    @toggle=${relabelAll}
  >
    <summary @click=${rememberBand}><span class="alt" aria-hidden="true">${band.n}</span><span class="t">${band.label}</span></summary>
    <div class="rail-links">${railRows(band.rows)}</div>
  </details>
`;

function rail(manifest: Manifest | undefined, here: Here): TemplateResult {
  const railBands = manifest ? bands(manifest) : [];
  return html`
    <nav class="rail" aria-label="drawing set" @keydown=${onRailKey}>
      <input
        type="checkbox"
        id="rail-open"
        class="rail-open"
        aria-label="show the sheets"
        aria-expanded="false"
        aria-controls="rail-body"
        @change=${onRailToggle}
        ${ref(tellRailRef)}
      />
      <div class="rail-head">
        <div class="rail-name">
          <!-- THE CLIENT, SPELLED OUT: lit-ui-router.dev = lit + ui-router, in the docs site's own marks -->
          <div class="client-eq" role="group" aria-label="lit-ui-router.dev equals lit plus ui-router">
            <a class="client-mark" href=${DOCS} title="lit-ui-router.dev" target="_blank" rel="noopener">
              <img class="client-glow client-glow-light" src=${GLOW_URL} alt="" aria-hidden="true" />
              <img class="client-glow client-glow-dark" src=${GLOW_DARK_URL} alt="" aria-hidden="true" />
              <img class="client-logo" src=${LOGO_URL} alt="lit-ui-router.dev" />
              <img class="client-logo client-logo-lit" src=${LOGO_URL} alt="" aria-hidden="true" />
            </a>
            <span class="op">=</span>
            <a class="client-term" href="https://lit.dev" title="Lit" target="_blank" rel="noopener">
              <img class="flame" src=${FLAME_URL} alt="Lit" />
            </a>
            <span class="op">+</span>
            <a class="client-term" href="https://ui-router.github.io/" title="UI-Router" target="_blank" rel="noopener">
              <img src=${UIROUTER_URL} alt="UI-Router" />
            </a>
          </div>
          <p><a href=${srefHref('atlas.gallery')}>THE ALTITUDE ATLAS</a></p>
        </div>
        <label class="rail-toggle" for="rail-open">SHEETS ▾</label>
      </div>
      <div class="rail-body" id="rail-body">
        <!-- a zero-height sticky dock: the control rides the scroll over the list -->
        <div class="rail-dock">
          <button
            type="button"
            class="rail-all"
            data-all="shut"
            aria-label="Expand all"
            title="Expand all"
            @click=${toggleAll}
            ${ref(labelAllRef)}
          >
            ${allGlyph('expand', UNFOLD)}${allGlyph('collapse', FOLD)}
          </button>
        </div>
        <div class="rail-top">
          <a
            href=${srefHref('atlas.gallery')}
            @click=${closeRail}
            class=${srefActiveClass({ state: 'atlas.gallery', activeClasses: ACTIVE_CLASSES })}
            aria-current=${srefAriaCurrent({ state: 'atlas.gallery' })}
            ><svg
              class="rail-home"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              ${HOUSE}</svg
            ><span class="t">INDEX</span></a
          >
          <a
            href=${srefHref('atlas.about')}
            @click=${closeRail}
            class=${srefActiveClass({ state: 'atlas.about', activeClasses: ACTIVE_CLASSES })}
            aria-current=${srefAriaCurrent({ state: 'atlas.about' })}
            >ABOUT</a
          >
        </div>
        ${railBands.map((band) => railGroup(band, here))}
        <!-- The type specimen and the color standards are benches, not plates: reachable at /specimen and /color, off the rail. -->
      </div>
    </nav>
  `;
}

// --- the shell: rail + the nested content view -----------------------------

/**
 * The shell around whatever fills the content column.
 *
 * `ShellView` puts `<ui-view>` there and lets the router fill it, on both
 * halves. `uiViewSlot()` is the hole: the build's prerender reaches
 * `UiViewRenderer` through it and the routed component is written into the
 * element's light DOM; on the client the same directive wakes the view. Same
 * rail, same sprite, same cover CSS either way: ONE template set, one hole.
 */
export const shell = (
  manifest: Manifest | undefined,
  content: unknown,
  here: Here,
  router: UIRouter | undefined,
): TemplateResult => html`
  <!-- lit cannot bind inside <style>, so the whole tag rides unsafeHTML. -->
  ${manifest ? unsafeHTML(`<style>${manifest.cover.css}</style>`) : nothing}
  <!-- The icon table, once a page (generator/icons.mjs): every card cell, index chip and lane glyph is a <use>. -->
  ${unsafeHTML(ICON_SPRITE)}
  <a class="skip" href="${hereHref(router)}#content" @click=${skipToContent}>SKIP TO CONTENT</a>
  <div class="app">
    ${rail(manifest, here)}
    <main class="content" id="content">${content}</main>
    <atlas-status .router=${router}>${lightSlot()}</atlas-status>
  </div>
`;

// Every ui-view re-renders on each successful transition, so the shell reads the settled state.
export const ShellView: RoutedLitTemplate<ManifestResolves> = (props) => {
  const globals = props?.router?.globals;
  const name = globals ? globals.current.name : props?.transition?.to().name;
  const params = globals ? globals.params : (props?.transition?.params() ?? {});
  const manifest = props?.resolves?.manifest;
  const onSheet = manifest && name === 'atlas.sheet' ? sheetAt(manifest, params) : undefined;
  const here: Here = (entry) =>
    entry.kind === 'sheet'
      ? entry.row === onSheet
      : entry.kind === 'slice'
        ? name === 'atlas.slice' && params.slug === entry.row.slug
        : name === sceneState(entry.row);
  return shell(manifest, html`<ui-view>${uiViewSlot()}</ui-view>`, here, props?.router);
};

/**
 * THE PAGE — the one root template, prerendered and hydrated.
 *
 * The build renders it per path and the boot in src/main.ts adopts what it
 * drew; every `<ui-view>` in the app carries `uiViewSlot()`, this one and the
 * shell's nested one.
 */
export const page = (router: UIRouterLit): TemplateResult =>
  html`<ui-router .uiRouter=${router}><ui-view>${uiViewSlot()}</ui-view></ui-router>`;

// --- gallery: the title sheet — key image, issue log, index ----------------

const logLink = (manifest: Manifest, entry: IssueEntry): TemplateResult =>
  SCENE_STATES.has(`atlas.${entry.num}`)
    ? html`<a class="s" href=${srefHref(`atlas.${entry.num}`)}
        >${entry.head} · REV ${entry.rev}</a
      >`
    : html`<a class="s" href=${sheetHref(drawn(manifest, entry.num))}
        >${entry.head} · REV ${entry.rev}</a
      >`;

const logEntry = (manifest: Manifest) => (entry: IssueEntry): TemplateResult => html`
  <li>
    <span class="d">${entry.date || '—'}</span>${logLink(manifest, entry)}<span class="t">${entry.desc}</span>
  </li>
`;

// --- the key index ---------------------------------------------------------
// FORM's four keys, each indexed in the shape its type asks for: mode is a
// boolean and gets a toggle, subject and projection are small enums and get
// grouped chip rows, basis is meaningful only inside the city group and is
// drawn inside it, and the kv box is the fallback for a combination the chips
// cannot say. Every chip is a srefHref onto atlas.gallery with the whole filter
// as params, so the index is a link and the browser's back button undoes a
// filter. `srefActiveClass` then lights the chip whose target IS the current
// url, and `srefHref` writes the url — query string and all — off the router,
// so the filter is spelled in exactly one place.

const ON_CLASSES = ['is-on'];

/**
 * THE KEY ROW — FORM's keys as one line of icons, hairline-separated in the
 * idiom of the plates' own title block (generator/chrome.mjs `.titleblock`):
 * the data face, no field names. Left to right, the keys the plate carries:
 * the subject's icon, the basis beside it as detail text on a city, the
 * projection's glyph, and the interactive lamp. A key the plate does not
 * carry draws NOTHING — twenty STATIC marks in a set of twenty-five is noise,
 * and basis says nothing about a plate that is not a city, so absence is the
 * value and the row is as long as the plate is.
 *
 * Every cell is a link into the filtered index; `srefActiveClass` echoes the
 * applied filter on the cell that would set it. The icons are named in the
 * cover's KEY INDEX, which is their legend; here each cell carries the key and
 * its value as an accessible name and a `title`, so a pointer names it too.
 * Twins: `keyRowBlock` in prerender.ts (plain hrefs, no directives) and the
 * chips in `chip()`, which draw the same symbols.
 */

/** A symbol from the page's one sprite; nothing where a key has no drawing. */
const icon = (key: LabelKey, value: string): TemplateResult | typeof nothing => {
  const id = iconId(key, value);
  return id
    ? html`<svg class="gl" aria-hidden="true"><use href="#${id}"></use></svg>`
    : nothing;
};

/**
 * One cell: the icon, and on the basis the value itself, which is the detail
 * a city needs (MEASURED, DELIVERED, REAL 3D ISOMETRIC) and no other key does.
 */
const keyCell = (key: LabelKey, value: string | undefined): TemplateResult | typeof nothing => {
  if (!value) return nothing;
  const next: Filter = { ...EMPTY_FILTER, [key]: value };
  return html`<a
    aria-label="${key} ${value}"
    title="${key} ${value}"
    href=${srefHref('atlas.gallery', { ...next })}
    class=${srefActiveClass({
      state: 'atlas.gallery',
      params: { ...next },
      activeClasses: ON_CLASSES,
      // CONSUMER FINDING: `class` holds ONE toggling directive, and this
      // cell's static half is interpolated (`kr-${key}`), so the statics come
      // in through `classes` — srefActiveClass's stand-in for classMap.
      classes: { 'kr-cell': true, [`kr-${key}`]: true },
    })}
    aria-current=${srefAriaCurrent({ state: 'atlas.gallery', params: { ...next } })}
    >${icon(key, value)}${key === 'basis' ? html`<span class="dt">${value}</span>` : nothing}</a
  >`;
};

const keyBlock = (labels: SheetLabels): TemplateResult => html`
  <span class="keyrow" aria-label="keys">
    ${keyCell('subject', labels.subject)}${keyCell('basis', labels.basis)}${keyCell(
      'projection',
      labels.projection,
    )}${keyCell('mode', labels.mode === 'interactive' ? labels.mode : undefined)}
  </span>
`;

/**
 * A CHIP MARKS ITSELF ACTIVE — and since 1.14 the router marks it, not this
 * file. `uiSrefActive` cached its status and recomputed it on transitions only,
 * while a chip's TARGET params are rewritten by the render the transition
 * causes: a chip whose target moved read one navigation behind, and the ALL
 * chips, whose target is "the filter minus this key", move on every click. The
 * app answered that by computing activeness by hand from the filter.
 * `srefActiveClass` re-reads its params on every render, so the hand
 * computation is gone and the chip's own target is the single source again.
 *
 * THE INDEX IS THE LEGEND. A value chip draws the same symbol the cards draw
 * for that value, ahead of the word, so the filter block names every icon on
 * the cover. The ALL chip names no value and takes none; `static` and the
 * basis values are drawn nowhere, and their chips are words, as on the cards.
 */
const chip = (
  key: LabelKey,
  label: string,
  count: number,
  next: Filter,
  withIcon = true,
): TemplateResult => html`
  <a
    href=${srefHref('atlas.gallery', { ...next })}
    class="kv ${srefActiveClass({
      state: 'atlas.gallery',
      params: { ...next },
      activeClasses: ON_CLASSES,
    })}"
    aria-current=${srefAriaCurrent({ state: 'atlas.gallery', params: { ...next } })}
    >${withIcon ? icon(key, label) : nothing}<i>${label}</i
    ><span class="c">${count}</span></a
  >
`;

/** One key's row: an ALL chip, then a chip per value the set actually carries. */
const keyRow = (
  key: LabelKey,
  rows: readonly { labels: SheetLabels }[],
  filter: Filter,
  extraClass = '',
): TemplateResult => {
  const all = without(filter, key);
  return html`
    <div class="krow ${extraClass}">
      <span class="kk">${key}</span>
      <div class="kchips">
        ${chip(key, 'all', rows.filter((row) => matchesFilter(row.labels, all)).length, all, false)}
        ${facet(rows, key, filter).map((entry) =>
          chip(key, entry.value, entry.count, { ...filter, [key]: entry.value }),
        )}
      </div>
    </div>
  `;
};

const keyIndex = (manifest: Manifest, filter: Filter, router?: UIRouter): TemplateResult => {
  const rows = labelledRows(manifest);
  const shown = rows.filter((row) => matchesFilter(row.labels, filter)).length;
  // basis says nothing about a plate that is not a city, so it is drawn inside
  // the city group rather than as a row of its own
  const inCity = filter.subject === BASIS_SUBJECT || filter.basis !== null;
  const submit = (event: Event): void => {
    event.preventDefault();
    const form = event.currentTarget as HTMLFormElement;
    const value = String(new FormData(form).get('kv') ?? '').trim();
    const stateService: TypedStateService | undefined = router?.stateService;
    void stateService?.go('atlas.gallery', { ...filter, kv: value.length > 0 ? value : null });
  };
  return html`
    <div class="keyindex" aria-label="key index">
      <div class="khead">
        <span class="kt">KEY INDEX — FORM, SPLIT</span>
        <span class="kn">${shown} / ${rows.length} SHOWN</span>
        ${isFiltered(filter)
          ? html`<a class="kclear" href=${srefHref('atlas.gallery', { ...EMPTY_FILTER })}
              >CLEAR ✕</a
            >`
          : nothing}
      </div>
      ${keyRow('mode', rows, filter)} ${keyRow('subject', rows, filter)}
      ${inCity ? keyRow('basis', rows, filter, 'krow-in') : nothing}
      ${keyRow('projection', rows, filter)}
      <form class="kvbox" action="${to(href.gallery)}" method="get" @submit=${submit}>
        <label for="kv-query">key = value</label>
        <input
          id="kv-query"
          name="kv"
          list="kv-vocab"
          autocomplete="off"
          spellcheck="false"
          placeholder="subject=city projection=isometric"
          .value=${filter.kv ?? ''}
        />
        <datalist id="kv-vocab">
          ${kvVocabulary(rows).map((entry) => html`<option value="${entry}"></option>`)}
        </datalist>
        ${LABEL_KEYS.filter((key) => filter[key] !== null).map(
          (key) => html`<input type="hidden" name="${key}" value="${filter[key] ?? ''}" />`,
        )}
        <button type="submit">FILTER</button>
      </form>
    </div>
  `;
};

/**
 * THE CARD'S BACKDROP (T16) — the whole card's box, holding the whole plate
 * drawn at build time by generator/thumbs.mjs: transparent outside the ink, so
 * it lies over the card's gradient ground and behind the head window and the
 * text panel. One WebP per theme, and only the one the theme asks for is ever
 * fetched: `display: none` suppresses a lazy image's request, so the pair
 * costs a single file. On at rest, and nothing in the card moves. Decorative
 * either way — the card's title says what it is.
 */
const cardPic = (thumb: Thumb): TemplateResult => html`
  <div class="card-pic">
    <img
      class="l"
      src="${thumbSrc(thumb.light)}"
      alt=""
      width="600"
      height="800"
      loading="lazy"
      decoding="async"
    />
    <img
      class="d"
      src="${thumbSrc(thumb.dark)}"
      alt=""
      width="600"
      height="800"
      loading="lazy"
      decoding="async"
    />
  </div>
`;

/** The clear pane across the head of the card, over the backdrop. It holds
 *  the card's one fixed proportion and no content. */
const cardWindow = (): TemplateResult => html`<div class="card-window"></div>`;

/**
 * A cover card. The card is a CONTAINER, not a link: the title carries the one
 * primary `srefHref` and stretches over the whole card through a `::after`
 * (the Inclusive Components card pattern), so the key block's own filter links
 * are valid interactive content rather than links nested inside a link. Tab
 * order is title, then keys. Four layers, back to front: the card's gradient
 * ground, the plate's picture over the whole box, the clear head window, and
 * `.card-body` in opaque paper.
 */
const sheetCard = (sheet: SheetRow): TemplateResult => html`
  <article class="card">
    ${cardPic(sheet.thumb)} ${cardWindow()}
    <div class="card-body">
      <span class="n">${isAppendix(sheet.num) ? 'APPENDIX' : 'SHEET'} ${sheet.num} · REV ${sheet.rev}</span>
      <h3>
        <a
          href=${goSheet(sheet)}
          target=${outTarget}
          class="card-go ${goClass({
            state: 'atlas.sheet',
            params: sheetParams(sheet),
            activeClasses: ACTIVE_CLASSES,
          })}"
          aria-current=${goCurrent({ state: 'atlas.sheet', params: sheetParams(sheet) })}
          >${articleTitle(sheet.title)}</a
        >
      </h3>
      <span class="alt">${sheet.scale}</span>
      <p>${unsafeHTML(sheet.caption)}</p>
      <span class="meta">
        ${isAppendix(sheet.num) && sheet.plates.length === 0
          ? `${sheet.form} · NO CENSUS PLATE — META`
          : `${sheet.form} · ${String(sheet.plates.length)} PLATE${sheet.plates.length === 1 ? '' : 'S'}${isAppendix(sheet.num) ? ' — META' : ''}`}
      </span>
      ${keyBlock(sheet.labels)}
    </div>
  </article>
`;

/** A 3D plate's card: the same three layers as a sheet's, its picture taken from the scene. */
const cityCard = (extra: ExtraRow): TemplateResult => html`
  <article class="card">
    ${cardPic(extra.thumb)} ${cardWindow()}
    <div class="card-body">
      <span class="n">${extra.shno} · REV ${extra.rev}</span>
      <h3>
        <a
          href=${goHref(sceneState(extra))}
          target=${outTarget}
          class="card-go ${goClass({ state: sceneState(extra), activeClasses: ACTIVE_CLASSES })}"
          aria-current=${goCurrent({ state: sceneState(extra) })}
          >${articleTitle(extra.title)}</a
        >
      </h3>
      <span class="alt">${extra.scale}</span>
      <p>${extra.sub}</p>
      <span class="meta">3D · WEBGL · LOADED ON DEMAND</span>
      ${keyBlock(extra.labels)}
    </div>
  </article>
`;

/** A slice's card: the city's layers, its picture the slice at its home corner. */
const sliceCard = (slice: SliceRow): TemplateResult => html`
  <article class="card">
    ${cardPic(slice.thumb)} ${cardWindow()}
    <div class="card-body">
      <span class="n">${slice.shno} · REV ${slice.rev}</span>
      <h3>
        <a
          href=${goSlice(slice.slug)}
          target=${outTarget}
          class="card-go ${goClass({ state: 'atlas.slice', params: { slug: slice.slug }, activeClasses: ACTIVE_CLASSES })}"
          aria-current=${goCurrent({ state: 'atlas.slice', params: { slug: slice.slug } })}
          >${articleTitle(slice.title)}</a
        >
      </h3>
      <span class="alt">${slice.scale}</span>
      <p>${unsafeHTML(slice.caption)}</p>
      <span class="meta">3D · WEBGL · LOADED ON DEMAND</span>
      ${keyBlock(slice.labels)}
    </div>
  </article>
`;

export const GalleryView: RoutedLitTemplate<ManifestResolves> = (props) => {
  const manifest = props?.resolves?.manifest;
  if (!manifest) return html`<p class="loading">LOADING INDEX…</p>`;
  const city = findExtra(manifest, 'city');
  // ONE line of issue record on the title sheet; the log itself is /log.
  const latest = (manifest.issueLog ?? []).find((entry) => entry.date);
  // The key index's state is the url's: the router's settled globals, the
  // same read on the server and in the browser; with no router, the transition.
  const filter = readFilter(props?.router ? props.router.globals.params : props?.transition?.params());
  const shownAscent = ascent(manifest).filter((entry) => matchesFilter(entry.row.labels, filter));
  const shownAppendix = (manifest.appendix ?? []).filter((row) =>
    matchesFilter(row.labels, filter),
  );
  return html`
    ${utilBar(
      html`<span class="sh">INDEX</span
        ><span>${manifest.sheets.length} PLATES / ${manifest.total} SHEETS</span>`,
    )}
    <section class="sheet cover-sheet">
      <div class="sheet-head">
        <span class="proj">${PROJECT_MARK} — DRAWING SET</span>
        <span class="shno">${manifest.sheets.length} PLATES / ${manifest.total} SHEETS</span>
      </div>
      <!-- THE WORDMARK — the same plain uppercase name the rail head and the
           sheet-head line above carry, in the display face, so every site reads
           as one mark; only the size changes. -->
      <h1 class="cover-title">THE ALTITUDE ATLAS</h1>
      <p class="sheet-sub cover-sub">
        SAME SUBJECT AT EVERY SCALE — THE FORM CHANGES BECAUSE THE TRUTH DOES
        <span class="stamp">CLIENT ${manifest.client} · PLATES COUNTED ${manifest.date}</span>
      </p>
      <div class="hero">
        <!-- The key image: sheet 7's city, drawn at build time. model-viewer loads on the 3D plates and nowhere else. -->
        ${city
          ? html`
              <a class="hero-plate" href=${goHref('atlas.city')} target=${outTarget}>
                ${unsafeHTML(manifest.cover.hero)}
                <span class="hero-cap">
                  <span>${city.shno} · REV ${city.rev}</span>
                  <span class="t">${articleTitle(city.title)}</span>
                  <span class="go">RAISE THE CITY ↗</span>
                </span>
              </a>
            `
          : nothing}
      </div>
      ${latest
        ? html`<p class="cover-latest">
            <a href=${goHref('atlas.log')} target=${outTarget}
              ><span class="k">LATEST</span><span class="d">${latest.date}</span
              ><span class="s">${latest.head} · REV ${latest.rev}</span
              ><span class="t">${latest.desc}</span><span class="go">ISSUE LOG ↗</span></a
            >
          </p>`
        : nothing}
    </section>
    <h2 class="set-sec">SHEET INDEX — ASCENT ORDER</h2>
    ${keyIndex(manifest, filter, props?.router)}
    ${shownAscent.length > 0
      ? html`<div class="cards">
            <!-- Unkeyed since 1.14. A filter changes the list and an unkeyed
                 map re-uses a card's DOM for a different plate; that used to
                 leave each key cell's uiSrefActive holding the target it first
                 saw, so the filter echo went stale. srefActiveClass re-reads
                 its params on every render, so re-use is safe and the keying
                 (and its DOM moves) is no longer paying for anything. -->
            ${shownAscent.map((entry) =>
              entry.kind === 'sheet'
                ? sheetCard(entry.row)
                : entry.kind === 'slice'
                  ? sliceCard(entry.row)
                  : cityCard(entry.row),
            )}
          </div>`
      : html`<p class="kempty">NO PLATE IN THE ASCENT CARRIES THAT KEY SET.</p>`}
    ${shownAppendix.length > 0
      ? html`
          <h2 class="set-sec">APPENDIX — PLATES ABOUT THE ATLAS, NOT THE CODEBASE</h2>
          <div class="cards">
            ${shownAppendix.map(sheetCard)}
          </div>
        `
      : nothing}
    <!-- The wide band: the numbers, then the argument. Side by side over 1800. -->
    <div class="cover-band">
      ${unsafeHTML(manifest.cover.statBar)}
      <div class="cover-wide">
        ${unsafeHTML(manifest.cover.survey)} ${unsafeHTML(manifest.cover.prose)}
      </div>
    </div>
  `;
};

// --- the issue log: the set's own revision record, on its own sheet --------

export const LogView: RoutedLitTemplate<ManifestResolves> = (props) => {
  const manifest = props?.resolves?.manifest;
  if (!manifest) return html`<p class="loading">LOADING THE LOG…</p>`;
  const log = manifest.issueLog ?? [];
  const dated = log.filter((entry) => entry.date);
  const undated = log.filter((entry) => !entry.date);
  return html`
    ${utilBar(html`${indexCrumb()}<span class="sh">ISSUE LOG</span>`)}
    <div class="plate-data">
      <span>ALTITUDE · THE SET'S OWN REVISIONS</span>
      <span>${dated.length} DATED · ${undated.length} AT ORIGINAL ISSUE</span>
    </div>
    <section class="sheet">
      <div class="sheet-head">
        <span class="proj">${PROJECT_MARK} — DRAWING SET</span>
        <span class="shno">ISSUE LOG</span>
      </div>
      <h1 class="sheet-title">${THE}ISSUE LOG</h1>
      <p class="sheet-sub">
        every rev across every plate, latest first — the set's own revision record,
        read from www/atlas.lit-ui-router.dev/HISTORY.md at build time; the sheets themselves describe
        their present state only
      </p>
      <div class="issue-log issue-log-page" aria-label="issue log">
        <ol>
          ${dated.map(logEntry(manifest))}
        </ol>
        ${undated.length > 0
          ? html`
              <details open>
                <summary>UNDATED — ORIGINAL ISSUE · ${undated.length} REVS</summary>
                <ol>
                  ${undated.map(logEntry(manifest))}
                </ol>
              </details>
            `
          : nothing}
      </div>
    </section>
  `;
};

// --- one sheet -------------------------------------------------------------

// Resolve generics are declared as TYPE ALIASES with OPTIONAL members on
// purpose. LitStateDeclaration defaults its generic to Record<string, any>,
// and a required member makes a typed view non-assignable to the default —
// see README/SSR-VERDICT for the write-up.
type ManifestResolves = { manifest?: Manifest };
type SheetResolves = { manifest?: Manifest; sheet?: SheetRow; fragment?: string };
type SceneResolves = { manifest?: Manifest; extra?: ExtraRow; fragment?: string; viewer?: unknown };
type SliceResolves = { manifest?: Manifest; slice?: SliceRow; fragment?: string; viewer?: unknown };
type SpecimenResolves = { specimen?: unknown };
type ColorResolves = { color?: unknown };

/** A sheet where a link names it: '3A HANDOFF WORKS', the number then the title without its article. */
const sheetName = (sheet: SheetRow): string => `${sheet.num} ${entryTitle(sheet.title)}`;

const seeAlso = (manifest: Manifest | undefined, refs: string[]): TemplateResult | typeof nothing =>
  manifest && refs.length > 0
    ? html`<span
        >SEE ALSO
        ${refs.map(
          (num, i) => html`${i > 0 ? ' · ' : ''}<a href=${sheetHref(drawn(manifest, num))}>${sheetName(drawn(manifest, num))}</a>`,
        )}</span
      >`
    : nothing;

/**
 * THE PLATE, one template on both sides of the seam.
 *
 * The fragment is the element's CHILD, written by this template: @lit-labs/ssr
 * emits it into the served page, and the client's `hydrate()` adopts it as the
 * same child part. The properties are what the served page cannot carry —
 * @lit-labs/ssr emits no property bindings — and hydration commits them, so
 * `<atlas-plate>` runs the adopted fragment's scripts exactly as it runs a
 * cold render's.
 */
const plate = (
  fragment: string,
  needsCytoscape: boolean,
  pin: string | null = null,
): TemplateResult =>
  html`<atlas-plate .fragment=${fragment} .needsCytoscape=${needsCytoscape} .pin=${pin}
    >${unsafeHTML(fragment)}</atlas-plate
  >`;

const verdictLine = (verdict: string): TemplateResult | typeof nothing =>
  verdict
    ? html`<p class="plate-verdict"><span class="lead">FIT VERDICT</span>${verdict}</p>`
    : nothing;

export const SheetView: RoutedLitTemplate<SheetResolves> = (props) => {
  const resolves = props?.resolves;
  const sheet = resolves?.sheet;
  const manifest = resolves?.manifest;
  if (!sheet || !manifest) return html`<p class="loading">LOADING PLATE…</p>`;
  const [prev, next] = walkOf(manifest, sheet.id);
  // the settled route
  const params = props?.router ? props.router.globals.params : props?.transition?.params();
  const focus = typeof params?.focus === 'string' ? params.focus : null;
  return html`
    ${utilBar(html`
      ${indexCrumb()}
      <!-- The one FACT in the strip, bold, in tabular figures. -->
      <span class="sh"
        >${isAppendix(sheet.num)
          ? `APPENDIX ${sheet.num}`
          : `SHEET ${sheet.num} OF ${String(manifest.total)}`}</span
      >
      ${prev
        ? html`<a href=${sheetHref(prev)}>PREV · ${sheetName(prev)}</a>`
        : nothing}
      ${next
        ? html`<a href=${sheetHref(next)}>NEXT · ${sheetName(next)}</a>`
        : nothing}
      <!-- The bare plate is a document of its own, not a state: a real link. -->
      <a href="${out(href.plate(sheet.num))}" target=${outTarget}>STANDALONE PLATE ↗</a>
    `,
      sheet.needsCytoscape ? copyLink(props?.router) : nothing,
    )}
    <div class="plate-data">
      <span>ALTITUDE · ${sheet.scale}</span>
      <span
        >PLATES READ:
        ${sheet.plates.length > 0 ? sheet.plates.join(' · ') : 'NONE — DRAWN FROM PROSE'}</span
      >
      ${seeAlso(manifest, sheet.refs)} ${keyBlock(sheet.labels)}
    </div>
    ${verdictLine(sheet.verdict)}
    ${plate(resolves.fragment ?? '', sheet.needsCytoscape, focus)}
  `;
};

// --- the city: sheet 7 in the round, with model-viewer loaded on demand ----

export const CityView: RoutedLitTemplate<SceneResolves> = (props) => {
  const resolves = props?.resolves;
  const extra = resolves?.extra;
  if (!extra || !resolves.fragment) return html`<p class="loading">RAISING THE CITY…</p>`;
  return html`
    ${utilBar(html`
      ${indexCrumb()}
      <span class="sh">${extra.shno}</span>
    `,
      copyLink(props?.router),
    )}
    <div class="plate-data">
      <span>ALTITUDE · ${extra.scale}</span>
      ${seeAlso(resolves.manifest, extra.refs)} ${keyBlock(extra.labels)}
    </div>
    ${verdictLine(extra.verdict)}
    <atlas-city .fragment=${resolves.fragment} .lib=${resolves.viewer} .router=${props?.router}
      >${plate(resolves.fragment, false)}</atlas-city
    >
  `;
};

// --- a slice: sheet 7's city cut to one family, with model-viewer loaded on demand ---

export const SliceView: RoutedLitTemplate<SliceResolves> = (props) => {
  const resolves = props?.resolves;
  const slice = resolves?.slice;
  if (!slice || !resolves.fragment || !resolves.manifest) return html`<p class="loading">CUTTING THE SLICE…</p>`;
  const slices = resolves.manifest.slices;
  const [prev, next] = sliceWalk(resolves.manifest, slice.slug);
  return html`
    ${utilBar(html`
      ${indexCrumb()}
      <span class="sh">${slice.shno} OF ${String(slices.length)}</span>
      ${prev ? html`<a href=${srefHref('atlas.slice', { slug: prev.slug })}>PREV · ${prev.code}</a>` : nothing}
      ${next ? html`<a href=${srefHref('atlas.slice', { slug: next.slug })}>NEXT · ${next.code}</a>` : nothing}
      <a href=${srefHref('atlas.city')}>THE CITY</a>
      <a href=${srefHref('atlas.plant')}>THE WORKING CITY</a>
      <a href=${sheetHref(drawn(resolves.manifest, '7'))}>SHEET 7</a>
    `,
      copyLink(props?.router),
    )}
    <div class="plate-data">
      <span>ALTITUDE · ${slice.scale}</span>
      <!-- every slice, in the plate's family order: the one on screen is marked, not linked away -->
      <nav class="slice-picks" aria-label="slices"
        >SLICES
        ${slices.map(
          (row) =>
            html`<a
                href=${srefHref('atlas.slice', { slug: row.slug })}
                aria-current=${row.slug === slice.slug ? 'page' : nothing}
                >${row.code} ${row.slug}</a
              >&nbsp;`,
        )}</nav
      >
      ${seeAlso(resolves.manifest, slice.refs)} ${keyBlock(slice.labels)}
    </div>
    <atlas-slice .fragment=${resolves.fragment} .lib=${resolves.viewer} .router=${props?.router}
      >${plate(resolves.fragment, false)}</atlas-slice
    >
  `;
};

// --- the bricks: sheet 2's finished model, with model-viewer loaded on demand ---

export const BricksView: RoutedLitTemplate<SceneResolves> = (props) => {
  const resolves = props?.resolves;
  const extra = resolves?.extra;
  if (!extra || !resolves.fragment) return html`<p class="loading">SEATING THE BRICKS…</p>`;
  return html`
    ${utilBar(html`
      ${indexCrumb()}
      <span class="sh">${extra.shno}</span>
    `,
      copyLink(props?.router),
    )}
    <div class="plate-data">
      <span>ALTITUDE · ${extra.scale}</span>
      ${seeAlso(resolves.manifest, extra.refs)} ${keyBlock(extra.labels)}
    </div>
    ${verdictLine(extra.verdict)}
    <atlas-bricks .fragment=${resolves.fragment} .lib=${resolves.viewer} .router=${props?.router}
      >${plate(resolves.fragment, false)}</atlas-bricks
    >
  `;
};

// --- the builds: sheet 2C's models, one picked at a time, with model-viewer loaded on demand ---

export const BuildsView: RoutedLitTemplate<SceneResolves> = (props) => {
  const resolves = props?.resolves;
  const extra = resolves?.extra;
  if (!extra || !resolves.fragment) return html`<p class="loading">LAYING OUT THE BUILDS…</p>`;
  return html`
    ${utilBar(html`
      ${indexCrumb()}
      <span class="sh">${extra.shno}</span>
    `,
      copyLink(props?.router),
    )}
    <div class="plate-data">
      <span>ALTITUDE · ${extra.scale}</span>
      ${seeAlso(resolves.manifest, extra.refs)} ${keyBlock(extra.labels)}
    </div>
    ${verdictLine(extra.verdict)}
    <atlas-builds .fragment=${resolves.fragment} .lib=${resolves.viewer} .router=${props?.router}
      >${plate(resolves.fragment, false)}</atlas-builds
    >
  `;
};

// --- the type specimen: a design bench, with its element loaded on demand ---

export const SpecimenView: RoutedLitTemplate<SpecimenResolves> = (props) => {
  // The element module IS the resolve (src/router.ts), so the custom element is
  // defined before the tag is written and the webfont <link> its
  // connectedCallback injects is fetched by this state and no other.
  if (!props?.resolves?.specimen) return html`<p class="loading">SETTING THE TYPE…</p>`;
  return html`
    ${utilBar(html`${indexCrumb()}<span class="sh">TYPE SPECIMEN</span>`)}
    <div class="plate-data">
      <span>ALTITUDE · THE SET'S OWN CHROME</span>
      <span>NOT A PLATE — A BENCH</span>
    </div>
    <section class="sheet">
      <div class="sheet-head">
        <span class="proj">${PROJECT_MARK} — DRAWING SET</span>
        <span class="shno">TYPE SPECIMEN</span>
      </div>
      <h1 class="sheet-title">${THE}TYPE SPECIMEN</h1>
      <p class="sheet-sub">
        6 pairings on 1 mock sheet, opening on the shipped set · Adobe Fonts when the kit
        is staged, Google stand-ins otherwise · readouts below show which faces rendered
        and how their glyphs measure against monospace
      </p>
      <atlas-specimen></atlas-specimen>
    </section>
  `;
};

// --- the color standards: the specimen's sibling bench --------------------

export const ColorView: RoutedLitTemplate<ColorResolves> = (props) => {
  if (!props?.resolves?.color) return html`<p class="loading">MIXING THE INKS…</p>`;
  return html`
    ${utilBar(html`${indexCrumb()}<span class="sh">COLOR STANDARDS</span>`)}
    <div class="plate-data">
      <span>ALTITUDE · THE SET'S OWN CHROME</span>
      <span>NOT A PLATE — A BENCH</span>
    </div>
    <section class="sheet">
      <div class="sheet-head">
        <span class="proj">${PROJECT_MARK} — DRAWING SET</span>
        <span class="shno">COLOR STANDARDS</span>
      </div>
      <h1 class="sheet-title">${THE}COLOR STANDARDS</h1>
      <p class="sheet-sub">
        every token the sheets are inked in, read out of the chrome · its role, the grounds it
        may stand on, and its contrast in light, dark, and print · the numbers are the build guard's own
      </p>
      <atlas-color></atlas-color>
    </section>
  `;
};

// --- about -----------------------------------------------------------------

const CARD_ALT =
  'The equation card: the lit-ui-router logo, an equals sign, the Lit flame, a plus sign, and the UI-Router mark over the measured city of sheet 7, with THE ALTITUDE ATLAS lettered beneath.';

export const AboutView: RoutedLitTemplate<ManifestResolves> = (props) => {
  const manifest = props?.resolves?.manifest;
  const generatedBy = manifest?.generatedBy ?? 'www/atlas.lit-ui-router.dev/generator/emit-app.mjs';
  return html`
    ${utilBar(html`${indexCrumb()}<span class="sh">COLOPHON</span>`)}
    <section class="sheet">
      <div class="sheet-head">
        <span class="proj">${PROJECT_MARK} — DRAWING SET</span>
        <span class="shno">COLOPHON</span>
      </div>
      <div class="prose">
        <!-- THE EQUATION CARD, above the fold: one WebP per theme, picked as the cover's card backdrops are -->
        <figure class="card-figure">
          <img
            class="l"
            src="${thumbSrc(CARD.light)}"
            alt="${CARD_ALT}"
            width="1200"
            height="630"
            decoding="async"
          />
          <img
            class="d"
            src="${thumbSrc(CARD.dark)}"
            alt="${CARD_ALT}"
            width="1200"
            height="630"
            decoding="async"
          />
          <figcaption>lit-ui-router.dev equals lit plus ui-router—the equation card: the lockup on a framed pane over sheet 7's census city.</figcaption>
        </figure>
        <h1>THE SET, ROUTED</h1>
        ${manifest ? html`<p>${unsafeHTML(manifest.cover.thesis)}</p>` : nothing}
        ${ARTIFACT
          ? html`<p>
              This file condenses the atlas to its index and this colophon. The full atlas,
              including interactive and 3D plates, lives at
              ${ext(`${SITE}/`, 'atlas.lit-ui-router.dev')}; every sheet card links there.
            </p>`
          : nothing}
        <p>
          The atlas is ${manifest?.total ?? 14} sheets of static HTML routed as one
          ${ext(npmUrl('lit-ui-router'), html`<code>lit-ui-router</code>`)} application: an abstract
          <code>atlas</code> state renders the rail and a nested
          <code>&lt;ui-view&gt;</code>, and <code>atlas.sheet</code> resolves one
          generated fragment per plate. Every plate is stripped of page chrome by
          ${ext(`${BRANCH}${generatedBy}`, html`<code>${generatedBy}</code>`)} and
          mounted through one state—nothing here is transcribed by hand.
        </p>
        <h3>WHAT IS DOGFOODED</h3>
        <p>
          <code>srefHref</code>, <code>srefActiveClass</code>, and
          <code>srefAriaCurrent</code>—the attribute-part forms, keeping source and DOM
          <code>href</code> identical—on every rail link, cover card, and key chip;
          <code>resolve</code> for the manifest, the plate, and—on the 3D plates in the
          round—Google's ${ext(HOME.modelViewer, html`<code>&lt;model-viewer&gt;</code>`)}, so the
          viewer and ${ext(HOME.three, 'three.js')} load only on states that need them;
          <code>redirectTo</code> for <code>/office</code> → appendix A2; a URL-less
          <code>atlas.notFound</code> as the <code>otherwise</code> target, keeping an unknown
          URL in the address bar; nested <code>&lt;ui-view&gt;</code>; and the
          ${ext(HOME.navigation, 'Navigation API')} location plugin with a
          <code>pushState</code> fallback.
        </p>
        <h3>THE ISSUE LOG</h3>
        <p>
          Every REV across every plate—the set's revision record, latest first—lives at
          <a href=${goHref('atlas.log')} target=${outTarget}><code>${href.log}</code></a>.
          Parsed at build time from ${ext(`${BRANCH}www/atlas.lit-ui-router.dev/HISTORY.md`, html`<code>www/atlas.lit-ui-router.dev/HISTORY.md</code>`)},
          it ships in the manifest as JSON so the app fetches no Markdown. The sheets carry no
          revision table: each describes present state only, and the log holds the history.
        </p>
        <h3>THE BARE PLATE</h3>
        <p>
          Every sheet is also served at <code>${href.plate('<num>')}</code> as one plate in a
          bare document with no rail and no client script, prerendered from the same route
          table—a top-level <code>plate</code> state known to the client only as a link target.
          Each sheet's crumb links its own.
        </p>
        <h3>WHAT THE SERVER DOES</h3>
        <p>
          ${ext(npmUrl('ui-router-server'), html`<code>ui-router-server</code>`)} compiles
          ${ext(`${BRANCH}www/atlas.lit-ui-router.dev/app/src/routes.ts`, html`<code>src/routes.ts</code>`)}—the
          route table projected as data—into a mount at the site root. It runs in
          ${ext(HOME.vite, 'Vite')} dev and preview servers so invalid deep links return 404 rather than 200,
          and drives the build-time prerender: every <code>shell</code> verdict gets its own HTML file,
          and redirect verdicts become ${ext(HOME.redirects, html`<code>_redirects</code>`)} lines. The servers
          use its dependency-free <code>matcher</code> tier; the prerender replays paths on the
          <code>simulate</code> tier using one pooled headless <code>ui-router-runtime</code> router. See
          ${ext(`${BRANCH}www/atlas.lit-ui-router.dev/app/SSR-VERDICT.md`, html`<code>SSR-VERDICT.md</code>`)} for the render breakdown.
        </p>
        <h3>PACKAGES</h3>
        <p>
          ${pkg('lit-ui-router')} (its <code>runtime</code> entry), ${pkg('ui-router-runtime')}
          (the router, with its Navigation API location),
          ${pkg('ui-router-server')}, ${pkg('lit')},
          ${pkg('ui-router-effect')} (the route ref driving the settled route,
          index filter, and arrow-key walk),
          ${pkg('lit-ui-router-effect')} (the Lit controller binding the city pin),
          ${pkg('effect')},
          ${pkg('ui-router-devtools')} and ${pkg('ui-router-otel')} (the panel behind the
          DEVTOOLS switch and the span per transition on its Timeline, loaded on demand),
          ${pkg('cytoscape')} (the 4 interactive plates), and
          ${pkg('@google/model-viewer')} with its ${pkg('three')} peer (the 3D plates, imported only by
          <code>atlas.city</code>, <code>atlas.plant</code>, <code>atlas.slice</code>, <code>atlas.bricks</code>, and <code>atlas.builds</code>); at build
          time, ${pkg('lit-ui-router-ssr')}, ${pkg('@lit-labs/ssr')}, and
          ${pkg('ui-router-registry')} (types only, registering the route table so misspelled
          state names or missing sheet numbers fail to compile and route snapshots narrow to each state's params). All from
          ${ext(HOME.npm, 'npm')}; no workspace links.
        </p>
        <h3>HOW THE SET IS DRAWN</h3>
        ${manifest ? html`<p>${unsafeHTML(manifest.cover.notes)}</p>` : nothing}
        <p>
          Icons: ${ext(HOME.lucide, 'Lucide')} (ISC), restroked—card keys and the glyphs marking
          interactive controls and panel heads; projection, register, and spine glyphs are drawn in-house.
        </p>
        <!-- SOURCES is a footnote to the reading column, so it sits in it -->
        ${manifest ? unsafeHTML(manifest.cover.provenance) : nothing}
      </div>
    </section>
  `;
};

// --- unmatched -------------------------------------------------------------

export const NotFoundView: RoutedLitTemplate = () => html`
  ${utilBar(html`${indexCrumb()}<span class="sh">NO SUCH SHEET</span>`)}
  <section class="sheet">
    <div class="sheet-head">
      <span class="proj">${PROJECT_MARK} — DRAWING SET</span>
      <span class="shno">NO SUCH SHEET</span>
    </div>
    <h1 class="sheet-title">NOT IN THE SET</h1>
    <p class="sheet-sub">
      the URL is unchanged on purpose — a URL-less <code>otherwise</code> state, which is
      what <code>ui-router-server</code> projects as an HTTP 404
    </p>
    <div class="notes">
      <p>
        No plate is filed under that number.
        <a href=${srefHref('atlas.gallery')}>Back to the index</a>.
      </p>
    </div>
  </section>
`;

declare global {
  interface HTMLElementTagNameMap {
    'atlas-city': AtlasCity;
    'atlas-slice': AtlasSlice;
    'atlas-bricks': AtlasBricks;
    'atlas-builds': AtlasBuilds;
    'atlas-plate': AtlasPlate;
    'atlas-themer': AtlasThemer;
    'atlas-copy-link': AtlasCopyLink;
  }
}
