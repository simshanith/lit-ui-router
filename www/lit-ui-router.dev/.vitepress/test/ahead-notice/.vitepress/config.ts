// The site's config and theme over a few pages, as if `ui-router-server` had an unreleased breaking change; ahead-notice.test.ts builds it.
import { defineConfig } from 'vitepress';

import main from '../../../config.ts';
import { lineVuePlugin } from '../../../line-pages.ts';
import viteConfig from '../../../vite.config.ts';

// This config replaces the value, so check here that the site's sets one.
if (!Object.hasOwn(main.themeConfig ?? {}, 'aheadLines'))
  throw new Error('.vitepress/config.ts sets no themeConfig.aheadLines');

const themeConfig = {
  ...main.themeConfig,
  sidebar: [],
  aheadLines: { 'ui-router-server': 'v1' },
};

// The folder of pages the test writes.
const PAGES = 'AHEAD_NOTICE_PAGES';

const srcDir = process.env[PAGES] ?? '';

export default defineConfig({
  ...main,
  srcDir,
  cacheDir: '../../../cache',
  rewrites: {},
  sitemap: undefined,
  buildEnd: undefined,
  ignoreDeadLinks: true,
  vite: {
    configFile: false,
    resolve: viteConfig.resolve,
    plugins: [lineVuePlugin(srcDir)],
  },
  themeConfig,
});
