/**
 * The client half of src/routes.ts: the same names and urls, with components
 * and resolves hung off them.
 */
import type { Transition } from 'ui-router-runtime';
import { hashLocationPlugin } from 'ui-router-runtime/location/hash';
import { navigationLocationPlugin } from 'ui-router-runtime/location/navigation';
import type { BrowserNavigationInterceptOptions, UIRouterNavigateEvent } from 'ui-router-runtime/location/navigation';
import { pushStateLocationPlugin } from 'ui-router-runtime/location/push-state';
import { resolvesPlugin } from 'ui-router-runtime/resolves';
import { urlRulesPlugin } from 'ui-router-runtime/url-rules';
import { UIRouterLit } from 'lit-ui-router/runtime/pure';
import type { LitStateDeclaration, TypedLitStateDeclaration } from 'lit-ui-router/runtime';
import type { TypedStateService } from 'ui-router-registry/runtime';
import { ARTIFACT } from './mode.ts';
import { applyUrlConfig } from 'ui-router-server/url-config';
import { BUILD_PARAMS, CITY_PARAMS, FILTER_PARAMS, FOCUS_PARAMS, OFFICE, URL_CONFIG, sheetParams, urlOf } from './routes.ts';
import type { ExtraRow, Manifest, SheetRow, SliceRow } from './manifest.ts';
import { findExtra, findSlice, homeOf, sheetAt, sheetSpelled } from './manifest.ts';
import { loadFragment, loadManifest } from './runtime.ts';
import { titleFor } from './titles.ts';
import {
  AboutView,
  BricksView,
  BuildsView,
  CityView,
  GalleryView,
  LogView,
  NotFoundView,
  SheetView,
  ShellView,
  SliceView,
  SpecimenView,
  ColorView,
} from './views.ts';

/**
 * A 3D plate's state, `atlas.<id>`: the city and its working twin share the
 * view, the element and the generated wiring, and differ in their row and in the
 * city's one param more.
 */
function sceneState(id: string, params: typeof FOCUS_PARAMS | typeof CITY_PARAMS) {
  const name = `atlas.${id}`;
  return {
    name,
    url: urlOf(name),
    params,
    component: CityView,
    // DEPENDENCIES ON DEMAND: the <model-viewer> element is a resolve, so the
    // router fetches its chunk (and the three.js it carries) while it enters the
    // state, and no route without a model ever pays for it. The wiring is a
    // generated module (src/generated/city-init.js) handed the module resolved here.
    resolve: [
      {
        token: 'extra',
        deps: ['manifest'],
        resolveFn: (manifest: Manifest): ExtraRow => {
          const row = findExtra(manifest, id);
          if (!row) throw new Error(`no ${id} row in the manifest`);
          return row;
        },
      },
      {
        token: 'fragment',
        deps: ['extra'],
        resolveFn: (extra: ExtraRow): Promise<string> => loadFragment(extra),
      },
      { token: 'viewer', resolveFn: (): Promise<unknown> => import('@google/model-viewer') },
    ],
  } satisfies TypedLitStateDeclaration;
}

const shellState = {
  name: 'atlas',
  abstract: true,
  component: ShellView,
  // Resolved once for the whole shell; children read it through their own
  // deps, and the runtime's DrawingSet reads it once, so the rail costs one fetch.
  resolve: [{ token: 'manifest', resolveFn: loadManifest }],
} satisfies TypedLitStateDeclaration;

// The key index's filter rides the url: same params as the server half.
const galleryState = {
  name: 'atlas.gallery',
  url: urlOf('atlas.gallery'),
  params: FILTER_PARAMS,
  component: GalleryView,
} satisfies TypedLitStateDeclaration;

const aboutState = {
  name: 'atlas.about',
  url: urlOf('atlas.about'),
  component: AboutView,
} satisfies TypedLitStateDeclaration;

/**
 * The client's route table. The artifact routes the gallery and the colophon
 * and nothing else: every other page is a link out to the live site
 * (src/views.ts), so no plate, model or lazy library is bundled into it.
 */
export const states: LitStateDeclaration[] = ARTIFACT ? [shellState, galleryState, aboutState] : [
  shellState,
  galleryState,
  {
    name: 'atlas.sheet',
    url: urlOf('atlas.sheet'),
    params: FOCUS_PARAMS,
    component: SheetView,
    resolve: [
      {
        token: 'sheet',
        deps: ['manifest', '$transition$'],
        resolveFn: (manifest: Manifest, transition: Transition): SheetRow => {
          const row = sheetAt(manifest, transition.params());
          // The onBefore guard below has already turned an unknown sheet
          // into a redirect; this only keeps the type honest.
          if (!row) throw new Error(`no sheet ${String(transition.params().slug)}`);
          return row;
        },
      },
      {
        token: 'fragment',
        deps: ['sheet'],
        resolveFn: (sheet: SheetRow): Promise<string> => loadFragment(sheet),
      },
    ],
  } satisfies TypedLitStateDeclaration,
  sceneState('city', CITY_PARAMS),
  sceneState('plant', FOCUS_PARAMS),
  {
    name: 'atlas.slice',
    url: urlOf('atlas.slice'),
    params: FOCUS_PARAMS,
    component: SliceView,
    // the city's resolves, the row picked by the url's slug; the wiring is a
    // generated module (src/generated/slice-init.js).
    resolve: [
      {
        token: 'slice',
        deps: ['manifest', '$transition$'],
        resolveFn: (manifest: Manifest, transition: Transition): SliceRow => {
          const row = findSlice(manifest, String(transition.params().slug));
          // The onBefore guard below has already turned an unknown slug into a miss.
          if (!row) throw new Error(`no slice ${String(transition.params().slug)}`);
          return row;
        },
      },
      {
        token: 'fragment',
        deps: ['slice'],
        resolveFn: (slice: SliceRow): Promise<string> => loadFragment(slice),
      },
      { token: 'viewer', resolveFn: (): Promise<unknown> => import('@google/model-viewer') },
    ],
  } satisfies TypedLitStateDeclaration,
  // Never entered: the onBefore guard below redirects it into the package's slice.
  { name: 'atlas.package', url: urlOf('atlas.package') } satisfies TypedLitStateDeclaration,
  {
    name: 'atlas.bricks',
    url: urlOf('atlas.bricks'),
    params: FOCUS_PARAMS,
    component: BricksView,
    // DEPENDENCIES ON DEMAND: the same <model-viewer> resolve as the city's, so
    // the element's chunk is fetched by the plates in the round and no other state;
    // the wiring is a generated module (src/generated/bricks-init.js).
    resolve: [
      {
        token: 'extra',
        deps: ['manifest'],
        resolveFn: (manifest: Manifest): ExtraRow => {
          const row = findExtra(manifest, 'bricks');
          if (!row) throw new Error('no bricks row in the manifest');
          return row;
        },
      },
      {
        token: 'fragment',
        deps: ['extra'],
        resolveFn: (extra: ExtraRow): Promise<string> => loadFragment(extra),
      },
      { token: 'viewer', resolveFn: (): Promise<unknown> => import('@google/model-viewer') },
    ],
  } satisfies TypedLitStateDeclaration,
  {
    name: 'atlas.builds',
    url: urlOf('atlas.builds'),
    params: BUILD_PARAMS,
    component: BuildsView,
    // the bricks' resolves: the row, the fragment and the <model-viewer> module on demand;
    // the wiring is a generated module (src/generated/builds-init.js).
    resolve: [
      {
        token: 'extra',
        deps: ['manifest'],
        resolveFn: (manifest: Manifest): ExtraRow => {
          const row = findExtra(manifest, 'builds');
          if (!row) throw new Error('no builds row in the manifest');
          return row;
        },
      },
      {
        token: 'fragment',
        deps: ['extra'],
        resolveFn: (extra: ExtraRow): Promise<string> => loadFragment(extra),
      },
      { token: 'viewer', resolveFn: (): Promise<unknown> => import('@google/model-viewer') },
    ],
  } satisfies TypedLitStateDeclaration,
  {
    name: 'atlas.specimen',
    url: urlOf('atlas.specimen'),
    component: SpecimenView,
    // DEPENDENCIES ON DEMAND, again: the specimen's element — its mock sheet's
    // whole stylesheet, and the Google Fonts <link> its connectedCallback
    // injects — is a resolve, so the webfonts are fetched by this state and by
    // no other page in the app.
    resolve: [
      {
        token: 'specimen',
        resolveFn: (): Promise<unknown> => import('./specimen.ts'),
      },
    ],
  } satisfies TypedLitStateDeclaration,
  {
    name: 'atlas.color',
    url: urlOf('atlas.color'),
    component: ColorView,
    // The bench's element and its generated token table load with this state only.
    resolve: [
      {
        token: 'color',
        resolveFn: (): Promise<unknown> => import('./color.ts'),
      },
    ],
  } satisfies TypedLitStateDeclaration,
  {
    name: 'atlas.office',
    url: urlOf('atlas.office'),
    redirectTo: { state: 'atlas.sheet', params: sheetParams(OFFICE) },
  } satisfies TypedLitStateDeclaration,
  aboutState,
  // The issue log reads the shell's already-resolved manifest — no resolve of
  // its own, and no second fetch.
  { name: 'atlas.log', url: urlOf('atlas.log'), component: LogView } satisfies TypedLitStateDeclaration,
  // Url-less: an unmatched path keeps its own url, exactly as a server 404
  // does — the shape ui-router-server projects as `otherwise`.
  { name: 'atlas.notFound', component: NotFoundView } satisfies TypedLitStateDeclaration,
];

/**
 * Which location plugin this page got. The Navigation API where it exists,
 * pushState everywhere else — the pairing the location-plugins guide
 * recommends; both produce /sheet/measured-city/. The artifact build can use neither: its
 * page is served from a path the host owns, so every url lives in the hash.
 * Exported because the analytics layer has to know: `navigation.navigate()`
 * never touches history.pushState, so gtag's own history hook cannot see it.
 */
export const NAVIGATION_API =
  !ARTIFACT && typeof window !== 'undefined' && 'navigation' in window;

/**
 * Whether the navigation under way is a traverse. The browser restores a
 * traverse's own scroll position; every other new page starts at the top.
 */
let traversing = false;
if (NAVIGATION_API) {
  (window as Window & { navigation: Navigation }).navigation.addEventListener(
    'navigate',
    (event) => {
      traversing = event.navigationType === 'traverse';
    },
  );
}

/** Focus the routed page's title once its view has drawn, so a screen reader reads the page it landed on. */
async function focusTitle(transition: Transition): Promise<void> {
  for (let frames = 30; frames > 0; frames -= 1) {
    await new Promise(requestAnimationFrame);
    if (transition.router.globals.transition) return; // a later navigation owns the focus
    const title = document.querySelector<HTMLElement>('main.content h1');
    if (!title || title === document.activeElement) continue;
    title.tabIndex = -1;
    title.focus({ preventScroll: true });
    if (title === document.activeElement) return;
  }
}

/** A new page starts at the top. */
export function scrollToTop(): void {
  if (traversing) return;
  window.scrollTo({ top: 0 });
}

/**
 * Holds the top through the frames after a view swap: Mobile Safari's scrolling
 * thread puts the offset it last knew back, clamped to the new page, over a
 * scroll made before the swap committed. Under a held view-transition snapshot
 * the frames run once it is released, which is when that happens.
 */
export function holdTop(): void {
  let frames = 12;
  const tick = (): void => {
    scrollToTop();
    if (--frames > 0) requestAnimationFrame(tick);
  };
  tick();
}

/** A dynamic param change such as `focus`: no state entered or exited. */
export function isParamOnlyChange(transition: Transition): boolean {
  return transition.treeChanges('entering').length === 0 && transition.treeChanges('exiting').length === 0;
}

/**
 * A change that keeps the reader on the page: a dynamic param, or a filter
 * change inside the key index — the gallery is deliberately not dynamic
 * (routes.ts), so a chip re-enters it, a re-render rather than a page change.
 * Stated once here because ui-router's hook criteria have no "every pair but
 * this one" form, so the scroll and the slideshow test this same predicate.
 */
export function isInPlaceChange(transition: Transition): boolean {
  if (isParamOnlyChange(transition)) return true;
  return transition.from().name === 'atlas.gallery' && transition.to().name === 'atlas.gallery';
}

export function createRouter(): UIRouterLit {
  const router = new UIRouterLit();
  const stateService: TypedStateService = router.stateService;
  // Every state but four declares a resolve, and the guards below read the injector.
  router.plugin(resolvesPlugin);
  if (ARTIFACT) router.plugin(hashLocationPlugin);
  else if (!NAVIGATION_API) router.plugin(pushStateLocationPlugin);
  else {
    // The plugin intercepts its own navigate() calls and asks for the options
    // once the transition has committed, so the tail of successfulTransitions
    // is this navigation's; an in-place change keeps the reader's scroll and focus.
    router.plugin(navigationLocationPlugin, {
      intercept: (event: UIRouterNavigateEvent): BrowserNavigationInterceptOptions => {
        const committed = event.info.uiRouter.globals.successfulTransitions.peekTail();
        const inPlace = committed && isInPlaceChange(committed);
        return {
          scroll: inPlace ? 'manual' : 'after-transition',
          focusReset: inPlace ? 'manual' : 'after-transition',
        };
      },
    });
  }

  // A location holds a url and compiles none: the url rules do.
  const { urlService } = router.plugin(urlRulesPlugin);

  // The one url shape (routes.ts), before any state registers: each url compiles as it registers.
  applyUrlConfig(router, URL_CONFIG);

  for (const state of states) router.stateRegistry.register(state);

  // An unknown sheet is a miss, not a broken resolve: redirect to the url-less
  // notFound state WITHOUT moving the address bar. A number, in either case or
  // by its alias, redirects to the sheet's name, its query kept, so the url, the
  // rail's uiSrefActive and the prerendered directory agree. Core replaces the
  // history entry only when the url itself asked: a link's entry is pushed.
  router.transitionService.onBefore({ to: 'atlas.sheet' }, async (transition) => {
    // The shell's resolve, so a boot seeded with the manifest fetches none.
    const manifest = (await transition.injector().getAsync('manifest')) as Manifest;
    if (sheetAt(manifest, transition.params())) return true;
    const row = sheetSpelled(manifest, String(transition.params().slug));
    if (!row) return stateService.target('atlas.notFound', undefined, { location: false });
    return stateService.target('atlas.sheet', { ...transition.params(), ...sheetParams(row) });
  });

  // An unknown slice is a miss, as an unknown sheet is; a published package's
  // own url is its family's slice, focused on it.
  router.transitionService.onBefore({ to: 'atlas.slice' }, async (transition) => {
    const manifest = (await transition.injector().getAsync('manifest')) as Manifest;
    if (findSlice(manifest, String(transition.params().slug))) return true;
    return stateService.target('atlas.notFound', undefined, { location: false });
  });
  router.transitionService.onBefore({ to: 'atlas.package' }, async (transition) => {
    const manifest = (await transition.injector().getAsync('manifest')) as Manifest;
    const home = homeOf(manifest, String(transition.params().name));
    if (!home) return stateService.target('atlas.notFound', undefined, { location: false });
    return stateService.target('atlas.slice', { slug: home.slug, focus: String(home.n) }, { location: 'replace' });
  });

  router.transitionService.onSuccess({}, (transition) => {
    // An in-place change stays on the page it re-renders; everything else is a
    // new page and starts at the top.
    if (!isInPlaceChange(transition)) {
      scrollToTop();
      void document.querySelector('ui-view')?.updateComplete.then(holdTop);
      // The boot keeps the browser's own focus; every routed page after it lands on its title.
      if (transition.from().name !== '') void focusTitle(transition);
    }
    // The prerendered pages carry these titles; the SPA keeps them current.
    const to = transition.to().name;
    const sheet =
      to === 'atlas.sheet' ? (transition.injector().get('sheet') as SheetRow) : undefined;
    const slice =
      to === 'atlas.slice' ? (transition.injector().get('slice') as SliceRow) : undefined;
    document.title = titleFor(to, sheet, slice);
  });

  // CONSUMER FINDING: `initial({ state })` matches the path alone and targets
  // the state with NO params, so a first load of /?subject=city landed on the
  // unfiltered gallery with the query erased. The function form hands the
  // search through; the key index's deep links depend on it.
  urlService.rules.initial((_match, url) => ({
    state: 'atlas.gallery',
    params: url?.search ?? {},
  }));
  // The artifact routes only the gallery and the colophon, so any other url is replaced by the gallery's.
  urlService.rules.otherwise(ARTIFACT ? '/' : { state: 'atlas.notFound' });
  return router;
}
