---
title: Hello Galaxy
description: Build nested states and nested ui-view layouts with relative state references, resolve inheritance, and sibling states
type: tutorial
---

# Hello Galaxy

Building on [Hello Solar System](./hellosolarsystem), this tutorial introduces **nested states** and **nested ui-views**. We'll zoom out to the Milky Way and build a star catalog — ten real stars with spectral class, constellation, distance, and magnitude — in a list/detail layout where the list stays visible. A sibling state renders a 3D astronaut.

## Live Demo

<LiveExample name="hellogalaxy" />

To run this step locally, copy this example with [tiged](https://github.com/tiged/tiged), then run `npm install` and `npm run dev` in `my-app`:

```bash
npx tiged simshanith/lit-ui-router/examples/hellogalaxy my-app
```

## What We're Building

A three-level state tree:

- `galaxy` — a parent shell with section navigation and its own nested `<ui-view>`
- `galaxy.stars` — a list/detail star list; the catalog loads via an async resolve
- `galaxy.stars.star` — a detail panel for the selected star, at `/:starId`, rendered in a second nested `<ui-view>`
- `galaxy.astronaut` — a sibling of `galaxy.stars` that renders the Smithsonian's 3D scan of Neil Armstrong's spacesuit with [`@google/model-viewer`](https://modelviewer.dev/)

---

## Nested States

### Parent-Child Relationships

In UI-Router, states form parent-child relationships using dot notation:

```typescript
// Parent shell state; owns the section nav and a nested <ui-view>
const galaxyState: LitStateDeclaration = {
  name: 'galaxy',
  url: '/galaxy',
  component: GalaxyShellComponent,
  // Visiting the bare parent forwards to the star list
  redirectTo: 'galaxy.stars',
};

// Child state (nested via dot notation) renders inside galaxy's <ui-view>
const starsState: LitStateDeclaration = {
  name: 'galaxy.stars',
  url: '/stars',
  component: StarsContainerComponent,
  resolve: [
    {
      token: 'stars',
      resolveFn: () => StarService.getStars(),
    },
  ],
};

// Grandchild state with a URL param, rendered inside galaxy.stars's <ui-view>
const starState: LitStateDeclaration = {
  name: 'galaxy.stars.star',
  url: '/:starId',
  component: StarDetailComponent,
  resolve: [
    {
      token: 'star',
      // Resolve inheritance: 'stars' is injected from the parent state's resolve
      deps: ['$transition$', 'stars'],
      resolveFn: ($transition$: Transition, stars: Star[]) => {
        const starId = $transition$.params().starId;
        return stars.find((s) => s.id === starId);
      },
    },
  ],
};
```

Key concepts:

1. **Dot notation**: `galaxy.stars.star` means "star is a child of stars, which is a child of galaxy"
2. **URL composition**: Each child's URL appends to its parent's URL
   - `galaxy`: `/galaxy`
   - `galaxy.stars`: `/stars` → `/galaxy/stars`
   - `galaxy.stars.star`: `/:starId` → `/galaxy/stars/:starId`
3. **`redirectTo`**: Visiting the bare parent state (`/galaxy`) forwards to a sensible default child. Hello Solar System used the [function form](./hellosolarsystem#redirecting-numbered-urls); a string names the state to go to
4. **Resolve inheritance**: Child states can access parent resolves via `deps` (more below)

### The Parent Shell

The `galaxy` state's component is a shell: section navigation plus a `<ui-view>` where its child states render.

```typescript
@customElement('galaxy-shell')
class GalaxyShellComponent extends LitElement {
  render() {
    return html`
      <nav aria-label="Hello Galaxy">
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
      <ui-view></ui-view>
    `;
  }
}
```

`uiSrefActive`'s `activeClasses` match by state _inclusion_, so the Stars tab stays highlighted while the child `galaxy.stars.star` state is active. By contrast, its default `aria-current="page"` matches only the exact state.

### Nested ui-view with Fallback Content

The `galaxy.stars` component splits into a list column and a detail panel. The detail panel is another `<ui-view>` — the grandchild state renders there. Content slotted inside the `<ui-view>` shows as a fallback until a child state activates:

```typescript
@customElement('stars-container')
class StarsContainerComponent extends LitElement {
  @property({ attribute: false })
  uiViewProps?: UIViewInjectedProps<{ stars: Star[] }>;

  get stars(): Star[] {
    return this.uiViewProps?.resolves.stars ?? [];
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
```

The nested `<ui-view>`:

- Renders the child state's component (`StarDetailComponent`)
- Shows the slotted fallback ("Select a star from the list") when no child state is active
- By default, only child states of `galaxy.stars` render here

Each list entry gets a glowing dot colored by the star's spectral class letter — O and B stars render blue, G stars like the Sun render yellow, M stars like Betelgeuse render orange-red:

```typescript check
// Approximate real star colors by spectral class letter (O hottest, M coolest)
const spectralColors: Record<string, string> = {
  O: '#92b5ff',
  B: '#a5c0ff',
  A: '#cad8ff',
  F: '#f8f7ff',
  G: '#ffefc4',
  K: '#ffd2a1',
  M: '#ffab6e',
};

const spectralColor = (spectralClass: string): string =>
  spectralColors[spectralClass[0]] ?? '#ffffff';
```

---

## Relative State References

### Using `.` for Relative Navigation

When navigating within a state hierarchy, use relative references:

```typescript
// From within the 'galaxy.stars' state:
${uiSref('.star', { starId: star.id })}

// This is equivalent to:
${uiSref('galaxy.stars.star', { starId: star.id })}
```

The `.` means "relative to the enclosing `<ui-view>`'s state" (`galaxy.stars` here, even while a child `galaxy.stars.star` state is active). This is useful because:

- It's shorter to write
- If you rename an ancestor state, child references still work
- It makes the relationship clearer

### Going Up the Hierarchy

You can also navigate up:

```typescript
// From 'galaxy.stars.star', go back to parent
${uiSref('^')}  // Goes to 'galaxy.stars'

// Or use absolute reference
${uiSref('galaxy.stars')}
```

---

## Resolve Inheritance

The star detail state doesn't re-fetch the catalog. Its resolve declares a dependency on the **parent state's** `stars` resolve, alongside `$transition$` for the route parameter:

```typescript
const starState: LitStateDeclaration = {
  name: 'galaxy.stars.star',
  url: '/:starId',
  component: StarDetailComponent,
  resolve: [
    {
      token: 'star',
      deps: ['$transition$', 'stars'], // 'stars' comes from the parent!
      resolveFn: ($transition$: Transition, stars: Star[]) => {
        const starId = $transition$.params().starId;
        return stars.find((s) => s.id === starId);
      },
    },
  ],
};
```

The parent's `stars` data is already loaded when the child resolve runs, so the child can filter or transform it instead of fetching the catalog again.

Like Hello Solar System's `:planetId`, the `:starId` parameter is a string slug (`sirius`, `proxima-centauri`), so the resolve compares it to each star's `id` as is.

---

## A Sibling State: the Astronaut

Nested views aren't just for list/detail layouts. `galaxy.astronaut` is a _sibling_ of `galaxy.stars`: activating it swaps the entire stars UI out of the shell's `<ui-view>` and renders a 3D model instead — the Smithsonian's high-resolution scan of Neil Armstrong's Apollo 11 spacesuit, displayed with the `<model-viewer>` web component:

```typescript
@customElement('astronaut-detail')
class AstronautDetailComponent extends LitElement {
  render() {
    return html`
      <h2>Someone is exploring out here too</h2>
      <p>Drag to orbit the astronaut. Scroll to zoom.</p>
      <model-viewer
        src="https://modelviewer.dev/shared-assets/models/NeilArmstrong.glb"
        alt="Neil Armstrong's Apollo 11 spacesuit, 3D scan"
        camera-controls
        auto-rotate
        ar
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
    `;
  }
}

// Sibling of galaxy.stars; swaps into the same nested <ui-view>
const astronautState: LitStateDeclaration = {
  name: 'galaxy.astronaut',
  url: '/astronaut',
  component: AstronautDetailComponent,
  resolve: [
    {
      // Resolves can await code, not just data: model-viewer loads on state
      // activation, and the bundler splits it into its own chunk
      token: 'modelViewer',
      resolveFn: () => import('@google/model-viewer'),
    },
  ],
};
```

Routed components and third-party web components compose naturally — `<model-viewer>` is just another custom element inside a Lit template.

Instead of a top-level `import '@google/model-viewer'`, the state's `resolveFn` dynamically imports the library. Resolves can await code, not just data: `<model-viewer>` is registered on state activation, and the bundler splits the (large) library into its own chunk fetched only when a user visits the astronaut state.

---

## Router Setup

As in Hello Solar System, the router logs each transition to the browser console, and the [`ui-router-devtools`](/packages/ui-router-devtools) panel loads only when the page URL has `?devtools`, before the `#`.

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
router.stateRegistry.register(galaxyState);
router.stateRegistry.register(starsState);
router.stateRegistry.register(starState);
router.stateRegistry.register(astronautState);
router.urlService.rules.initial({ state: 'galaxy.stars' });
router.urlService.rules.otherwise({ state: 'galaxy.stars' });
router.start();
```

`initial` sends the app root to the star list, and `otherwise` sends any unmatched URL, such as `#/nowhere`, to the star list too. A URL that does match a state still enters it: `#/galaxy/stars/nowhere` enters `galaxy.stars.star` and shows "Star not found". [Unmatched URLs](/guides/unmatched-urls) covers routing to a 404 state instead.

## Full Source Code

The complete source, including the full ten-star catalog and the component styling, is in [`examples/hellogalaxy/src/main.ts`](https://github.com/simshanith/lit-ui-router/blob/main/examples/hellogalaxy/src/main.ts), with the Milky Way page backdrop in `index.html`. You can also switch to the **Edit in StackBlitz** tab in the Live Demo above.

---

## The State Tree

The four states form a tree, and their components nest `<ui-view>`s in the same shape. Each state's component renders into the `<ui-view>` of its parent state's component:

<DiagramEmbed src="/diagrams/hellogalaxy-state-view-tree.svg">

<!--@include: ../public/diagrams/hellogalaxy-state-view-tree.svg-->

</DiagramEmbed>

`galaxy.stars` and `galaxy.astronaut` are siblings, so they take turns in the one `<ui-view>` inside `GalaxyShellComponent`.

You can see both trees in the running app: <llm-exclude>[open Hello Galaxy with the devtools panel](/examples/hellogalaxy/?devtools){target="_blank" rel="noopener"}</llm-exclude><llm-only>[open Hello Galaxy with the devtools panel](/examples/hellogalaxy/?devtools)</llm-only>, select the pill in the corner, and compare the Map and Views tabs with the diagram above.

### One URL: `/galaxy/stars/sirius`

Here is the screen at a single URL. Each child state's URL appends to its parent's, and the numbers follow the transition: the router enters each state from the root down, then the views render from the outside in:

<DiagramEmbed src="/diagrams/hellogalaxy-nested-views.svg">

<!--@include: ../public/diagrams/hellogalaxy-nested-views.svg-->

</DiagramEmbed>

1. `galaxy` is entered (if not already active)
2. `galaxy.stars` is entered; its `stars` resolve fetches the catalog
3. `galaxy.stars.star` is entered; its `star` resolve finds Sirius in the inherited catalog
4. The transition succeeds, and `GalaxyShellComponent` renders in the root `<ui-view>`
5. `StarsContainerComponent` renders in the shell's nested `<ui-view>`
6. `StarDetailComponent` renders in the `<ui-view>` inside `StarsContainerComponent`

---

## Summary

The three tutorials cover the core concepts of `lit-ui-router`:

| Tutorial           | Concepts                                                                                  |
| ------------------ | ----------------------------------------------------------------------------------------- |
| Hello World        | States, components, navigation with `uiSref`, basic routing                               |
| Hello Solar System | Resolves for data fetching, state parameters, accessing route data, `redirectTo` function |
| Hello Galaxy       | Nested states, nested ui-views, `redirectTo`, relative references, resolve inheritance    |

## What's Next?

The tutorial uses hash URLs (`/#/galaxy/stars`) so each example works on any static host. When you move on to a real application, continue into the [Guides](/guides/):

- [Location Plugins](/guides/location-plugins) — switch from hash URLs to real paths with `pushState` or the Navigation API
- [Unmatched URLs (404)](/guides/unmatched-urls) — route unknown URLs to a 404 state without losing the attempted path
- [Route Guards](/guides/route-guards) — protect subtrees with transition hooks and redirect unauthenticated users
- [Loading and Error Views](/guides/loading-and-error-views) — show a pending indicator during slow resolves, `NOWAIT` skeletons, and an error view with retry
- [Routed Components](/guides/routed-components) — type resolves and lazy-load feature modules with `.**` future states
- [Reactive Components](/guides/reactive-components) — keep components outside `<ui-view>` in sync with `TransitionController`

To see these patterns combined in one application (authentication, lazy loading,
sticky states, named views, and 404 handling), open the
<a href="/app" target="_self">live Sample App</a>, browse its
[shared route source](https://github.com/simshanith/lit-ui-router/tree/main/apps/sample-app-shared/src/app),
or read the [Sample App overview](/sample-app).
