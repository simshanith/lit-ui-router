import { inBrowser, type Theme } from 'vitepress';

import { onLine } from '../../../.vitepress/docs-line.ts';
import type { DocsLine } from '../../../.vitepress/lines.ts';
import SiteTheme from '../../../.vitepress/theme/index.ts';

export default {
  extends: SiteTheme,
  enhanceApp({ router, siteData }) {
    if (!inBrowser) return;

    // SAFETY: the line's config sets docsLine, and VitePress types a resolved theme config as any
    const { docsLine } = siteData.value.themeConfig as { docsLine: DocsLine };

    // This build holds the line's pages alone, so any other page is a request to the server.
    router.onBeforeRouteChange = (to) => {
      const { pathname } = new URL(to, location.origin);

      if (onLine(docsLine, pathname) || pathname === location.pathname)
        return true;

      location.assign(to);

      return false;
    };

    // SAFETY: VitePress's own global, which its types leave out
    const client = window as Window & { __VP_HASH_MAP__?: object };
    let pages: object | undefined;

    // A missing page makes VitePress replace its page map with /hashmap.json, the main site's.
    router.onBeforePageLoad = () => {
      pages ??= client.__VP_HASH_MAP__;
      client.__VP_HASH_MAP__ = pages;
    };
  },
} satisfies Theme;
