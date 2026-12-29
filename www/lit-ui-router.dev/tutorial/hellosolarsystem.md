---
title: Hello Solar System
description: Fetch data before entering a state with resolves, declare URL state parameters, and redirect numbered URLs
type: tutorial
---

# Hello Solar System

Building on [Hello World](./helloworld), this tutorial introduces data fetching with **resolves** and **state parameters** through a list/detail tour of the solar system — the Sun, all eight planets, and one beloved dwarf planet — with real facts and CSS-gradient planet visuals.

## Live Demo

<LiveExample name="hellosolarsystem" />

To run this step locally, copy this example with [tiged](https://github.com/tiged/tiged), then run `npm install` and `npm run dev` in `my-app`:

```bash
npx tiged simshanith/lit-ui-router/examples/hellosolarsystem my-app
```

## What We're Building

- A `planets` state listing every body in the solar system, ordered by distance from the Sun
- A `planet` state showing details of a selected body: kind, distance, diameter, moons, orbital period, and a fun fact
- Data is fetched **before** each state is activated using resolves, from a service with simulated network latency
- The URL includes a parameter for the selected body: `/planets/earth` is Earth
- Numbered URLs such as `/planets/4` redirect to the named ones

---

## Resolve Data

### What is a Resolve?

A **resolve** fetches data before a state is entered. The state's component renders only after all resolves complete, so the data is already available.

### The Solar System Service

The data service holds each body's facts and the CSS gradient used to draw it:

```typescript check
interface SolarBody {
  id: string;
  name: string;
  kind: 'star' | 'rocky planet' | 'gas giant' | 'ice giant' | 'dwarf planet';
  distanceAu: number;
  diameterKm: number;
  moons: number;
  orbitalPeriod: string;
  funFact: string;
  gradient: string;
}

// Ordered by distance from the Sun. (Abbreviated — the example has all ten bodies.)
const solarBodies: SolarBody[] = [
  {
    id: 'sun',
    name: 'Sun',
    kind: 'star',
    distanceAu: 0,
    diameterKm: 1392700,
    moons: 0,
    orbitalPeriod: '230 million years around the galactic center',
    funFact: "Contains 99.86% of the solar system's mass.",
    gradient:
      'radial-gradient(circle at 35% 35%, #fff7ae, #ffb703 55%, #d00000)',
  },
  // ...Mercury, Venus, Earth, Mars, Jupiter, Saturn, Uranus, Neptune, Pluto
];

// Simulated network latency so resolves are observably async.
const delay = <T>(value: T, ms = 300): Promise<T> =>
  new Promise((resolve) => setTimeout(() => resolve(value), ms));

const SolarSystemService = {
  getAllBodies: (): Promise<SolarBody[]> => delay(solarBodies),
  getBody: (id: string): Promise<SolarBody | undefined> =>
    delay(solarBodies.find((b) => b.id === id)),
};
```

The `delay` helper delays each fetch by 300 ms to simulate an API call. The router waits for the resolve, so there is a brief pause before each view appears.

### Adding Resolves to States

```typescript
const planetsState: LitStateDeclaration = {
  name: 'planets',
  url: '/planets',
  component: PlanetListComponent,
  // Resolve blocks the transition until the async data is ready.
  resolve: [
    {
      token: 'planets',
      resolveFn: () => SolarSystemService.getAllBodies(),
    },
  ],
};
```

The resolve block:

- **token**: A string identifier for the resolved data
- **resolveFn**: A function that returns data directly or returns a Promise

When navigating to `planets`, the router:

1. Calls `SolarSystemService.getAllBodies()`
2. Waits for the Promise to resolve
3. Renders `PlanetListComponent` with the data available

### Accessing Resolved Data

Components receive resolved data through `uiViewProps`:

```typescript
import type { UIViewInjectedProps } from 'lit-ui-router';

@customElement('planet-list')
class PlanetListComponent extends LitElement {
  // Assigned by <ui-view> before the first render, then each time the view renders.
  @property({ attribute: false })
  uiViewProps?: UIViewInjectedProps<{ planets: SolarBody[] }>;

  // Populated by the `planets` resolve on the list state.
  get planets(): SolarBody[] {
    return this.uiViewProps?.resolves.planets ?? [];
  }

  render() {
    return html`
      <h3>Bodies by distance from the Sun</h3>
      <ul>
        ${this.planets.map(
          (planet) => html`
            <li>
              <a ${uiSref('planet', { planetId: planet.id })}>
                <span
                  class="body"
                  style="width:${dotSize(planet.diameterKm)}px;height:${dotSize(planet.diameterKm)}px;background:${planet.gradient}"
                ></span>
                <span class="name">${planet.name}</span>
                <span class="kind">${planet.kind}</span>
              </a>
            </li>
          `,
        )}
      </ul>
    `;
  }
}
```

Key points:

- **`uiViewProps`**: Injected by `<ui-view>`, contains `resolves`, `router`, and `transition`
- **Assigned as a property**: `<ui-view>` assigns `uiViewProps` before the element first renders, and again each time the view renders, so the class needs no constructor. Declaring it with `@property` re-renders the element when the props change
- **`resolves.planets`**: Access data using the resolve's token name

Each list item draws its body as a `radial-gradient` circle. A `dotSize` helper log-scales the circle by real diameter, so the Sun and Pluto fit on the same screen:

```typescript check
// Log scale keeps the Sun and Pluto on the same screen.
const dotSize = (diameterKm: number): number =>
  Math.round(Math.log2(diameterKm / 1000) * 6 + 10);
```

---

## State Parameters

### Defining Parameters

The `planet` state needs to know which body to display. We define a URL parameter:

```typescript
const planetState: LitStateDeclaration = {
  name: 'planet',
  url: '/planets/:planetId',
  component: PlanetDetailComponent,
  // deps injects $transition$ so the resolve can read the route parameter.
  resolve: [
    {
      token: 'planet',
      deps: ['$transition$'],
      resolveFn: ($transition$: Transition) =>
        SolarSystemService.getBody($transition$.params().planetId),
    },
  ],
};
```

- **`:planetId`**: Defines a URL parameter. For `/planets/earth`, `planetId` is `"earth"`
- **`deps: ['$transition$']`**: Injects the current transition object
- **`$transition$.params()`**: Accesses all state parameters

### Linking with Parameters

Pass parameters when creating state links:

```typescript
html`<a ${uiSref('planet', { planetId: planet.id })}>${planet.name}</a>`;
```

The second argument to `uiSref` is a parameters object. This generates a URL like `/planets/earth`.

### The Planet Detail Component

The detail view renders a larger orb plus a definition list of facts:

```typescript
@customElement('planet-detail')
class PlanetDetailComponent extends LitElement {
  @property({ attribute: false })
  uiViewProps?: UIViewInjectedProps<{ planet: SolarBody | undefined }>;

  // Populated by the `planet` resolve, keyed off the :planetId route param.
  get planet(): SolarBody | undefined {
    return this.uiViewProps?.resolves.planet;
  }

  render() {
    if (!this.planet) {
      return html`<p>
        Body not found. <a class="back-link" ${uiSref('planets')}>Back</a>
      </p>`;
    }
    const size = dotSize(this.planet.diameterKm) * 2;
    return html`
      <div>
        <h3>${this.planet.name}</h3>
        <span
          class="body"
          style="display:inline-block;width:${size}px;height:${size}px;background:${this.planet.gradient}"
        ></span>
        <dl>
          <dt>Kind</dt>
          <dd>${this.planet.kind}</dd>
          <dt>Distance from Sun</dt>
          <dd>${this.planet.distanceAu} AU</dd>
          <dt>Diameter</dt>
          <dd>${this.planet.diameterKm.toLocaleString('en-US')} km</dd>
          <dt>Known moons</dt>
          <dd>${this.planet.moons}</dd>
          <dt>Orbital period</dt>
          <dd>${this.planet.orbitalPeriod}</dd>
        </dl>
        <p class="fun-fact">${this.planet.funFact}</p>
        <a class="back-link" ${uiSref('planets')}>Back to the solar system</a>
      </div>
    `;
  }
}
```

If the URL contains an unknown id (such as `/planets/vulcan`), the resolve returns `undefined` and the component renders "Body not found" with a link back to the list.

### Redirecting Numbered URLs

Numbered URLs also work: `/planets/4` is the fourth body in the list (counting the Sun as `1`), and it redirects to `/planets/earth`. A `redirectTo` function on the `planet` state maps each number to its body's id.

```typescript
const numberedPlanetId = (planetId: string): string | undefined =>
  /^\d+$/.test(planetId) ? solarBodies[Number(planetId) - 1]?.id : undefined;

const planetState: LitStateDeclaration = {
  name: 'planet',
  url: '/planets/:planetId',
  redirectTo: ($transition$: Transition) => {
    const planetId = numberedPlanetId($transition$.params().planetId);

    return planetId === undefined
      ? undefined
      : $transition$.targetState().withParams({ planetId });
  },
  // ...component and resolve as above
};
```

Returning `undefined` lets the transition proceed. Returning a target state
redirects, before any resolve runs. With a path location plugin, a redirect from
a URL replaces the browser history entry, so the Back button skips the numbered
URL; the hash plugin this tutorial uses always adds an entry (see
[`replace` under the hash plugin](/guides/unmatched-urls#replace-under-the-hash-plugin)).

On a server or a prerendered site, the same function becomes an HTTP redirect. See [Page, response state or redirect](/packages/lit-ui-router-ssr#page-response-state-or-redirect-which-decides-when).

---

## Router Setup

The router configuration is the same as Hello World, transition trace included: open the browser console to see each transition as you click around. It also adds the [`ui-router-devtools`](/packages/ui-router-devtools) panel, which shows the state tree, each transition, and its resolves. The panel loads only when the page URL has `?devtools` before the `#`.

```typescript
const router = new UIRouterLit();
router.plugin(hashLocationPlugin);
router.trace.enable('TRANSITION');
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
router.stateRegistry.register(planetsState);
router.stateRegistry.register(planetState);
router.urlService.rules.initial({ state: 'planets' });
router.start();
```

## Full Source Code

The complete source, including all ten solar bodies and the component styling, is in [`examples/hellosolarsystem/src/main.ts`](https://github.com/simshanith/lit-ui-router/blob/main/examples/hellosolarsystem/src/main.ts), with the starfield background in `index.html`. You can also switch to the **Edit in StackBlitz** tab in the Live Demo above.

---

## URL Persistence

The URL contains all the state information:

- `/#/planets` — The full list
- `/#/planets/earth` — Earth's details

You can bookmark these URLs or refresh the page, and the application restores the same state — the resolves re-run and the data is re-fetched.

To watch a resolve run, <llm-exclude>[open Hello Solar System with the devtools panel](/examples/hellosolarsystem/?devtools){target="_blank" rel="noopener"}</llm-exclude><llm-only>[open Hello Solar System with the devtools panel](/examples/hellosolarsystem/?devtools)</llm-only> and select the pill in the corner: each planet you pick adds a transition to the log, and the Timeline tab shows how long its resolve took.

---

## Next Steps

Continue to [Hello Galaxy](./hellogalaxy) to learn about:

- **Nested states** with parent-child relationships
- **Nested ui-views** for complex layouts
- **Relative state references** for navigation within a state hierarchy
- **Resolve inheritance** between parent and child states
