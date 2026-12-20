// The docs theme's colour roles: what each colour is for and which grounds it may sit on.
// test/color-roles.test.ts resolves every pair from tokens.css, custom.css and VitePress's vars.css.

/** A ground a role may sit on; `over` composites a translucent ground onto another. */
export interface Ground {
  property: string;
  over?: string;
}

export const GROUNDS = {
  surface: { property: '--site-color-surface' },
  'surface-soft': { property: '--site-color-surface-soft' },
  'surface-alt': { property: '--vp-c-bg-alt' },
  'surface-hover': {
    property: '--site-color-surface-hover',
    over: 'surface',
  },
  'ground-shade': {
    property: '--site-color-ground-shade',
    over: 'surface-soft',
  },
  'identity-ink': { property: '--site-color-identity-ink' },
  'diagram-wash': {
    property: '--site-color-diagram-wash',
    over: 'surface-soft',
  },
  code: { property: '--vp-code-bg', over: 'surface' },
  'callout-tip': { property: '--vp-custom-block-tip-bg', over: 'surface' },
  'callout-warning': {
    property: '--vp-custom-block-warning-bg',
    over: 'surface',
  },
  'interaction-fill': { property: '--vp-button-brand-bg' },
  'interaction-fill-hover': { property: '--vp-button-brand-hover-bg' },
  'interaction-fill-active': { property: '--vp-button-brand-active-bg' },
  'status-ok': { property: '--status-ok' },
  'status-redirect': { property: '--status-redirect' },
  'status-not-found': { property: '--status-not-found' },
  'status-as-served': { property: '--status-as-served' },
} as const satisfies Record<string, Ground>;

export type GroundName = keyof typeof GROUNDS;

/** `text` holds 4.5:1, `large-text` and `mark` 3:1; `exempt` names the reason WCAG gives none. */
export type RoleKind = 'text' | 'large-text' | 'mark' | 'exempt';

export interface Role {
  property: string;
  kind: RoleKind;
  use: string;
  on: readonly GroundName[];
  exempt?: string;
}

const PAGE_GROUNDS = [
  'surface',
  'surface-soft',
  'surface-alt',
  'surface-hover',
] as const satisfies readonly GroundName[];

export const ROLES = [
  {
    property: '--site-color-text',
    kind: 'text',
    use: "body text, control labels, inline code, the home diagram's hovered chips, the Sample App Map's state names and edges",
    on: [
      ...PAGE_GROUNDS,
      'code',
      'callout-tip',
      'callout-warning',
      'diagram-wash',
    ],
  },
  {
    property: '--site-color-text-muted',
    kind: 'text',
    use: "secondary text: captions, blurbs, idle tabs, notes, the home diagram's idle chips, the Sample App Map's requiresAuth frame, view labels and log",
    on: [...PAGE_GROUNDS, 'ground-shade', 'diagram-wash'],
  },
  {
    property: '--site-color-text-inactive',
    kind: 'exempt',
    use: 'disabled controls and aria-hidden decoration',
    on: [],
    exempt: 'WCAG 1.4.3 sets no minimum for inactive controls or decoration',
  },
  {
    property: '--site-color-interaction',
    kind: 'text',
    use: "links, focus rings, hover and active borders, the focus ring on the home diagram's chips, the Sample App Map's entering states, rendered components and signed-in frame",
    on: [...PAGE_GROUNDS, 'diagram-wash'],
  },
  {
    property: '--site-color-interaction-hover',
    kind: 'text',
    use: 'hovered links',
    on: PAGE_GROUNDS,
  },
  {
    property: '--vp-button-brand-text',
    kind: 'text',
    use: 'label on a brand button, at rest, hovered and pressed',
    on: [
      'interaction-fill',
      'interaction-fill-hover',
      'interaction-fill-active',
    ],
  },
  {
    property: '--site-color-identity-ink',
    kind: 'text',
    use: "the brand scale, this stack's marks on the spectrum, the home diagram's current state, the footer mark",
    on: ['surface', 'surface-soft', 'diagram-wash'],
  },
  {
    property: '--site-color-surface',
    kind: 'text',
    use: "the label of the home diagram's current-value chip",
    on: ['identity-ink'],
  },
  {
    property: '--site-color-identity-sweep-start',
    kind: 'large-text',
    use: "the start of the hero name gradient, the Sample App Map's top-level state frames",
    on: ['surface', 'surface-soft'],
  },
  {
    property: '--site-color-identity-sweep-end',
    kind: 'large-text',
    use: 'the end of the hero name gradient',
    on: ['surface'],
  },
  {
    property: '--site-color-map-depth-2',
    kind: 'mark',
    use: "the Sample App Map's second-level state frames",
    on: ['surface', 'surface-soft'],
  },
  {
    property: '--site-color-map-depth-3',
    kind: 'mark',
    use: "the Sample App Map's third-level state frames",
    on: ['surface', 'surface-soft'],
  },
  {
    property: '--site-color-map-depth-4',
    kind: 'mark',
    use: "the Sample App Map's fourth-level state frames",
    on: ['surface', 'surface-soft'],
  },
  {
    property: '--site-color-map-exit',
    kind: 'mark',
    use: "the Sample App Map's exiting state frames and a refused entry at the requiresAuth frame",
    on: ['surface', 'surface-soft'],
  },
  {
    property: '--site-color-map-caution',
    kind: 'text',
    use: "redirect and sign-out lines in the Sample App Map's log",
    on: ['surface'],
  },
  {
    property: '--vp-c-danger-1',
    kind: 'text',
    use: "the uiCanExit refusal in the Sample App Map's log, and the refused state's frame",
    on: ['surface', 'surface-soft'],
  },
  {
    property: '--site-color-footer-mark-start',
    kind: 'mark',
    use: "the start of the home footer mark's gradient",
    on: ['surface-soft'],
  },
  {
    property: '--site-color-footer-mark-end',
    kind: 'mark',
    use: "the end of the home footer mark's gradient",
    on: ['surface-soft'],
  },
  {
    property: '--site-color-identity-start',
    kind: 'exempt',
    use: 'the logo gradient',
    on: [],
    exempt: 'the logo is a brand mark and carries no information',
  },
  {
    property: '--site-color-identity-end',
    kind: 'exempt',
    use: 'the logo gradient',
    on: [],
    exempt: 'the logo is a brand mark and carries no information',
  },
  {
    property: '--site-color-line',
    kind: 'exempt',
    use: 'dividers and control outlines',
    on: [],
    exempt: 'separators are decorative; each control is named by its text',
  },
  {
    property: '--status-ok',
    kind: 'mark',
    use: 'HTTP 200 chips and diagram fills',
    on: ['surface', 'surface-soft'],
  },
  {
    property: '--status-redirect',
    kind: 'mark',
    use: 'HTTP 3xx chips and diagram fills',
    on: ['surface', 'surface-soft'],
  },
  {
    property: '--status-not-found',
    kind: 'mark',
    use: 'HTTP 404 chips and diagram fills',
    on: ['surface', 'surface-soft'],
  },
  {
    property: '--status-as-served',
    kind: 'mark',
    use: 'responses passed through as served',
    on: ['surface', 'surface-soft'],
  },
  {
    property: '--status-ink',
    kind: 'text',
    use: 'a status chip label',
    on: [
      'status-ok',
      'status-redirect',
      'status-not-found',
      'status-as-served',
    ],
  },
] as const satisfies readonly Role[];

export const MINIMUM: Record<Exclude<RoleKind, 'exempt'>, number> = {
  text: 4.5,
  'large-text': 3,
  mark: 3,
};
