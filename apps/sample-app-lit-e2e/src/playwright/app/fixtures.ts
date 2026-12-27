import {
  test as base,
  expect,
  type Page,
  type Response,
} from '@playwright/test';

export { expect };

/** The suite-wide location plugin a project seeds; empty runs the app's own resolution. */
export type LocationPlugin = '' | 'hash' | 'pushState';

/** A feature an app can leave out; a spec that needs one carries it as a tag. */
export type AppFeature = '@dsr' | '@sticky-states';

export type Visit = (
  path: string,
  features?: Record<string, string>,
) => Promise<Response | null>;

interface UIRouterElement extends HTMLElement {
  uiRouter?: {
    urlService: { url: (newUrl: string, replace?: boolean) => void };
    globals: { current: { name?: string } };
  };
}

export const test = base.extend<{
  locationPlugin: LocationPlugin;
  omits: Partial<Record<AppFeature, string>>;
  skipOmitted: void;
  visit: Visit;
  visitRoot: (features?: Record<string, string>) => Promise<Response | null>;
}>({
  locationPlugin: ['', { option: true }],

  // A project's app leaves these out, each with its reason; a spec tagged with one skips, never runs.
  omits: [{}, { option: true }],

  skipOmitted: [
    async ({ omits }, use, testInfo) => {
      const reasons = Object.entries(omits)
        .filter(([feature]) => testInfo.tags.includes(feature))
        .map(([feature, reason]) => `${feature}: ${reason}`);

      testInfo.skip(reasons.length > 0, reasons.join('; '));
      await use();
    },
    { auto: true },
  ],

  // hash routing never rewrites location.search, so a query param would pin the flag as URL-overridden
  page: async ({ page, locationPlugin }, use) => {
    const { OTLP_TRACES_ENDPOINT: endpoint, OTLP_TRACES_HEADERS: headers } =
      process.env;

    // The app's telemetry reads __OTLP_TRACES__ before its build variables; see sample-app-shared's README.
    if (endpoint && headers) {
      await page.addInitScript(
        (otlp) => Object.assign(globalThis, { __OTLP_TRACES__: otlp }),
        { endpoint, headers },
      );
    }

    if (locationPlugin) {
      await page.addInitScript((plugin) => {
        // SAFETY: the app's featureFlags.save writes this key as JSON of the flags
        const flags = JSON.parse(
          sessionStorage.getItem('featureFlags') ?? '{}',
        ) as Record<string, string>;

        flags['location-plugin'] = plugin;
        sessionStorage.setItem('featureFlags', JSON.stringify(flags));
      }, locationPlugin);
    }

    await use(page);

    // Closing a context hides no page, so the spans still batched go out here, capped so a dead receiver ends the test.
    if (endpoint && headers && !page.isClosed()) {
      await page
        .evaluate(() =>
          Promise.race([
            // SAFETY: the app sets flush on the object the init script above assigned
            (
              globalThis as {
                __OTLP_TRACES__?: { flush?: () => Promise<void> };
              }
            ).__OTLP_TRACES__?.flush?.(),
            new Promise((resolve) => setTimeout(resolve, 3000)),
          ]),
        )
        .catch(() => undefined);
    }
  },

  // Hash-mode visits target the bare mount, which serves the shell with no redirect, so consecutive visits differ only by hash.
  visit: async ({ page, locationPlugin, baseURL }, use) => {
    const root = (baseURL ?? '').replace(/\/+$/, '');

    await use((path, features = {}) => {
      const query = featureQuery(features);

      const isHashMode =
        (features['location-plugin'] || locationPlugin) === 'hash';

      const search = query ? `?${query}` : '';

      return page.goto(
        isHashMode ? `${root}${search}#${path}` : `${root}${path}${search}`,
      );
    });
  },

  // the app root with no trailing slash (`/app`, not `/app/`): the entry the docs site links to
  visitRoot: async ({ page, baseURL }, use) => {
    const root = (baseURL ?? '').replace(/\/+$/, '');

    await use((features = {}) => {
      const query = featureQuery(features);

      return page.goto(query ? `${root}?${query}` : root);
    });
  },
});

function featureQuery(features: Record<string, string>): string {
  const params = new URLSearchParams();

  for (const [key, value] of Object.entries(features)) {
    params.set(`feature-${key}`, value);
  }

  return params.toString();
}

export const EMAIL_ADDRESS = 'myself@angular.dev';

export const readAppConfig = (page: Page) =>
  page.evaluate(() => sessionStorage.getItem('appConfig'));

export const logIn = async (page: Page) => {
  await page.getByLabel('Username').selectOption(EMAIL_ADDRESS);
  await page.getByRole('button', { name: 'Log in' }).click();
};

/** Logs in once per worker, then seeds that appConfig before the app boots in every later test. */
export const authenticate = (): void => {
  let appConfig: string | null = null;

  test.beforeEach(async ({ page, visit }) => {
    if (appConfig !== null) {
      await page.addInitScript((value) => {
        sessionStorage.setItem('appConfig', value);
      }, appConfig);

      return;
    }

    await visit('/login');
    await logIn(page);
    await expect(page).toHaveURL(/\/home/);

    appConfig = await readAppConfig(page);
    expect(appConfig).not.toBeNull();
  });
};

/** Resolves once the app's first transition has landed; a page that exports spans starts its router only after the devtools chunks load. */
export const firstTransition = async (page: Page): Promise<void> => {
  await page.waitForFunction(
    () =>
      !!document.querySelector<UIRouterElement>('ui-router')?.uiRouter?.globals
        .current.name,
  );
};

/**
 * Drives a client-side URL change through the running app's router, like an
 * in-app link. Direct loads of unmatched URLs get the static server 404, so
 * the in-router 404 is only reachable this way.
 */
export const syncUrl = async (page: Page, path: string): Promise<void> => {
  await firstTransition(page);
  await page.evaluate((url) => {
    // a push, not url()'s default replace: the hash service's replaceState fires no hashchange
    document
      .querySelector<UIRouterElement>('ui-router')!
      .uiRouter!.urlService.url(url, false);
  }, path);
};

// The backdrop carries no role, and while it exists it swallows clicks.
export const backdrop = (page: Page) => page.locator('#backdrop');
