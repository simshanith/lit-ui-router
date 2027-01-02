import { existsSync } from 'node:fs';

import {
  defineConfig,
  HeadConfig,
  type MarkdownRenderer,
  type SiteConfig,
  type UserConfig,
} from 'vitepress';
import { analyticsHead } from './analytics.ts';
import { NAV } from '../catalog/navigation.ts';
import { ELEMENT_REFERENCES } from '../catalog/references.ts';
import { identityHead, SOCIAL_CARD } from './identity.ts';
import { REDIRECTS } from '../catalog/redirects.ts';
import { readmeLinks } from './readme-links.ts';
import { redirectLines, writeRedirects } from './redirects.ts';
import { renderForSearch } from './search-render.ts';
import { SITE_SIDEBAR } from './sidebar.ts';
import { writeSitemapIndex } from './sitemap.ts';
import { aheadLines } from './lines.ts';
import { copyProblems } from './markdown-copies.ts';
import { packageManifests } from './package-index.ts';
import { deadLinkIgnores, surfaceOf } from './surfaces.ts';
import { stripInlineSvgStyles } from './svg-style.ts';
import {
  canonicalProblems,
  indexProblems,
  manifestPath,
  readSnapshotManifest,
} from './snapshot.ts';
import { BUNDLED_MANIFEST, SITE_ORIGIN } from './versions.ts';
import { versionMenuPlugin } from './version-menu.ts';
import { snapshotLines } from '../worker/snapshot.ts';

const baseUrl = SITE_ORIGIN;

const GOOGLE_ANALYTICS_TRACKING_ID =
  process.env.VITE_GOOGLE_ANALYTICS_TRACKING_ID;

if (!GOOGLE_ANALYTICS_TRACKING_ID) {
  console.warn('GOOGLE_ANALYTICS_TRACKING_ID missing');
} else {
  console.info(`GOOGLE_ANALYTICS_TRACKING_ID=${GOOGLE_ANALYTICS_TRACKING_ID}`);
}

const config = {
  outDir: 'dist',
  title: 'Lit UI Router',
  description:
    "State-based routing for Lit web components, built on UI-Router's core.",
  cleanUrls: true,
  rewrites: Object.fromEntries(
    Object.values(ELEMENT_REFERENCES).map(({ source, link }) => [
      source,
      `${link.slice(1)}.md`,
    ]),
  ),
  // After the sitemap and the llms copies, so the check sees every emitted file.
  buildEnd: async ({ outDir, site, pages, rewrites }: SiteConfig) => {
    await writeSitemapIndex(outDir, baseUrl);

    const problems = [
      // A build under a version's base lists its own pages.
      ...(site.base === '/'
        ? await indexProblems(BUNDLED_MANIFEST, outDir)
        : []),
      ...copyProblems(
        pages.map((page) => rewrites.map[page] ?? page),
        outDir,
      ),
      // Each frozen snapshot's canonical links name main-site paths: a later move owes a redirect.
      ...snapshotLines(BUNDLED_MANIFEST).flatMap(({ id }) =>
        // A line's first bake reads this build before its manifest exists; the snapshot test requires one for each listed version and line.
        !existsSync(manifestPath(id))
          ? []
          : canonicalProblems(
              readSnapshotManifest(id),
              outDir,
              redirectLines(REDIRECTS),
            ),
      ),
    ];

    if (problems.length > 0) throw new Error(problems.join('\n'));
    await writeRedirects(outDir);
  },
  sitemap: {
    hostname: baseUrl,
    transformItems: (items) =>
      items.filter(({ url }) => surfaceOf(`/${url}`).sitemap),
  } satisfies UserConfig['sitemap'],
  ignoreDeadLinks: deadLinkIgnores(),
  // ignoreDeadLinks: true,
  markdown: {
    config: (md: MarkdownRenderer) => {
      stripInlineSvgStyles(md);
      readmeLinks(md);
    },
  },
  vite: {
    configFile: './.vitepress/vite.config.ts',
    // Sets themeConfig.nav, which waits for the build's base.
    plugins: [versionMenuPlugin(NAV, process.env)],
  },
  themeConfig: {
    logo: '/images/lit-ui-router.svg',
    search: {
      // `config` is an un-annotated literal, so without `as const` the provider
      // widens to `string` and the discriminated union rejects it at defineConfig.
      provider: 'local' as const,
      options: {
        // API pages are reference tables; the excerpt is what makes a hit
        // readable, so show it rather than the heading alone.
        detailedView: true,
        _render: renderForSearch,
      },
    },
    aheadLines: aheadLines(
      BUNDLED_MANIFEST,
      Object.fromEntries(
        [...packageManifests()].map(([name, { version }]) => [name, version]),
      ),
    ),
    // A link's accessible name must contain its visible text (WCAG 2.5.3).
    notFound: { linkLabel: 'Take me home' },
    sidebar: SITE_SIDEBAR,
    socialLinks: [
      { icon: 'github', link: 'https://github.com/simshanith/lit-ui-router' },
    ],
  },
  // Empty without the measurement id — see .vitepress/analytics.ts.
  head: [
    ...identityHead,
    ...analyticsHead(GOOGLE_ANALYTICS_TRACKING_ID),
  ] satisfies HeadConfig[],
};

export default defineConfig({
  ...config,
  transformHead({ pageData }) {
    const head: HeadConfig[] = [];
    const imageUrl = `${baseUrl}${SOCIAL_CARD.path}`;
    const twitterCreator = '@simloovoo';
    const twitterCard = 'summary_large_image';
    const ogType = 'website';

    let title: string;
    let description: string;
    let pageUrl: string;

    if (pageData.relativePath === 'index.md') {
      title = config.title;
      description = config.description;
      pageUrl = baseUrl;
    } else {
      // SAFETY: frontmatter is Record<string, any>; title and description are strings when set
      title =
        (pageData.frontmatter.title as string | undefined) || pageData.title;
      title = title ? `${config.title} - ${title}` : config.title;

      // SAFETY: as for the frontmatter title
      description =
        (pageData.frontmatter.description as string | undefined) ||
        pageData.description ||
        config.description;

      const pagePath = pageData.relativePath
        .replace(/^\.\//, '')
        .replace(/\/index\.md$/, '/')
        .replace(/\.md$/, '');

      pageUrl = `${baseUrl}/${pagePath}`;
    }

    head.push(
      ['meta', { property: 'og:title', content: title }],
      ['meta', { property: 'og:description', content: description }],
      ['meta', { property: 'og:image', content: imageUrl }],
      [
        'meta',
        { property: 'og:image:width', content: String(SOCIAL_CARD.width) },
      ],
      [
        'meta',
        { property: 'og:image:height', content: String(SOCIAL_CARD.height) },
      ],
      ['meta', { property: 'og:image:alt', content: SOCIAL_CARD.alt }],
      ['meta', { property: 'og:url', content: pageUrl }],
      ['meta', { property: 'og:type', content: ogType }],
      ['meta', { property: 'og:site_name', content: config.title }],
      ['meta', { name: 'twitter:card', content: twitterCard }],
      ['meta', { name: 'twitter:creator', content: twitterCreator }],
      ['meta', { name: 'twitter:title', content: title }],
      ['meta', { name: 'twitter:description', content: description }],
      ['meta', { name: 'twitter:image', content: imageUrl }],
      ['meta', { name: 'twitter:image:alt', content: SOCIAL_CARD.alt }],
    );

    return head;
  },
});
