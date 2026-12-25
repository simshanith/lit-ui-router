// Data only: .vitepress/config.ts hands it to VitePress as the sidebar and nav; .vitepress/sidebar.ts attaches the generated API references.
import { SAMPLE_APPS } from './examples.ts';
import { PROJECT_LINKS } from './footer.ts';
import {
  PACKAGES,
  packagePagePath,
  ROLES,
  type PackageName,
  type Role,
} from './packages.ts';
import {
  API_REFERENCES,
  ELEMENT_REFERENCES,
  type ElementReference,
} from './references.ts';

/** A page link, in VitePress's shape. */
export interface NavLink {
  text: string;
  link: string;
  target?: string;
  /** A pattern over the page path that marks the link current; without one only its own page does. */
  activeMatch?: string;
}

/** A sidebar entry, in VitePress's shape. */
export interface SidebarEntry {
  text: string;
  link?: string;
  target?: string;
  collapsed?: boolean;
  /** The entry's label in the prev/next pager, in place of its sidebar text. */
  docFooterText?: string;
  items?: SidebarEntry[];
}

/** The Guides sidebar groups, in sidebar order; a guide's `topic` names one. */
export const GUIDE_TOPICS = [
  { id: 'urls', label: 'URLs & Location' },
  { id: 'transitions', label: 'Transitions & Guards' },
  { id: 'views', label: 'Views & Links' },
  { id: 'reactivity', label: 'Reactivity' },
  { id: 'server', label: 'Server-side' },
  { id: 'builds', label: 'Builds & Diagnostics' },
  { id: 'migration', label: 'Coming from Another Router' },
] as const;

export type GuideTopic = (typeof GUIDE_TOPICS)[number]['id'];

// Keyed by topic, so a new topic fails typecheck until it has a group.
const GUIDES: Record<GuideTopic, NavLink[]> = {
  urls: [
    { text: 'Location Plugins', link: '/guides/location-plugins' },
    { text: 'State Parameters', link: '/guides/state-parameters' },
    { text: 'URLPattern URLs', link: '/guides/url-pattern' },
    { text: 'Unmatched URLs (404)', link: '/guides/unmatched-urls' },
  ],
  transitions: [
    { text: 'Route Guards', link: '/guides/route-guards' },
    { text: 'Redirects', link: '/guides/redirects' },
    {
      text: 'Loading and Error Views',
      link: '/guides/loading-and-error-views',
    },
  ],
  views: [
    { text: 'Routed Components', link: '/guides/routed-components' },
    { text: 'Named Views', link: '/guides/named-views' },
    { text: 'View Fallback Content', link: '/guides/view-fallback-content' },
    { text: 'UiViewController Outlet', link: '/guides/ui-view-controller' },
    { text: 'Component Lifecycle Hooks', link: '/guides/component-lifecycle' },
    { text: 'Links and Navigation', link: '/guides/links-and-navigation' },
    { text: 'Design System Links', link: '/guides/design-system-links' },
  ],
  reactivity: [
    { text: 'Reactive Components', link: '/guides/reactive-components' },
  ],
  server: [
    { text: 'Server-Side Routing', link: '/guides/server-route-matching' },
    { text: 'Prerender with Vite', link: '/guides/prerender-with-vite' },
    {
      text: 'Prerender with Eleventy',
      link: '/guides/prerender-with-eleventy',
    },
  ],
  builds: [
    {
      text: 'Development and Production Builds',
      link: '/guides/development-builds',
    },
    { text: 'Linting', link: '/guides/linting' },
    { text: 'Tracing Transitions', link: '/guides/tracing' },
  ],
  migration: [
    { text: 'Coming from UI-Router', link: '/guides/coming-from-ui-router' },
    { text: 'Staying on UI-Router', link: '/guides/staying-on-ui-router' },
  ],
};

/** A topic's hub page, which its sidebar group heading links. */
const GUIDE_HUBS: Partial<Record<GuideTopic, string>> = {
  server: '/guides/server',
};

/** One Guides sidebar group per topic, labelled and ordered by the vocabulary. */
export const guideGroups = GUIDE_TOPICS.map(({ id, label }) => ({
  topic: id,
  text: label,
  link: GUIDE_HUBS[id],
  items: GUIDES[id],
}));

/** A package's page, labelled by its npm name as its URL and API reference are. */
const packagePage = (name: PackageName): SidebarEntry => ({
  text: name,
  link: packagePagePath(name),
});

// Keyed by role, so a new role fails typecheck until it has a group.
const PACKAGE_PAGES: Record<Role, SidebarEntry[]> = {
  runtime: [packagePage('ui-router-runtime')],
  renderer: [packagePage('lit-ui-router')],
  reactivity: [
    {
      text: 'Effect',
      link: '/packages/effect',
      collapsed: true,
      items: [
        packagePage('ui-router-effect'),
        packagePage('lit-ui-router-effect'),
      ],
    },
    {
      text: 'MobX',
      link: '/packages/mobx',
      collapsed: true,
      items: [packagePage('ui-router-mobx'), packagePage('lit-ui-router-mobx')],
    },
    {
      text: 'Signals',
      link: '/packages/signals',
      collapsed: true,
      items: [
        packagePage('ui-router-signals'),
        packagePage('lit-ui-router-signals'),
      ],
    },
  ],
  location: [packagePage('ui-router-navigation-location-plugin')],
  server: [packagePage('ui-router-server'), packagePage('lit-ui-router-ssr')],
  dx: [
    packagePage('ui-router-registry'),
    packagePage('ui-router-devtools'),
    packagePage('eslint-plugin-lit-ui-router'),
  ],
  observability: [packagePage('ui-router-otel')],
};

/** The Packages sidebar groups, labelled and ordered by the catalog's roles. */
export const packageGroups = ROLES.map(({ id, label }) => ({
  role: id,
  text: label,
  items: PACKAGE_PAGES[id],
}));

const elementReferences: Partial<Record<PackageName, ElementReference>> =
  ELEMENT_REFERENCES;

/** The hand-written pages inside a package's API reference, ahead of its generated members. */
const referencePages = (name: PackageName): SidebarEntry[] => {
  const elements = elementReferences[name];

  return elements ? [{ text: 'Elements', link: elements.link }] : [];
};

const sampleAppOverview: NavLink = { text: 'Overview', link: '/sample-app' };

const sampleAppMounts: NavLink[] = Object.entries(SAMPLE_APPS).map(
  ([link, { label: text }]) => ({ text, link, target: '_self' }),
);

/** The sidebar sections, in order, with the Project menu's sections in the menu's order; each API reference entry gets a sidebar of its own, with its generated members, in .vitepress/sidebar.ts. An Overview entry names its section in the pager. */
export const SIDEBAR: SidebarEntry[] = [
  {
    text: 'Introduction',
    items: [{ text: 'What is Lit UI Router?', link: '/introduction' }],
  },
  {
    text: 'Tutorial',
    collapsed: true,
    items: [
      { text: 'Hello World', link: '/tutorial/helloworld' },
      { text: 'Hello Solar System', link: '/tutorial/hellosolarsystem' },
      { text: 'Hello Galaxy', link: '/tutorial/hellogalaxy' },
    ],
  },
  {
    // page-meta.test.ts holds the groups to guides/index.md and each guide's topic.
    text: 'Guides',
    collapsed: true,
    items: [
      { text: 'Overview', link: '/guides/', docFooterText: 'Guides' },
      ...guideGroups.map(({ text, link, items }) => ({
        text,
        link,
        collapsed: false,
        items,
      })),
    ],
  },
  {
    text: 'Packages',
    collapsed: true,
    items: [
      { text: 'Overview', link: '/packages/', docFooterText: 'Packages' },
      ...packageGroups.map(({ text, items }) => ({
        text,
        collapsed: false,
        items,
      })),
    ],
  },
  { text: 'Releases', link: '/releases/', target: '_self', items: [] },
  {
    text: 'Examples',
    collapsed: true,
    items: [
      { text: 'Overview', link: '/examples/', docFooterText: 'Examples' },
      { text: 'Live examples', link: '/examples/live' },
    ],
  },
  {
    text: 'Sample App',
    collapsed: true,
    items: [
      { ...sampleAppOverview, docFooterText: 'Sample App' },
      ...sampleAppMounts,
    ],
  },
  {
    text: 'API',
    collapsed: true,
    items: [
      { text: 'Overview', link: '/reference/', docFooterText: 'API' },
      ...ROLES.map(({ id, label }) => ({
        text: label,
        collapsed: false,
        items: PACKAGES.flatMap(({ name, role }) => {
          const link = role === id ? API_REFERENCES[name] : null;

          return link
            ? [
                {
                  text: name,
                  link,
                  collapsed: true,
                  items: referencePages(name),
                },
              ]
            : [];
        }),
      })),
    ],
  },
  {
    text: 'Site',
    collapsed: true,
    items: [{ text: 'How this site runs', link: '/site/' }],
  },
];

/** The top nav: links, and menus of links, in the sidebar's order. The site title links home. */
export const NAV: (NavLink | { text: string; items: NavLink[] })[] = [
  {
    // The introduction and the tutorial are the guides' first pages.
    text: 'Guides',
    link: '/guides/',
    activeMatch: '^/(?:introduction$|tutorial/|guides/)',
  },
  {
    // Named for the footer's Project group, whose links it shares; Packages and Examples are the menu's alone.
    text: 'Project',
    items: [
      { text: 'Packages', link: '/packages/', activeMatch: '^/packages/' },
      PROJECT_LINKS.releases,
      { text: 'Examples', link: '/examples/', activeMatch: '^/examples/' },
      PROJECT_LINKS.sampleApp,
      PROJECT_LINKS.atlas,
    ],
  },
  { text: 'API', link: '/reference/', activeMatch: '^/reference/' },
];
