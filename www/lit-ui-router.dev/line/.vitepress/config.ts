// One package's docs at one release tag, built with this checkout's theme; docs-snapshot.ts runs it.
import { basename, join } from 'node:path';

import { type DefaultTheme, defineConfig } from 'vitepress';
import llmstxt from 'vitepress-plugin-llms';

import { NAV } from '../../catalog/navigation.ts';
import { elementReference } from '../../catalog/references.ts';
import main from '../../.vitepress/config.ts';
import { lineHref, lineItems, onLine } from '../../.vitepress/docs-line.ts';
import {
  lineSidebar,
  readLineBuild,
  siteIn,
} from '../../.vitepress/line-build.ts';
import {
  lineElements,
  lineElementsPlugin,
  lineLinks,
  lineManifestPlugin,
  linePages,
  lineVuePlugin,
} from '../../.vitepress/line-pages.ts';
import {
  type DocsLine,
  exitBase,
  linePackagePage,
} from '../../.vitepress/lines.ts';
import { readmeLinks } from '../../.vitepress/readme-links.ts';
import { referenceLandingPlugin } from '../../.vitepress/reference-landing.ts';
import { renderForSearch } from '../../.vitepress/search-render.ts';
import { stripInlineSvgStyles } from '../../.vitepress/svg-style.ts';
import { VERSION_MENU } from '../../.vitepress/version-menu.ts';
import viteConfig from '../../.vitepress/vite.config.ts';

const { line, checkout, pins } = readLineBuild(process.env);

const { package: name, id } = line;

const srcDir = siteIn(checkout);

const home = linePackagePage(name, id);

const elements = elementReference(name);

const themeConfig = {
  ...main.themeConfig,
  docsLine: line satisfies DocsLine,
  search: {
    provider: 'local' as const,
    options: {
      detailedView: true,
      _render: (src, env, md) =>
        renderForSearch(lineElements(src, srcDir), env, md),
    } satisfies DefaultTheme.LocalSearchOptions,
  },
  logoLink: exitBase(line),
  notFound: {
    link: home,
    linkText: `Go to ${name}`,
    linkLabel: `Go to ${name}`,
  },
  nav: [...lineItems(line, NAV), { component: VERSION_MENU }],
  sidebar: lineItems(line, lineSidebar(line, srcDir)),
};

export default defineConfig({
  ...main,
  srcDir,
  srcExclude: [
    '*.md',
    '!(packages|reference)/**',
    `packages/!(${name}.md)`,
    elements
      ? `reference/!(${basename(elements.source, '.md')}).md`
      : 'reference/*.md',
    `reference/!(${name})/**`,
    // The negation above passes a longer name that starts with this one.
    `reference/${name}?*/**`,
  ],
  cacheDir: '../../.vitepress/cache',
  assetsDir: `reference/${name}/${id}/assets`,
  rewrites: {
    [`packages/${name}.md`]: `${home.slice(1)}.md`,
    [`reference/${name}/:page(.*)`]: `reference/${name}/${id}/:page`,
    ...(elements && {
      [elements.source]: `${lineHref(line, elements.link).slice(1)}.md`,
    }),
  },
  // A line is in no index; the bake checks the links that leave it.
  sitemap: undefined,
  buildEnd: undefined,
  ignoreDeadLinks: [(url: string) => url.startsWith('/') && !onLine(line, url)],
  markdown: {
    config: (md) => {
      stripInlineSvgStyles(md);
      linePages(md, pins);
      lineLinks(md, line);
      readmeLinks(md, {
        root: checkout,
        url: `https://github.com/simshanith/lit-ui-router/blob/${line.tag}`,
      });
    },
  },
  vite: {
    configFile: false,
    // The theme's images; a page's own are the main site's too.
    publicDir: join(import.meta.dirname, '../../public'),
    resolve: viteConfig.resolve,
    build: viteConfig.build,
    plugins: [
      lineVuePlugin(srcDir),
      // Another package's checkout has no manifest built.
      elements && lineManifestPlugin(srcDir),
      lineElementsPlugin(srcDir),
      referenceLandingPlugin(),
      // For its <llm-only> and <llm-exclude> handling: the worker serves a line no Markdown copy to advertise.
      ...llmstxt({
        generateLLMsTxt: false,
        generateLLMsFullTxt: false,
        generateLLMFriendlyDocsForEachPage: false,
      }),
    ],
  },
  themeConfig,
});
