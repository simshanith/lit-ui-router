// Data only: the build writes dist/_redirects from it and the dev server answers it; checks live in .vitepress/redirects.ts.
import type { RedirectLine } from 'ui-router-server/prerender';

import type { PackageName } from './packages.ts';

/** A `_redirects` row, with the released packages that link its source; `catalog/published-urls.txt` lists every such link. */
export interface Redirect extends RedirectLine {
  /** Published tarballs keep these links forever, so the rule is permanent. */
  linkedFrom?: readonly PackageName[];
}

/** Each API reference's directory before it moved to /reference/<npm-name>/; catalog/api-urls.txt lists every URL they served. */
const API_DIRS = {
  'lit-ui-router': 'reference',
  'ui-router-effect': 'ui-router-effect',
  'lit-ui-router-effect': 'lit-ui-router-effect',
  'ui-router-mobx': 'ui-router-mobx',
  'lit-ui-router-mobx': 'lit-ui-router-mobx',
  'ui-router-signals': 'ui-router-signals',
  'lit-ui-router-signals': 'lit-ui-router-signals',
  'ui-router-navigation-location-plugin': 'navigation-location-plugin',
  'ui-router-server': 'ui-router-server',
  'lit-ui-router-ssr': 'lit-ui-router-ssr',
  'ui-router-registry': 'ui-router-registry',
} as const satisfies Partial<Record<PackageName, string>>;

/** Released packages linking an old reference's index page. */
const ROOT_LINKS: Partial<Record<PackageName, readonly PackageName[]>> = {
  'lit-ui-router-ssr': ['lit-ui-router-ssr'],
};

/** Released packages linking pages inside an old reference. */
const PAGE_LINKS: Partial<Record<PackageName, readonly PackageName[]>> = {
  'lit-ui-router': [
    'eslint-plugin-lit-ui-router',
    'lit-ui-router-effect',
    'lit-ui-router-mobx',
    'lit-ui-router-signals',
  ],
  'ui-router-server': ['ui-router-server'],
};

const linked = (packages: readonly PackageName[] | undefined) =>
  packages ? { linkedFrom: packages } : {};

// SAFETY: API_DIRS is keyed by PackageName and holds strings
const apiDirs = Object.entries(API_DIRS) as [PackageName, string][];

const API_ROOTS: Redirect[] = apiDirs.flatMap(([name, dir]) => [
  {
    from: `/api/${dir}/`,
    to: `/reference/${name}/`,
    status: 301,
    ...linked(ROOT_LINKS[name]),
  },
  { from: `/api/${dir}.md`, to: `/reference/${name}.md`, status: 301 },
]);

// One splat per reference: Cloudflare does not apply dynamic rules in file order, so none may overlap.
const API_PAGES: Redirect[] = apiDirs.map(([name, dir]) => ({
  from: `/api/${dir}/*`,
  to: `/reference/${name}/:splat`,
  status: 301,
  ...linked(PAGE_LINKS[name]),
}));

/** Reference modules renamed after the move to /reference/<npm-name>/, with the pages catalog/api-urls.txt lists under each. */
const RENAMED_MODULES = [
  {
    name: 'ui-router-server',
    from: 'matcher',
    to: 'url-matcher',
    pages: [
      'functions/compare',
      'functions/exec',
      'functions/format',
      'functions/urlMatcherFactory',
      'interfaces/CompiledMatcher',
      'interfaces/CompiledParam',
      'interfaces/ParamDeclaration',
      'interfaces/ParamType',
      'interfaces/Replace',
      'interfaces/UrlMatcherCompileOptions',
      'interfaces/UrlMatcherCompilerConfig',
    ],
  },
  {
    name: 'ui-router-server',
    from: 'simulate',
    to: 'headless',
    pages: ['functions/createHeadlessRouter', 'functions/onceSettled'],
  },
  {
    name: 'ui-router-server',
    from: 'ssr-client',
    to: 'ssr/client',
    pages: ['functions/seed', 'interfaces/SeedOptions'],
  },
] as const satisfies readonly {
  name: keyof typeof API_DIRS;
  from: string;
  to: string;
  pages: readonly string[];
}[];

// Static, so an old /api/ page skips the reference splat and lands in one hop.
const RENAMED_PAGES: Redirect[] = RENAMED_MODULES.flatMap(
  ({ name, from, to, pages }) => {
    const api = `/api/${API_DIRS[name]}/${from}`;
    const reference = `/reference/${name}/${to}`;

    return [
      { from: `${api}/`, to: `${reference}/`, status: 301 },
      { from: `${api}.md`, to: `${reference}.md`, status: 301 },
      {
        from: `/reference/${name}/${from}.md`,
        to: `${reference}.md`,
        status: 301,
      },
      ...pages.flatMap((page) => [
        { from: `${api}/${page}`, to: `${reference}/${page}`, status: 301 },
        {
          from: `${api}/${page}.md`,
          to: `${reference}/${page}.md`,
          status: 301,
        },
      ]),
    ];
  },
);

/** Reference pages that moved: a type alias became an interface, or TypeDoc lists a shared type under another entry. */
const MOVED_PAGES = [
  {
    name: 'ui-router-registry',
    from: 'index/type-aliases/TypedRouteSnapshot',
    to: 'index/interfaces/TypedRouteSnapshot',
  },
  {
    name: 'ui-router-runtime',
    from: 'location/navigation/interfaces/BrowserHistory',
    to: 'location/hash-history/interfaces/BrowserHistory',
  },
  {
    name: 'ui-router-runtime',
    from: 'location/navigation/interfaces/BrowserWindow',
    to: 'location/hash-history/interfaces/BrowserWindow',
  },
  {
    name: 'ui-router-runtime',
    from: 'location/navigation/interfaces/NavigationLocationFallbackOptions',
    to: 'location/hash-navigation/interfaces/NavigationLocationFallbackOptions',
  },
  {
    name: 'ui-router-runtime',
    from: 'location/navigation/interfaces/NavigationLocationPluginOptions',
    to: 'location/hash-navigation/interfaces/NavigationLocationPluginOptions',
  },
  {
    name: 'ui-router-runtime',
    from: 'location/navigation/type-aliases/NavigationLocationFallback',
    to: 'location/hash-navigation/type-aliases/NavigationLocationFallback',
  },
] as const satisfies readonly {
  name: PackageName;
  from: string;
  to: string;
}[];

// A reference newer than the move never had an /api/ directory.
const OLD_DIRS: Partial<Record<PackageName, string>> = API_DIRS;

// Static, so an old /api/ page skips the reference splat and lands in one hop.
const MOVED_PAGE_RULES: Redirect[] = MOVED_PAGES.flatMap(({ name, from, to }) =>
  [
    ...(name in OLD_DIRS ? [`/api/${OLD_DIRS[name]}`] : []),
    `/reference/${name}`,
  ].flatMap((dir) =>
    ['', '.md'].map((ext) => ({
      from: `${dir}/${from}${ext}`,
      to: `/reference/${name}/${to}${ext}`,
      status: 301 as const,
    })),
  ),
);

// Reference modules whose entry was removed, sent to the module that now exports their API.
const FOLDED_MODULES = [
  { name: 'ui-router-server', from: 'router/matcher', to: 'index' },
] as const;

// Static, as a renamed module's own .md rule is: the splat below never matches the module's .md.
const FOLDED_PAGES: Redirect[] = FOLDED_MODULES.map(({ name, from, to }) => ({
  from: `/reference/${name}/${from}.md`,
  to: `/reference/${name}/${to}.md`,
  status: 301,
}));

const RENAMED_SPLATS: Redirect[] = [...RENAMED_MODULES, ...FOLDED_MODULES].map(
  ({ name, from, to }) => ({
    from: `/reference/${name}/${from}/*`,
    to: `/reference/${name}/${to}/:splat`,
    status: 301,
  }),
);

/** Moved docs URLs, in `_redirects` order: an exact static rule beats any dynamic one, and no two dynamic sources overlap. */
export const REDIRECTS: readonly Redirect[] = [
  { from: '/about-this-site', to: '/site/', status: 301 },
  { from: '/tutorial/live-examples', to: '/examples/', status: 301 },
  { from: '/tutorial/live-examples.md', to: '/examples.md', status: 301 },
  {
    from: '/packages/eslint-plugin',
    to: '/packages/eslint-plugin-lit-ui-router',
    status: 301,
    linkedFrom: ['eslint-plugin-lit-ui-router'],
  },
  {
    from: '/packages/eslint-plugin.md',
    to: '/packages/eslint-plugin-lit-ui-router.md',
    status: 301,
  },
  {
    from: '/packages/navigation-plugin',
    to: '/packages/ui-router-navigation-location-plugin',
    status: 301,
    linkedFrom: ['ui-router-navigation-location-plugin'],
  },
  {
    from: '/plugins/navigation-location',
    to: '/packages/ui-router-navigation-location-plugin',
    status: 301,
    linkedFrom: ['ui-router-navigation-location-plugin'],
  },
  {
    from: '/packages/navigation-plugin.md',
    to: '/packages/ui-router-navigation-location-plugin.md',
    status: 301,
  },
  {
    from: '/packages/server',
    to: '/packages/ui-router-server',
    status: 301,
    linkedFrom: ['ui-router-server', 'lit-ui-router-ssr'],
  },
  {
    from: '/packages/server.md',
    to: '/packages/ui-router-server.md',
    status: 301,
  },
  {
    from: '/packages/ssr',
    to: '/packages/lit-ui-router-ssr',
    status: 301,
    linkedFrom: ['lit-ui-router-ssr'],
  },
  {
    from: '/packages/ssr.md',
    to: '/packages/lit-ui-router-ssr.md',
    status: 301,
  },
  {
    from: '/api/',
    to: '/reference/',
    status: 301,
    linkedFrom: ['lit-ui-router'],
  },
  { from: '/api.md', to: '/reference.md', status: 301 },
  ...RENAMED_PAGES,
  ...FOLDED_PAGES,
  ...MOVED_PAGE_RULES,
  ...API_ROOTS,
  ...API_PAGES,
  ...RENAMED_SPLATS,
];
