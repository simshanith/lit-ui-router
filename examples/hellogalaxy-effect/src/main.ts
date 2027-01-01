import { html, LitElement, css, nothing } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { render } from 'lit';
import {
  Context,
  Data,
  Duration,
  Effect,
  Layer,
  ManagedRuntime,
  Schedule,
  SubscriptionRef,
} from 'effect';
import { FetchHttpClient, HttpClient } from 'effect/http';
import {
  type LitStateDeclaration,
  UIRouterLit,
  uiSref,
  uiSrefActive,
  type UIViewInjectedProps,
} from 'lit-ui-router/runtime';
// Types <ui-router>, <ui-view> and the router context for the runtime's router.
import 'lit-ui-router/runtime/types';
import {
  declaredResolves,
  effectResolve,
  onBefore,
  redirect,
  stateScope,
} from 'ui-router-effect';
import { RefController, RouterRefController } from 'lit-ui-router-effect';
import type { TypedStateService } from 'ui-router-registry/runtime';
// Carries the registry into ui-router-effect's route ref.
import type {} from 'ui-router-registry/effect';
import { withPlugins } from 'ui-router-runtime/installed';
import { hashLocationPlugin } from 'ui-router-runtime/location/hash';
import { resolvesPlugin } from 'ui-router-runtime/resolves';
import { tracePlugin } from 'ui-router-runtime/trace';
import { urlRulesPlugin } from 'ui-router-runtime/url-rules';
import type { DevtoolsPluginOptions } from 'ui-router-devtools/plugin';

// Data Service
interface Star {
  id: string;
  name: string;
  spectralClass: string;
  constellation: string;
  distance: string;
  apparentMagnitude: string;
  funFact: string;
}

const stars: Star[] = [
  {
    id: 'sun',
    name: 'Sun',
    spectralClass: 'G2V',
    constellation: '(our star)',
    distance: '8.3 light-minutes',
    apparentMagnitude: '-26.74',
    funFact: "Contains 99.86% of the solar system's mass.",
  },
  {
    id: 'proxima-centauri',
    name: 'Proxima Centauri',
    spectralClass: 'M5.5Ve',
    constellation: 'Centaurus',
    distance: '4.25 ly',
    apparentMagnitude: '11.13',
    funFact: 'Closest star to the Sun; hosts the exoplanet Proxima b.',
  },
  {
    id: 'alpha-centauri-a',
    name: 'Alpha Centauri A',
    spectralClass: 'G2V',
    constellation: 'Centaurus',
    distance: '4.37 ly',
    apparentMagnitude: '0.01',
    funFact: 'A near-twin of the Sun in the nearest star system.',
  },
  {
    id: 'sirius',
    name: 'Sirius',
    spectralClass: 'A1V',
    constellation: 'Canis Major',
    distance: '8.6 ly',
    apparentMagnitude: '-1.46',
    funFact:
      'Brightest star in the night sky, with a white dwarf companion, Sirius B.',
  },
  {
    id: 'vega',
    name: 'Vega',
    spectralClass: 'A0V',
    constellation: 'Lyra',
    distance: '25 ly',
    apparentMagnitude: '0.03',
    funFact:
      'First star ever photographed (1850) and the historic zero point of the magnitude scale.',
  },
  {
    id: 'arcturus',
    name: 'Arcturus',
    spectralClass: 'K1.5III',
    constellation: 'Boötes',
    distance: '36.7 ly',
    apparentMagnitude: '-0.05',
    funFact: "Its light was used to open the 1933 Chicago World's Fair.",
  },
  {
    id: 'polaris',
    name: 'Polaris',
    spectralClass: 'F7Ib',
    constellation: 'Ursa Minor',
    distance: '~433 ly',
    apparentMagnitude: '1.98',
    funFact: 'The current North Star, and a pulsating Cepheid variable.',
  },
  {
    id: 'betelgeuse',
    name: 'Betelgeuse',
    spectralClass: 'M1-2Ia-Iab',
    constellation: 'Orion',
    distance: '~548 ly',
    apparentMagnitude: '0.5 (variable)',
    funFact:
      "A red supergiant so large it would engulf Jupiter's orbit; famously dimmed in 2019-20.",
  },
  {
    id: 'rigel',
    name: 'Rigel',
    spectralClass: 'B8Ia',
    constellation: 'Orion',
    distance: '~860 ly',
    apparentMagnitude: '0.13',
    funFact: 'A blue supergiant roughly 120,000 times as luminous as the Sun.',
  },
  {
    id: 'antares',
    name: 'Antares',
    spectralClass: 'M1.5Iab-Ib',
    constellation: 'Scorpius',
    distance: '~550 ly',
    apparentMagnitude: '1.06 (variable)',
    funFact: 'Its name means "rival of Mars" for its similar reddish hue.',
  },
];

const MODEL_URL =
  'https://modelviewer.dev/shared-assets/models/NeilArmstrong.glb';

// Application services — these live as long as the app, so they go in the
// runtime's Layer. Route-lifetime services go in a resolve instead (below).
interface StarsApiService {
  readonly fetchAll: Effect.Effect<readonly Star[]>;
}

class StarsApi extends Context.Service<StarsApi, StarsApiService>()(
  'StarsApi',
) {}

const StarsApiLive = Layer.succeed(StarsApi, {
  // An Effect, not a plain array, so the resolves would read a real API the same
  // way. The `onBefore` guard asks too, and a guard held by a slow answer is not
  // interrupted by a newer navigation: it can bring the visitor back.
  fetchAll: Effect.succeed(stars),
});

// FetchHttpClient.layer is the browser HttpClient the astronaut resolve uses.
const AppLayer = Layer.mergeAll(StarsApiLive, FetchHttpClient.layer);

type AppServices = Layer.Success<typeof AppLayer>;

// A typed failure: an unknown :starId shows in the Effect's type, where
// `catchTag` can handle it. Nothing requires that; left uncaught in a hook or a
// resolve, it fails the transition.
class StarNotFound extends Data.TaggedError('StarNotFound')<{
  starId: string;
}> {}

class ModelDownloadFailed extends Data.TaggedError('ModelDownloadFailed')<{
  cause: unknown;
}> {}

// The route-lifetime value: galaxy.stars resolves it, and the resolve of
// galaxy.stars.star depends on it.
interface StarCatalog {
  readonly all: readonly Star[];
  readonly find: (id: string) => Effect.Effect<Star, StarNotFound>;
}

// Approximate real star colors by spectral class letter (O hottest, M coolest)
const spectralColors = new Map([
  ['O', '#92b5ff'],
  ['B', '#a5c0ff'],
  ['A', '#cad8ff'],
  ['F', '#f8f7ff'],
  ['G', '#ffefc4'],
  ['K', '#ffd2a1'],
  ['M', '#ffab6e'],
]);

const spectralColor = (spectralClass: string): string =>
  spectralColors.get(spectralClass[0]) ?? '#ffffff';

// Components
@customElement('galaxy-shell')
class GalaxyShellComponent extends LitElement {
  static styles = css`
    nav {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-bottom: 24px;
    }
    nav a {
      color: #c9d6ea;
      text-decoration: none;
      padding: 6px 14px;
      border-radius: 999px;
      border: 1px solid #3d5a80;
      background: rgba(9, 12, 20, 0.6);
      cursor: pointer;
    }
    nav a:hover {
      color: #e6edf3;
      border-color: #3d5a80;
    }
    nav a.active {
      color: #0b1020;
      background: #7aa2ff;
      border-color: #7aa2ff;
    }
    .panel {
      background: rgba(9, 12, 20, 0.72);
      border: 1px solid rgba(61, 90, 128, 0.5);
      border-radius: 12px;
      padding: 20px;
      backdrop-filter: blur(6px);
      -webkit-backdrop-filter: blur(6px);
    }
    .backdrop-credit {
      color: #8fa1bb;
      font-size: 0.75rem;
      margin: 32px 0 0;
      text-shadow: 0 1px 4px rgba(0, 0, 0, 0.9);
    }
    .backdrop-credit a {
      color: #c9d6ea;
    }
    /* Tighter panel, larger tap targets on touch-sized screens */
    @media (max-width: 480px) {
      nav a {
        padding: 10px 16px;
      }
      .panel {
        padding: 14px;
      }
    }
    @media (max-width: 640px) {
      /* Inflate link tap targets to ~44px without shifting layout */
      .backdrop-credit a {
        display: inline-block;
        padding: 15px 4px;
        margin: -15px -4px;
      }
    }
  `;

  render() {
    return html`
      <nav aria-label="Hello Galaxy (Effect)">
        <!-- activeClasses use stateService.includes, so Stars stays lit on the nested detail state -->
        <a
          ${uiSrefActive({ activeClasses: ['active'] })}
          ${uiSref('galaxy.stars')}
          >Stars</a
        >
        <a
          ${uiSrefActive({ activeClasses: ['active'] })}
          ${uiSref('galaxy.astronaut')}
          >Astronaut</a
        >
      </nav>
      <!-- Child states (galaxy.stars, galaxy.astronaut) render into this nested view -->
      <div class="panel">
        <ui-view></ui-view>
      </div>
      <p class="backdrop-credit">
        Backdrop:
        <a
          href="https://science.nasa.gov/image-detail/ssc2006-02a-0/"
          target="_blank"
          rel="noopener"
          >the Milky Way's center in infrared</a
        >
        &mdash; NASA, JPL-Caltech, Susan Stolovy (SSC/Caltech) et al.
      </p>
    `;
  }
}

@customElement('stars-container')
class StarsContainerComponent extends LitElement {
  static styles = css`
    .container {
      display: flex;
      gap: 24px;
    }
    .list {
      flex: 0 0 220px;
    }
    .list h2 {
      margin: 0 0 12px;
      color: #9db2ce;
      font-size: 0.8rem;
      text-transform: uppercase;
      letter-spacing: 0.12em;
    }
    .list ul {
      list-style: none;
      padding: 0;
      margin: 0;
    }
    .list li {
      margin: 4px 0;
    }
    .list a {
      color: #c9d6ea;
      text-decoration: none;
      padding: 6px 10px;
      display: flex;
      align-items: center;
      gap: 10px;
      border-radius: 6px;
      cursor: pointer;
    }
    .list a:hover {
      background: rgba(122, 162, 255, 0.12);
    }
    .list a.active {
      background: rgba(122, 162, 255, 0.25);
      color: #fff;
    }
    .dot {
      width: 10px;
      height: 10px;
      border-radius: 50%;
      flex: none;
      box-shadow: 0 0 6px 1px currentColor;
    }
    .detail {
      flex: 1;
      padding: 20px;
      background: rgba(13, 20, 33, 0.75);
      border: 1px solid #263449;
      border-radius: 12px;
      min-height: 260px;
    }
    .hint {
      color: #6b7c95;
      font-style: italic;
    }
    /* Stack the list above the detail pane on narrow screens */
    @media (max-width: 640px) {
      .container {
        flex-direction: column;
        gap: 16px;
      }
      .list {
        flex: none;
      }
      .list a {
        padding: 10px 12px;
      }
      .detail {
        padding: 16px;
        min-height: 200px;
      }
    }
  `;

  @property({ attribute: false })
  uiViewProps?: UIViewInjectedProps<{ catalog: StarCatalog }>;

  // An Effect resolve lands in `resolves` under its token, so a view reads it
  // exactly like any other resolve.
  get stars(): readonly Star[] {
    return this.uiViewProps?.resolves.catalog.all ?? [];
  }

  render() {
    return html`
      <div class="container">
        <div class="list">
          <h2>Milky Way stars</h2>
          <ul>
            ${this.stars.map(
              (star) => html`
                <li>
                  <!-- Relative sref: '.star' resolves against this state (galaxy.stars) -->
                  <a
                    ${uiSrefActive({ activeClasses: ['active'] })}
                    ${uiSref('.star', { starId: star.id })}
                  >
                    <span
                      class="dot"
                      style="color: ${spectralColor(star.spectralClass)}"
                    ></span>
                    ${star.name}
                  </a>
                </li>
              `,
            )}
          </ul>
        </div>
        <div class="detail">
          <!-- Slotted fallback shows until the child state (galaxy.stars.star) activates -->
          <ui-view>
            <p class="hint">Select a star from the list</p>
          </ui-view>
        </div>
      </div>
    `;
  }
}

@customElement('star-detail')
class StarDetailComponent extends LitElement {
  static styles = css`
    h3 {
      margin: 0 0 4px;
      font-size: 1.5rem;
    }
    .constellation {
      color: #9db2ce;
      margin: 0 0 16px;
    }
    dl {
      display: grid;
      grid-template-columns: max-content 1fr;
      gap: 6px 16px;
      margin: 0 0 16px;
    }
    dt {
      color: #6b7c95;
    }
    dd {
      margin: 0;
      color: #e6edf3;
    }
    .fact {
      color: #c9d6ea;
      line-height: 1.6;
      border-left: 3px solid #7aa2ff;
      padding-left: 12px;
      margin: 0;
    }
    .observing {
      color: #7aa2ff;
      font-size: 0.8rem;
      margin: 16px 0 0;
      font-variant-numeric: tabular-nums;
    }
    /* Stack label/value pairs on narrow screens */
    @media (max-width: 420px) {
      dl {
        grid-template-columns: 1fr;
        gap: 2px 0;
      }
      dt {
        margin-top: 8px;
      }
    }
  `;

  @property({ attribute: false })
  uiViewProps?: UIViewInjectedProps<{ star: Star }>;

  // Written by the ticker forked into this state's scope, not by a resolve:
  // it keeps changing after the transition is over.
  private readonly observing = new RefController(
    this,
    [observingRef],
    (line) => line,
    { runtime },
  );

  get star(): Star | undefined {
    return this.uiViewProps?.resolves.star;
  }

  firstUpdated() {
    // The stacked (narrow) layout renders this detail below the star list, so
    // bring it into view — but only once it is laid out (<ui-view> builds the
    // element before attaching it, so the rect is all zeros at first update)
    // and only if it really is off-screen, otherwise this fights the visitor.
    requestAnimationFrame(() => {
      const { top, bottom, height } = this.getBoundingClientRect();

      if (height === 0) return;

      if (top >= window.innerHeight || bottom <= 0) {
        this.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    });
  }

  render() {
    if (!this.star) return nothing;

    return html`
      <h3 style="color: ${spectralColor(this.star.spectralClass)}">
        ${this.star.name}
      </h3>
      <p class="constellation">${this.star.constellation}</p>
      <dl>
        <dt>Spectral class</dt>
        <dd>${this.star.spectralClass}</dd>
        <dt>Distance</dt>
        <dd>${this.star.distance}</dd>
        <dt>Apparent magnitude</dt>
        <dd>${this.star.apparentMagnitude}</dd>
      </dl>
      <p class="fact">${this.star.funFact}</p>
      <p class="observing">${this.observing.value}</p>
    `;
  }
}

@customElement('astronaut-detail')
class AstronautDetailComponent extends LitElement {
  static styles = css`
    h2 {
      margin: 0 0 12px;
      font-size: 1.17em;
    }
    p {
      color: #9db2ce;
      margin: 0 0 16px;
    }
    model-viewer {
      width: 100%;
      height: 420px;
      /* The glass panel mutes the page backdrop to near-black, so show
         Webb's Cosmic Cliffs directly inside the viewer instead */
      background: url('https://science.nasa.gov/wp-content/uploads/2023/09/web-first-images-release.png')
        center / cover no-repeat;
      border: 1px solid #263449;
      border-radius: 12px;
    }
    .attribution {
      color: #6b7c95;
      font-size: 0.8rem;
      margin: 8px 0 0;
    }
    .attribution a {
      color: #9db2ce;
    }
    @media (max-width: 640px) {
      model-viewer {
        height: 320px;
      }
      /* Inflate link tap targets to ~44px without shifting layout */
      .attribution a {
        display: inline-block;
        padding: 15px 4px;
        margin: -15px -4px;
      }
    }
  `;

  @property({ attribute: false })
  uiViewProps?: UIViewInjectedProps<{ modelViewer: { src: string } }>;

  render() {
    return html`
      <h2>Someone is exploring out here too</h2>
      <p>Drag to orbit the astronaut. Scroll to zoom.</p>
      <!-- touch-action="pan-y" keeps one-finger vertical swipes scrolling the page -->
      <!-- src is the blob the resolve already downloaded, so the viewer paints
           immediately instead of fetching the model a second time -->
      <model-viewer
        src="${this.uiViewProps?.resolves.modelViewer.src ?? nothing}"
        alt="Neil Armstrong's Apollo 11 spacesuit, 3D scan"
        camera-controls
        auto-rotate
        ar
        touch-action="pan-y"
      ></model-viewer>
      <p class="attribution">
        <a
          href="https://3d.si.edu/object/3d/neil-armstrong-spacesuit:d8c63ba6-4ebc-11ea-b77f-2e728ce88125"
          target="_blank"
          rel="noopener"
          >Neil Armstrong Space Suit</a
        >
        provided by the Smithsonian Digitization Programs Office and the
        National Air and Space Museum.
        <a href="https://www.si.edu/Termsofuse" target="_blank" rel="noopener"
          >Usage Conditions Apply</a
        >
      </p>
      <p class="attribution">
        Viewer backdrop:
        <a
          href="https://science.nasa.gov/image-detail/web-first-images-release/"
          target="_blank"
          rel="noopener"
          >&ldquo;Cosmic Cliffs&rdquo; in the Carina Nebula</a
        >, James Webb Space Telescope &mdash; NASA, ESA, CSA, and STScI.
      </p>
    `;
  }
}

// The demo's proof: every scope open/close, resolve start/finish/interrupt and
// hook redirect, in the order the fibers ran them.
@customElement('fiber-log')
export class FiberLogComponent extends LitElement {
  static styles = css`
    section {
      margin: 24px 0 0;
      background: rgba(9, 12, 20, 0.72);
      border: 1px solid rgba(61, 90, 128, 0.5);
      border-radius: 12px;
      padding: 12px 16px;
    }
    h2 {
      margin: 0 0 8px;
      color: #9db2ce;
      font-size: 0.75rem;
      text-transform: uppercase;
      letter-spacing: 0.12em;
    }
    ol {
      list-style: none;
      margin: 0;
      padding: 0;
      max-height: 190px;
      overflow-y: auto;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 0.75rem;
      line-height: 1.7;
      color: #c9d6ea;
    }
    li:last-child {
      color: #fff;
    }
  `;

  private readonly lines = new RefController(
    this,
    [fiberLog],
    (lines) => lines,
    { runtime },
  );

  updated() {
    const list = this.renderRoot.querySelector('ol');

    if (list) list.scrollTop = list.scrollHeight;
  }

  render() {
    return html`
      <section>
        <h2>Fibers</h2>
        <ol>
          ${this.lines.value.map((line) => html`<li>${line}</li>`)}
        </ol>
      </section>
    `;
  }
}

@customElement('app-root')
export class AppRoot extends LitElement {
  static styles = css`
    h1 {
      margin: 0 0 4px;
      color: #f2f6fc;
      font-size: 1.7rem;
      letter-spacing: 0.02em;
      text-shadow: 0 1px 6px rgba(0, 0, 0, 0.9);
    }
    .tagline {
      color: #a7b8d0;
      margin: 0 0 8px;
      text-shadow: 0 1px 4px rgba(0, 0, 0, 0.9);
    }
    .here {
      display: inline-block;
      margin: 0 0 24px;
      padding: 4px 12px;
      border-radius: 999px;
      border: 1px solid #3d5a80;
      background: rgba(9, 12, 20, 0.6);
      color: #8fa1bb;
      font-size: 0.8rem;
    }
    .here.on-stars {
      color: #0b1020;
      background: #7aa2ff;
      border-color: #7aa2ff;
    }
  `;

  // <app-root> is not routed, so it never gets fresh view props and cannot use
  // uiSrefActive's includes. The controller answers "am I under galaxy.stars"
  // from the package's route ref, which keeps the marker lit on the detail
  // state the same way the shell's nav stays lit.
  private readonly onStars = new RouterRefController(this, (route) =>
    route.includes('galaxy.stars'),
  );

  render() {
    return html`
      <h1>Hello Galaxy (Effect)</h1>
      <p class="tagline">
        Nested states, nested views &mdash; a tour of the Milky Way, on fibers
      </p>
      <p class="here ${this.onStars.value ? 'on-stars' : ''}">
        ${this.onStars.value ? 'Under galaxy.stars' : 'Elsewhere in the galaxy'}
      </p>
      <!-- Root view: the galaxy shell state renders here -->
      <ui-view></ui-view>
      <fiber-log></fiber-log>
    `;
  }
}

// Router setup
// The runtime starts headless: without urlRulesPlugin a state's url is not
// compiled, and without resolvesPlugin a state with a `resolve` throws.
const router = withPlugins(
  new UIRouterLit(),
  urlRulesPlugin,
  resolvesPlugin,
  tracePlugin,
);

router.plugin(hashLocationPlugin);

// Logs each transition to the console.
router.trace.enable('TRANSITION');

// The devtools panel is opt-in: add ?devtools to the page url, before the #.
if (new URLSearchParams(location.search).has('devtools')) {
  void Promise.all([
    import('ui-router-devtools/plugin'),
    import('ui-router-devtools/lit-ui-router'),
  ]).then(([{ DevtoolsPlugin }, { litViewLocator }]) =>
    router.plugin(DevtoolsPlugin, {
      timeResolves: true,
      viewLocator: litViewLocator,
    } satisfies DevtoolsPluginOptions),
  );
}

// Timestamped lines, rendered by <fiber-log>.
const fiberLog = Effect.runSync(SubscriptionRef.make<readonly string[]>([]));

const say = (line: string) =>
  Effect.suspend(() => {
    const at = new Date().toLocaleTimeString('en-US', { hour12: false });

    return SubscriptionRef.update(fiberLog, (lines) =>
      [...lines, `${at}  ${line}`].slice(-60),
    );
  });

// Written by the star state's scoped ticker, read by <star-detail>.
const observingRef = Effect.runSync(SubscriptionRef.make(''));

// Written by the astronaut resolve, revoked by that state's scope.
const modelObjectUrl = Effect.runSync(
  SubscriptionRef.make<string | undefined>(undefined),
);

const releaseModel = (src: string | undefined) =>
  src === undefined
    ? Effect.void
    : Effect.sync(() => URL.revokeObjectURL(src)).pipe(
        Effect.andThen(say('astronaut: model released')),
      );

// State definitions
// Parent shell state; owns the section nav and a nested <ui-view>
const galaxyState = {
  name: 'galaxy',
  url: '/galaxy',
  component: GalaxyShellComponent,
  // Visiting the bare parent forwards to the star list
  redirectTo: 'galaxy.stars',
} as const satisfies LitStateDeclaration;

// Child state (nested via dot notation) renders inside galaxy's <ui-view>
const starsState = {
  name: 'galaxy.stars',
  url: '/stars',
  component: StarsContainerComponent,
  // `effectResolve` declares a resolve whose function returns an Effect; the
  // `declaredResolves` registration below runs it on the app's runtime, which
  // is where `StarsApi` comes from.
  resolve: [
    effectResolve('catalog', () =>
      Effect.gen(function* () {
        yield* say('catalog: loading');
        const api = yield* StarsApi;
        const all = yield* api.fetchAll;
        yield* say(`catalog: ${all.length} stars ready`);

        return {
          all,
          find: (id: string) => {
            const star = all.find((s) => s.id === id);

            return star
              ? Effect.succeed(star)
              : Effect.fail(new StarNotFound({ starId: id }));
          },
        } satisfies StarCatalog;
      }).pipe(Effect.onInterrupt(() => say('catalog: interrupted'))),
    ),
  ],
} as const satisfies LitStateDeclaration<{ catalog: StarCatalog }>;

// Grandchild state with a URL param, rendered inside galaxy.stars's <ui-view>
const starState = {
  name: 'galaxy.stars.star',
  url: '/:starId',
  component: StarDetailComponent,
  // Resolve inheritance: `deps` makes the router settle the parent's catalog
  // first, and the injector hands it over. The injector is untyped, so nothing
  // checks `<StarCatalog>` against what the parent resolved.
  resolve: [
    effectResolve(
      'star',
      (transition, injector) =>
        injector
          .get<StarCatalog>('catalog')
          .find(String(transition.params().starId)),
      { deps: ['catalog'] },
    ),
  ],
} as const satisfies LitStateDeclaration<{ star: Star }>;

// Sibling of galaxy.stars; swaps into the same nested <ui-view>
const astronautState = {
  name: 'galaxy.astronaut',
  url: '/astronaut',
  component: AstronautDetailComponent,
  resolve: [
    // Resolves can await code and bytes, not just data: model-viewer loads
    // on state activation (its own bundler chunk), and the model itself is
    // downloaded once, here, instead of by the element. As an Effect the
    // whole thing is interruptible — click Astronaut then Stars while the
    // ~9 MB model is in flight and watch the fiber, and the request, die.
    effectResolve('modelViewer', () =>
      Effect.gen(function* () {
        yield* say('astronaut: fiber started');

        const module = yield* Effect.promise(
          () => import('@google/model-viewer'),
        );

        const bytes = yield* HttpClient.get(MODEL_URL).pipe(
          Effect.flatMap((response) => response.arrayBuffer),
          // The model is served from a static host that answers OPTIONS with
          // a 405, so the request has to stay preflight-free: no traceparent.
          Effect.provideService(HttpClient.TracerPropagationEnabled, false),
          Effect.timeout(Duration.seconds(30)),
          Effect.retry(Schedule.recurs(2)),
          Effect.catch((cause) =>
            Effect.fail(new ModelDownloadFailed({ cause })),
          ),
        );

        const src = URL.createObjectURL(
          new Blob([bytes], { type: 'model/gltf-binary' }),
        );

        // Uninterruptible, and it releases whatever the ref already held: a
        // transition superseded between here and its scope opening must not
        // orphan nine megabytes.
        yield* Effect.uninterruptible(
          SubscriptionRef.getAndSet(modelObjectUrl, src).pipe(
            Effect.flatMap(releaseModel),
          ),
        );
        yield* say(
          `astronaut: model downloaded (${Math.round(bytes.byteLength / 1024 / 1024)} MB)`,
        );

        return { module, src };
      }).pipe(Effect.onInterrupt(() => say('astronaut: fiber interrupted'))),
    ),
  ],
} as const satisfies LitStateDeclaration<{ modelViewer: { src: string } }>;

// `as const` keeps the names and urls literal for the registry to read.
declare module 'ui-router-registry' {
  interface Register {
    states:
      | typeof galaxyState
      | typeof starsState
      | typeof starState
      | typeof astronautState;
  }
}

const stateService: TypedStateService = router.stateService;

// Everything Effect runs for the router, registered in one scope: the runtime
// below owns it, and each registration takes its services from that runtime.
// The annotation keeps the runtime's type independent of the state table, whose
// components read the runtime.
const RouterLayer: Layer.Layer<never, never, AppServices> = Layer.effectDiscard(
  Effect.gen(function* () {
    // Runs the `effectResolve` declarations in the state table.
    yield* declaredResolves<AppServices>(router);

    // The typed error path, once: a bad :starId is caught before any resolve
    // runs and turned into a redirect rather than a failed transition.
    yield* onBefore(router, { to: 'galaxy.stars.star' }, (transition) =>
      Effect.gen(function* () {
        const api = yield* StarsApi;
        const all = yield* api.fetchAll;
        const { starId } = transition.params<{ starId: string }>();

        if (all.some((s) => s.id === starId)) return undefined;

        return yield* Effect.fail(new StarNotFound({ starId }));
      }).pipe(
        Effect.catchTag('StarNotFound', (error) =>
          say(`unknown star "${error.starId}" — redirecting to the list`).pipe(
            Effect.as(redirect(stateService.target('galaxy.stars'))),
          ),
        ),
      ),
    );

    // Opened when galaxy is entered, released when it is exited — and nothing
    // in between, however many stars the visitor walks through. A parent's
    // scope is registered before its child's, so it opens first.
    yield* stateScope(
      router,
      'galaxy',
      Effect.acquireRelease(say('observatory session opened'), () =>
        say('observatory session closed'),
      ),
    );

    // A ticker that lives exactly as long as this state: star-to-star
    // navigation closes and reopens it while the session above survives.
    yield* stateScope(
      router,
      'galaxy.stars.star',
      Effect.gen(function* () {
        // The scope opens on a settled transition, so these are its params.
        const starId = String(router.globals.params.starId);
        let seconds = 0;

        yield* Effect.acquireRelease(say(`star scope opened: ${starId}`), () =>
          say(`star scope closed: ${starId}`).pipe(
            Effect.andThen(SubscriptionRef.set(observingRef, '')),
          ),
        );
        yield* Effect.repeat(
          Effect.suspend(() =>
            SubscriptionRef.set(
              observingRef,
              `observing ${starId} for ${++seconds}s`,
            ),
          ),
          Schedule.spaced(Duration.seconds(1)),
        );
      }),
    );

    // The blob outlives the transition, so its release belongs to the state's
    // scope rather than the resolve's fiber: it is revoked when the visitor
    // navigates away, not when the transition settles.
    yield* stateScope(
      router,
      'galaxy.astronaut',
      Effect.addFinalizer(() =>
        SubscriptionRef.getAndSet(modelObjectUrl, undefined).pipe(
          Effect.flatMap(releaseModel),
        ),
      ),
    );
  }),
);

const runtime = ManagedRuntime.make(
  RouterLayer.pipe(Layer.provideMerge(AppLayer)),
);

// A runtime builds its layer on first use, so use it once: the registrations
// have to be in place before the router starts.
runtime.runSync(Effect.void);

router.stateRegistry.register(galaxyState);

router.stateRegistry.register(starsState);

router.stateRegistry.register(starState);

router.stateRegistry.register(astronautState);

router.urlService.rules.initial({ state: 'galaxy.stars' });

router.urlService.rules.otherwise({ state: 'galaxy.stars' });

router.start();

// Render
render(
  html`
    <ui-router .uiRouter=${router}>
      <app-root></app-root>
    </ui-router>
  `,
  document.getElementById('root')!,
);
