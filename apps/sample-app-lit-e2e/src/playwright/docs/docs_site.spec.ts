import type { Page } from '@playwright/test';

import { expect, test } from './fixtures.ts';

// A browser smoke of the deployed docs site. The worker's HTTP contract
// (statuses, redirects, noindex, shell aliasing, 404-page policy) lives in
// www/lit-ui-router.dev/worker/test/worker.test.ts, run against the worker module itself; the
// two request specs kept here assert built-asset/assets-binding behavior
// that has no lower-level home.

// Vue sets __vue_app__ on #app once it mounts, so waiting on it keeps a click from racing hydration.
const hydrated = (page: Page) =>
  page.waitForFunction(
    () =>
      !!document.querySelector('#app') &&
      '__vue_app__' in document.querySelector('#app')!,
  );

declare global {
  interface Window {
    hydrationProbe?: boolean;
    embedMarker?: number;
  }
}

const embed = (page: Page, name: string) =>
  page.getByRole('dialog', { name, exact: true });

// An iframe has no role; its embed dialog is the named handle.
const embedFrame = (page: Page, name: string) =>
  embed(page, name).locator('iframe');

const embedMarker = (page: Page) =>
  embedFrame(page, 'Hello World example').evaluate(
    (frame: HTMLIFrameElement) => frame.contentWindow?.embedMarker,
  );

const solarSystemLink = (page: Page, name: string) =>
  page.getByRole('link', { name });

const backToSolarSystem = (page: Page) =>
  // exact: the duplicate top link, phone-only (display: none here), leads with a chevron
  page.getByRole('link', { name: 'Back to the solar system', exact: true });

// The trail list carries no name, and the planet list beside it is a list too.
const trailStops = (page: Page) => page.locator('.path').getByRole('listitem');

const crumb = (page: Page) =>
  page.getByRole('paragraph').filter({ hasText: /of \d+ visited/ });

test.describe('docs site', () => {
  test('renders the home page', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveTitle(/Lit UI Router/);
    await expect(
      page.getByRole('navigation', { name: 'Main Navigation' }),
    ).toBeVisible();
    // the VitePress mount point has no role
    await expect(page.locator('#app')).not.toBeEmpty();
  });

  test('navigates without a full page load', async ({ page }) => {
    await page.goto('/tutorial/helloworld');
    await hydrated(page);
    await page.evaluate(() => {
      window.hydrationProbe = true;
    });
    await page
      .getByRole('navigation', { name: 'Main Navigation' })
      .getByRole('link', { name: 'Guides', exact: true })
      .click();
    await expect(page).toHaveURL((url) => url.pathname === '/guides/');
    // A full reload drops the probe; surviving it proves the client router
    // took the navigation, so the page hydrated.
    expect(await page.evaluate(() => window.hydrationProbe)).toBe(true);
  });

  test('shows the custom elements viewer inside the lit-ui-router reference', async ({
    page,
  }) => {
    await page.goto('/reference/lit-ui-router/elements');
    const main = page.getByRole('main');

    // The static list is in the served HTML; the viewer upgrades after its definition loads.
    await expect(
      main.getByRole('link', { name: 'UiView', exact: true }),
    ).toHaveAttribute('href', '/reference/lit-ui-router/components/UiView');

    const viewer = main.locator('api-docs');

    await expect(viewer.getByRole('tab', { name: 'Properties' })).toBeVisible();
    // <ui-view>, shown first, has no public method, and the viewer hides an empty section's tab.
    await expect(
      viewer.getByRole('tab', { name: 'Methods', includeHidden: true }),
    ).toBeHidden();
    await viewer
      .getByRole('combobox', { name: 'Custom element' })
      .selectOption('ui-router');
    await expect(viewer.getByRole('tab', { name: 'Methods' })).toBeVisible();
  });

  test('renders the generated api reference', async ({ page }) => {
    await page.goto('/reference/');
    await expect(page).toHaveTitle(/^API \| /);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    // A typedoc-authored page must list real exports; an empty or stale
    // generation would render the shell without them.
    await page.goto('/reference/lit-ui-router/');
    // Scoped to main: the sidebar also links UIRouterLit.
    const main = page.getByRole('main');

    await expect(
      main.getByRole('link', { name: 'lit-ui-router package', exact: true }),
    ).toHaveAttribute('href', '/packages/lit-ui-router');
    await expect(
      main.getByRole('heading', { level: 2, name: 'Start here' }),
    ).toBeVisible();

    // Once under Start here, once under its category.
    const exports = main.getByRole('link', {
      name: 'UIRouterLit',
      exact: true,
    });

    await expect(exports).toHaveCount(2);

    for (const link of await exports.all()) await expect(link).toBeVisible();
  });

  test('mounts the ExampleEmbed theme component', async ({ page }) => {
    await page.goto('/tutorial/helloworld');
    await expect(embedFrame(page, 'Hello World example')).toHaveAttribute(
      'src',
      '/examples/helloworld/',
    );
    // The iframe, the restart button and its icon are server-rendered; they
    // are still there once Vue has mounted.
    await hydrated(page);

    const restart = embed(page, 'Hello World example').getByRole('button', {
      name: 'Restart',
    });

    // the icon is aria-hidden, so only its class finds it; visible means its CSS shipped
    await expect(restart.locator('.vpi-lucide-rotate-cw')).toBeVisible();
  });

  test('expands an ExampleEmbed in place without reloading its iframe', async ({
    page,
  }) => {
    await page.goto('/tutorial/helloworld');
    await hydrated(page);

    const dialog = embed(page, 'Hello World example');
    const frame = embedFrame(page, 'Hello World example');

    // A marker set in the loaded example survives only if the frame never reloads.
    await frame.scrollIntoViewIfNeeded();
    await expect
      .poll(() =>
        frame.evaluate((el: HTMLIFrameElement) => [
          el.contentDocument?.readyState,
          el.contentWindow?.location.pathname.startsWith('/examples/'),
        ]),
      )
      .toEqual(['complete', true]);
    await frame.evaluate((el: HTMLIFrameElement) => {
      el.contentWindow!.embedMarker = 42;
    });

    await dialog.getByRole('button', { name: 'Expand' }).click();
    await expect
      .poll(() => dialog.evaluate((el) => el.matches(':modal')))
      .toBe(true);
    expect(await embedMarker(page)).toBe(42);

    await dialog.getByRole('button', { name: 'Close' }).click();
    await expect(dialog).not.toHaveAttribute('open');
    expect(await embedMarker(page)).toBe(42);
  });

  test('serves the embedded example apps same-origin', async ({ request }) => {
    // Built-asset coverage, not worker logic: only embed-unique content
    // proves the asset deployed, not a fallback.
    const response = await request.get('/examples/helloworld/');

    expect(await response.text()).toContain(
      'Hello World - lit-ui-router Tutorial',
    );
  });

  test('replaces the history entry as the features tour moves, opened on its own', async ({
    page,
  }) => {
    await page.goto('/tutorial/helloworld');
    // The empty hash redirects to the first card in place: Back leaves the example.
    await page.goto('/examples/features-tour/');

    const card = page.getByRole('article');

    await expect(card.getByRole('heading', { name: 'States' })).toBeVisible();
    await expect(page).toHaveURL('/examples/features-tour/#/states');

    const entries = await page.evaluate(() => history.length);

    await page.getByRole('link', { name: 'Next card' }).click();
    await expect(card.getByRole('heading', { name: 'Views' })).toBeVisible();
    await expect(page).toHaveURL('/examples/features-tour/#/views');
    expect(await page.evaluate(() => history.length)).toBe(entries);

    await page.goBack();
    await expect(page).toHaveURL('/tutorial/helloworld');
  });

  test('mounts the MobX solar system example on the bindings page', async ({
    page,
  }) => {
    await page.goto('/packages/lit-ui-router-mobx');
    // an iframe has no role, and its src is the claim under test
    await expect(
      page.locator('iframe[src="/examples/hellosolarsystem-mobx/"]'),
    ).toBeAttached();
  });

  test('records every stop and derives the visited set from that history', async ({
    page,
  }) => {
    // The trail is written by a plain MobX reaction on the bindings' own
    // RouterStore — no component involved — and `visited` is a computed over
    // it, so revisiting the list does not inflate the count.
    await page.goto('/examples/hellosolarsystem-mobx/');
    await expect(trailStops(page)).toHaveCount(1);

    await solarSystemLink(page, 'Mars').click();
    await backToSolarSystem(page).click();
    await solarSystemLink(page, 'Venus').click();

    await expect(trailStops(page)).toHaveCount(4);
    await expect(crumb(page)).toContainText('2 of 10 visited');
    // the tab title is driven by a reaction with no host to re-render
    await expect(page).toHaveTitle(/Venus/);
  });

  test('redirects a numbered planet url to its slug', async ({ page }) => {
    await page.goto('/examples/hellosolarsystem-mobx/#/planets/4');
    await expect(page).toHaveURL(/#\/planets\/earth$/);
    await expect(
      page.getByRole('heading', { name: 'Earth', exact: true }),
    ).toBeVisible();
    await expect(crumb(page)).toContainText('1 of 10 visited');
  });

  test('rejects a non-integer planet id rather than rounding it', async ({
    page,
  }) => {
    // parseInt('4x') is 4. The strict match keeps Earth out of the detail
    // view, the breadcrumb and the visited set alike.
    await page.goto('/examples/hellosolarsystem-mobx/#/planets/4x');
    await expect(page.getByText('Body not found')).toBeVisible();
    await expect(crumb(page)).toContainText('0 of 10 visited');
    await expect(crumb(page).getByRole('strong')).toHaveCount(0);
  });

  test('drives the MobX example: reactions keep the un-routed shell in sync', async ({
    page,
  }) => {
    // The embed is same-origin, so the spec drives the example itself. Unlike
    // the sample apps, its components keep their own shadow roots, which
    // Playwright locators pierce.
    await page.goto('/examples/hellosolarsystem-mobx/');
    await expect(crumb(page)).toContainText('0 of 10 visited');
    await solarSystemLink(page, 'Mars').click();
    // <app-root> is outside every <ui-view>, so a transition never re-creates
    // it: the breadcrumb and the counter can only come from the reactions.
    // 'planet' is not a child of 'planets', so the nav stays lit only because
    // the route controller says so.
    await expect(
      page
        .getByRole('navigation', { name: 'Hello Solar System (MobX)' })
        .getByRole('link', { name: 'Planets' }),
    ).toHaveAttribute('data-detail');
    await expect(crumb(page).getByRole('strong')).toHaveText('Mars');
    await backToSolarSystem(page).click();
    await expect(crumb(page)).toContainText('1 of 10 visited');
    // the link, not the trail's <li>, which also lists 'Mars'
    await expect(solarSystemLink(page, 'Mars')).toContainText('visited');
  });

  test('serves a real 404 for unknown urls', async ({ request }) => {
    // Assets-binding behavior (not_found_handling: "404-page"), not worker
    // logic: the worker never runs for paths outside the mounts.
    const response = await request.get('/definitely-missing');

    expect(response.status()).toBe(404);
    // The title proves the vitepress 404 page rendered, not a null body.
    expect(await response.text()).toContain(
      '<title>404 | Lit UI Router</title>',
    );
  });

  test('renders real routes client-side under every aliased exhibit', async ({
    page,
  }) => {
    // Each aliased exhibit serves the one base-agnostic vanilla shell, whose
    // client derives its base from location.pathname at boot and renders the
    // real route — where the shared /app shell used to resolve every foreign
    // prefix to the in-app 404 (e.g. "No state matched the URL
    // /simulated-routing/welcome").
    for (const mount of [
      '/not-found-spa',
      '/simulated-routing',
      '/not-found-naive',
    ]) {
      await page.goto(`${mount}/welcome`);
      await expect(page.getByText('Welcome to the sample app!')).toBeVisible();
      await expect(page).toHaveURL(
        (url) => url.pathname === `${mount}/welcome`,
      );
    }
  });

  test('shows the soft-404: the client renders its 404 view on a naive miss', async ({
    page,
  }) => {
    // The naive rung's whole lesson: the server answers 200 for a path that
    // does not exist (pinned in the worker's node tests), yet the client —
    // correctly based at /not-found-naive/ — resolves it to the in-app 404
    // view. Server and client disagree; that gap IS the anti-pattern.
    await page.goto('/not-found-naive/definitely-not-a-route');
    await expect(
      page.getByRole('heading', { name: '404 Page Not Found' }),
    ).toBeVisible();
  });

  test('boots the in-app 404 state on a direct miss under the shell-404 exhibit', async ({
    page,
  }) => {
    await page.goto('/not-found-spa/definitely-not-a-route');
    await expect(
      page.getByRole('heading', { name: '404 Page Not Found' }),
    ).toBeVisible();
    // The unmatched url stays in the address bar (the 404 state is url-less).
    await expect(page).toHaveURL(
      (url) => url.pathname === '/not-found-spa/definitely-not-a-route',
    );
  });
});

test.describe('site footer', () => {
  const footer = (page: Page) => page.getByRole('contentinfo');

  const footerNav = (page: Page) =>
    footer(page).getByRole('navigation', { name: 'Footer' });

  test('expands on the home page, with its links in named groups', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(footer(page)).toHaveCount(1);
    await expect(footer(page)).toHaveAttribute('data-mode', 'expanded');

    for (const [group, links] of [
      ['Project', ['Releases', 'Sample App', 'Atlas', 'Issues']],
      ['Resources', ['npm', 'How this site runs', 'llms.txt']],
    ] as const) {
      await expect(
        footerNav(page).getByRole('list', { name: group }).getByRole('link'),
      ).toHaveText([...links]);
    }
  });

  for (const [name, path] of [
    ['a guide', '/guides/route-guards'],
    ['an API reference page', '/reference/lit-ui-router/'],
    ['the 404 page', '/definitely-missing'],
  ] as const) {
    test(`is the compact bar on ${name}`, async ({ page }) => {
      await page.goto(path);
      // The 404 page renders on the client.
      await expect(footer(page)).toHaveCount(1);
      await expect(footer(page)).toHaveAttribute('data-mode', 'compact');
      await expect(footerNav(page).getByRole('link')).toHaveText([
        'Releases',
        'Issues',
        'npm',
        'How this site runs',
        'llms.txt',
      ]);
    });
  }

  for (const [name, path] of [
    ['a guide', '/guides/route-guards'],
    ['the 404 page', '/definitely-missing'],
  ] as const) {
    test(`links its mark and name home on ${name}`, async ({ page }) => {
      await page.goto(path);

      const brand = footer(page).getByRole('link', { name: 'Lit UI Router' });

      await expect(brand).toHaveCount(1);
      await expect(brand).toHaveAttribute('href', '/');
      await brand.click();
      await expect(page).toHaveURL((url) => url.pathname === '/');
      // The home page's footer names the site without linking to itself.
      await expect(footer(page)).toHaveAttribute('data-mode', 'expanded');
      await expect(footer(page).getByText('Lit UI Router')).toBeVisible();
      await expect(
        footer(page).getByRole('link', { name: 'Lit UI Router' }),
      ).toHaveCount(0);
    });
  }

  test('leaves the pager its navigation, without a second contentinfo landmark', async ({
    page,
  }) => {
    await page.goto('/guides/route-guards');
    await expect(
      page.getByRole('navigation', { name: 'Pager' }).getByRole('link'),
    ).toHaveCount(2);
    await expect(footer(page)).toHaveCount(1);
  });

  test('links paths the site serves', async ({ page, request }) => {
    await page.goto('/');

    const paths = await footer(page)
      .getByRole('link')
      .evaluateAll((links: HTMLAnchorElement[]) =>
        links.flatMap((link) =>
          link.origin === location.origin ? [link.pathname] : [],
        ),
      );

    expect(paths).toEqual(['/releases/', '/sample-app', '/site/', '/llms.txt']);

    // The release pages read a ledger this server lacks; the site's footer test holds their route.
    for (const path of paths.filter((path) => path !== '/releases/'))
      expect((await request.get(path)).status(), path).toBe(200);
  });

  // The worker renders the release pages' footer from the same data; with no ledger here the page answers 503, footer included.
  test('reads the same on a release page as on a docs page', async ({
    page,
  }) => {
    const read = async (path: string) => {
      await page.goto(path);
      await expect(footer(page)).toHaveCount(1);

      return {
        links: await footer(page)
          .getByRole('link')
          .evaluateAll((links: HTMLAnchorElement[]) =>
            links.map((link) => [
              link.textContent?.trim(),
              link.getAttribute('href'),
              link.target,
              link.rel,
            ]),
          ),
        copy: await footer(page)
          .locator('p')
          .evaluateAll((lines) =>
            lines.map((line) => line.textContent?.replace(/\s+/g, ' ').trim()),
          ),
      };
    };

    const docs = await read('/guides/route-guards');

    // The mark and name, one link home.
    expect(docs.links[0]).toEqual(['Lit UI Router', '/', '', '']);

    // VitePress's router needs the target the worker's pages have no use for.
    expect(await read('/releases/')).toEqual({
      ...docs,
      links: docs.links.map(([text, href, target, rel]) => [
        text,
        href,
        target === '_self' ? '' : target,
        rel,
      ]),
    });
  });

  test('takes a full navigation to the release pages', async ({ page }) => {
    await page.goto('/guides/');
    await hydrated(page);
    await page.evaluate(() => {
      window.hydrationProbe = true;
    });
    await footerNav(page).getByRole('link', { name: 'Releases' }).click();
    await expect(page).toHaveURL((url) => url.pathname === '/releases/');
    expect(await page.evaluate(() => window.hydrationProbe)).toBeUndefined();
  });
});

test.describe('/full-stack-app (the auth-tier exhibit)', () => {
  test('answers a protected deep link at 403 signed out and 200 after sign-in', async ({
    page,
  }) => {
    const signedOut = await page.goto('/full-stack-app/contacts');

    expect(signedOut?.status()).toBe(403);
    // The client's own requiresAuth hook shows login in place, at the requested url.
    await expect(page.getByRole('heading', { name: 'Log In' })).toBeVisible();
    await expect(page).toHaveURL(
      (url) => url.pathname === '/full-stack-app/contacts',
    );

    await page.getByLabel('Username').selectOption('myself@angular.dev');
    await page.getByRole('button', { name: 'Log in' }).click();
    await expect(
      page.getByRole('heading', { name: 'Select a contact' }),
    ).toBeVisible();

    const signedIn = await page.reload();

    expect(signedIn?.status()).toBe(200);
    await expect(
      page.getByRole('heading', { name: 'Select a contact' }),
    ).toBeVisible();

    // Signing out clears the cookie, so the server stops vouching for the url.
    await page.getByRole('button', { name: 'myself@angular.dev' }).click();
    await page.getByRole('button', { name: 'Log Out' }).click();
    await expect(
      page.getByRole('button', { name: 'myself@angular.dev' }),
    ).toBeHidden();

    const afterLogout = await page.goto('/full-stack-app/contacts');

    expect(afterLogout?.status()).toBe(403);
  });

  test('signs the client out when the cookie is gone at boot', async ({
    page,
    context,
  }) => {
    await page.goto('/full-stack-app/login');
    await page.getByLabel('Username').selectOption('myself@angular.dev');
    await page.getByRole('button', { name: 'Log in' }).click();
    await expect(
      page.getByRole('button', { name: 'myself@angular.dev' }),
    ).toBeVisible();

    // sessionStorage still holds the sign-in; only the server's view of it goes.
    await context.clearCookies();
    const denied = await page.goto('/full-stack-app/prefs');

    expect(denied?.status()).toBe(403);
    await expect(page.getByRole('heading', { name: 'Log In' })).toBeVisible();
    expect(await context.cookies()).toEqual([]);
  });

  test('keeps the first tab signed in when a second tab opens', async ({
    page,
    context,
  }) => {
    await page.goto('/full-stack-app/login');
    await page.getByLabel('Username').selectOption('myself@angular.dev');
    await page.getByRole('button', { name: 'Log in' }).click();
    await expect(
      page.getByRole('button', { name: 'myself@angular.dev' }),
    ).toBeVisible();

    // The second tab shares the cookie but has its own, empty sessionStorage.
    const second = await context.newPage();
    await second.goto('/full-stack-app/welcome');
    await expect(
      second.getByRole('heading', { name: 'UI-Router Sample App' }),
    ).toBeVisible();
    await expect(
      second.getByRole('button', { name: 'myself@angular.dev' }),
    ).toBeHidden();

    const reloaded = await page.goto('/full-stack-app/prefs');

    expect(reloaded?.status()).toBe(200);
    await expect(
      page.getByRole('button', { name: 'myself@angular.dev' }),
    ).toBeVisible();
  });

  test('keeps its sign-in apart from the other mounts', async ({ page }) => {
    const user = page.getByRole('button', { name: 'myself@angular.dev' });

    const welcome = page.getByRole('heading', { name: 'UI-Router Sample App' });

    const signIn = async (mount: string) => {
      await page.goto(`${mount}/login`);
      await page.getByLabel('Username').selectOption('myself@angular.dev');
      await page.getByRole('button', { name: 'Log in' }).click();
      await expect(user).toBeVisible();
    };

    await signIn('/app');

    // The exhibit boots signed out, and leaves /app's sign-in alone.
    await page.goto('/full-stack-app/welcome');
    await expect(welcome).toBeVisible();
    await expect(user).toBeHidden();
    await page.goto('/app/welcome');
    await expect(user).toBeVisible();

    // Signing out of /app leaves the exhibit signed in, on the server and in the client.
    await signIn('/full-stack-app');
    await page.goto('/app/welcome');
    await user.click();
    await page.getByRole('button', { name: 'Log Out' }).click();
    await expect(user).toBeHidden();

    const exhibit = await page.goto('/full-stack-app/contacts');

    expect(exhibit?.status()).toBe(200);
    await expect(
      page.getByRole('heading', { name: 'Select a contact' }),
    ).toBeVisible();
  });

  test('does not sign the other mounts in', async ({ page }) => {
    await page.goto('/full-stack-app/login');
    await page.getByLabel('Username').selectOption('myself@angular.dev');
    await page.getByRole('button', { name: 'Log in' }).click();
    await expect(
      page.getByRole('button', { name: 'myself@angular.dev' }),
    ).toBeVisible();

    await page.goto('/app/welcome');
    await expect(
      page.getByRole('heading', { name: 'UI-Router Sample App' }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'myself@angular.dev' }),
    ).toBeHidden();
  });
});
