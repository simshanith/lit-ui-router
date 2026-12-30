// One package's docs at one release tag, built with this checkout's theme; docs-snapshot.ts runs it.
import { join } from 'node:path';

import { defineConfig } from 'vitepress';
import llmstxt from 'vitepress-plugin-llms';

import { NAV } from '../../catalog/navigation.ts';
import main from '../../.vitepress/config.ts';
import { lineItems, onLine } from '../../.vitepress/docs-line.ts';
import {
  lineSidebar,
  readLineBuild,
  siteIn,
} from '../../.vitepress/line-build.ts';
import {
  lineLinks,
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
import { stripInlineSvgStyles } from '../../.vitepress/svg-style.ts';
import { VERSION_MENU } from '../../.vitepress/version-menu.ts';
import viteConfig from '../../.vitepress/vite.config.ts';

const { line, checkout, pins } = readLineBuild(process.env);

const { package: name, id } = line;

const srcDir = siteIn(checkout);

const home = linePackagePage(name, id);

const themeConfig = {
  ...main.themeConfig,
  docsLine: line satisfies DocsLine,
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
    'reference/*.md',
    `reference/!(${name})/**`,
  ],
  cacheDir: '../../.vitepress/cache',
  assetsDir: `reference/${name}/${id}/assets`,
  rewrites: {
    [`packages/${name}.md`]: `${home.slice(1)}.md`,
    [`reference/${name}/:page(.*)`]: `reference/${name}/${id}/:page`,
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
