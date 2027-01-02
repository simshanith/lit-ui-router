// Data only: the VitePress config reads each policy from it; lookup and checks live in .vitepress/surfaces.ts.

export interface Surface {
  id: string;
  /** `run_worker_first` globs: `*` matches any run of characters, `/` included. The most specific match owns a path. */
  paths: readonly string[];
  /** `typedoc` is Markdown that docs:api generates and VitePress renders; `static` is files copied into dist. */
  renderer: 'vitepress' | 'typedoc' | 'worker' | 'static';
  /** A worker row in the sitemap serves its own at `<paths[0]>/sitemap.xml`, which the build's sitemap index lists. */
  sitemap: boolean;
  /** `pages`: listed in llms.txt and llms-full.txt; `index`: llms.txt lists only the index pages; `section`: a hand-written llms.txt section names it. */
  llms: 'pages' | 'index' | 'section' | false;
  search: boolean;
  /** VitePress's dead-link check: `ignore` skips links into the space, `ignore-bare` only links to its paths without `*`. */
  deadLinks: 'check' | 'ignore' | 'ignore-bare';
}

/** Every URL space the site serves, and who indexes it. */
export const SURFACES = [
  {
    id: 'docs',
    paths: ['/*'],
    renderer: 'vitepress',
    sitemap: true,
    llms: 'pages',
    search: true,
    deadLinks: 'check',
  },
  {
    id: 'site',
    paths: ['/site/'],
    renderer: 'vitepress',
    sitemap: true,
    llms: false,
    search: true,
    deadLinks: 'check',
  },
  {
    // The examples space's pages; the built examples under it are static.
    id: 'examples-index',
    paths: ['/examples/', '/examples/live'],
    renderer: 'vitepress',
    sitemap: true,
    llms: 'pages',
    search: true,
    deadLinks: 'check',
  },
  {
    id: 'api-references',
    paths: ['/reference/*/*'],
    renderer: 'typedoc',
    sitemap: true,
    llms: 'index',
    search: true,
    deadLinks: 'check',
  },
  {
    // Hand-written pages inside a typedoc reference; catalog/references.ts lists them.
    id: 'element-references',
    paths: ['/reference/lit-ui-router/elements'],
    renderer: 'vitepress',
    sitemap: true,
    llms: 'pages',
    search: true,
    deadLinks: 'check',
  },
  {
    id: 'release-stubs',
    paths: ['/package-releases/*'],
    renderer: 'vitepress',
    sitemap: false,
    llms: false,
    search: true,
    deadLinks: 'check',
  },
  {
    id: 'examples',
    paths: ['/examples/*'],
    renderer: 'static',
    sitemap: false,
    llms: false,
    search: false,
    deadLinks: 'ignore',
  },
  {
    // The 1.x docs: the worker serves the whole prefix from the snapshot bucket, with its llms.txt and 404 page.
    id: 'snapshot-v1',
    paths: ['/v1', '/v1/*'],
    renderer: 'worker',
    sitemap: false,
    llms: false,
    search: false,
    deadLinks: 'ignore',
  },
  {
    // The adapter's 1.x line: its page and its reference, served from the snapshot bucket like /v1/.
    id: 'snapshot-lit-ui-router-mobx-v1',
    paths: [
      '/packages/lit-ui-router-mobx/v1',
      '/packages/lit-ui-router-mobx/v1/*',
      '/reference/lit-ui-router-mobx/v1',
      '/reference/lit-ui-router-mobx/v1/*',
    ],
    renderer: 'worker',
    sitemap: false,
    llms: false,
    search: false,
    deadLinks: 'ignore',
  },
  {
    // The server package's current 0.x line, as released; the unversioned pages follow main.
    id: 'snapshot-ui-router-server-v0',
    paths: [
      '/packages/ui-router-server/v0',
      '/packages/ui-router-server/v0/*',
      '/reference/ui-router-server/v0',
      '/reference/ui-router-server/v0/*',
    ],
    renderer: 'worker',
    sitemap: false,
    llms: false,
    search: false,
    deadLinks: 'ignore',
  },
  {
    // The unreleased docs' alias: the worker redirects the whole prefix to the same path at the root.
    id: 'main-alias',
    paths: ['/main', '/main/*'],
    renderer: 'worker',
    sitemap: false,
    llms: false,
    search: false,
    deadLinks: 'check',
  },
  {
    id: 'sample-apps',
    paths: [
      '/app',
      '/app/*',
      '/app-mobx',
      '/app-mobx/*',
      '/app-effect',
      '/app-effect/*',
      '/app-signals',
      '/app-signals/*',
    ],
    renderer: 'worker',
    sitemap: false,
    llms: false,
    search: false,
    deadLinks: 'ignore-bare',
  },
  {
    id: 'sample-app-hash',
    paths: ['/app-hash', '/app-hash/*'],
    renderer: 'worker',
    sitemap: false,
    llms: false,
    search: false,
    deadLinks: 'check',
  },
  {
    id: 'exhibits',
    paths: [
      '/not-found-naive',
      '/not-found-naive/*',
      '/not-found-spa',
      '/not-found-spa/*',
      '/simulated-routing',
      '/simulated-routing/*',
      '/full-stack-app',
      '/full-stack-app/*',
    ],
    renderer: 'worker',
    sitemap: false,
    llms: false,
    search: false,
    deadLinks: 'check',
  },
  {
    id: 'releases',
    paths: ['/releases', '/releases/*'],
    renderer: 'worker',
    sitemap: true,
    llms: 'section',
    search: false,
    deadLinks: 'check',
  },
  {
    // Each package's CHANGELOG.md, copied for llms.txt; the release pages show the same notes.
    id: 'changelogs',
    paths: ['/changelogs/*'],
    renderer: 'static',
    sitemap: false,
    llms: 'section',
    search: false,
    deadLinks: 'check',
  },
  {
    id: 'gh',
    paths: ['/gh', '/gh/*'],
    renderer: 'worker',
    sitemap: false,
    llms: false,
    search: false,
    deadLinks: 'check',
  },
] as const satisfies readonly Surface[];
