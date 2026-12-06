import type { Page } from '@playwright/test';

import {
  authenticate,
  expect,
  firstTransition,
  logIn,
  syncUrl,
  test,
} from './fixtures.ts';

// A travel-folder message addressed to the logged-in user.
const MESSAGE_ID = '5648b50b2bef540ed717bcb6';

const SUBJECT = 'Into two great hostile camps, into its paid wage labourers..';

// messagePermalink is the one urlPattern() state: the server and the client match it with URLPattern.
test.describe('message permalink', () => {
  test.describe('signed in', () => {
    authenticate();

    test('loads the message in the folder that holds it', async ({
      page,
      visit,
    }) => {
      await visit(`/messages/${MESSAGE_ID}`);
      await expect(page).toHaveURL(
        new RegExp(`/mymessages/travel/${MESSAGE_ID}`),
      );
      await expect(page.getByRole('heading', { name: SUBJECT })).toBeVisible();
    });

    test('shows the 404 page for an id no message has', async ({
      page,
      visit,
    }) => {
      await visit('/home');
      await syncUrl(page, '/messages/no-such-message');
      await expect(
        page.getByRole('heading', { name: '404 Page Not Found' }),
      ).toBeVisible();
      await expect(page).toHaveURL(/\/messages\/no-such-message/);
    });
  });

  test('logs a signed-out visitor in, then opens the message', async ({
    page,
    visit,
  }) => {
    await visit(`/messages/${MESSAGE_ID}`);
    await expect(page.getByRole('heading', { name: 'Log In' })).toBeVisible();
    await logIn(page);
    await expect(page).toHaveURL(
      new RegExp(`/mymessages/travel/${MESSAGE_ID}`),
    );
    await expect(page.getByRole('heading', { name: SUBJECT })).toBeVisible();
  });

  // The app imports urlpattern-polyfill only when the browser lacks URLPattern.
  test('fetches no polyfill where URLPattern is native', async ({
    page,
    visit,
  }) => {
    const polyfill = polyfillRequests(page);

    await visit('/home');
    await firstTransition(page);
    expect(polyfill).toEqual([]);
  });

  test.describe('without a global URLPattern', () => {
    let polyfill: string[] = [];

    // Before authenticate(): its login visit can be the load that fetches the polyfill, since hash-mode visits share one document.
    test.beforeEach(async ({ page }) => {
      polyfill = polyfillRequests(page);
      await page.addInitScript(() => {
        // SAFETY: deleting the WebIDL global is what an engine without URLPattern looks like to the app
        delete (globalThis as { URLPattern?: unknown }).URLPattern;
      });
    });

    authenticate();

    test('loads the polyfill and opens the message', async ({
      page,
      visit,
    }) => {
      await visit(`/messages/${MESSAGE_ID}`);
      await expect(page).toHaveURL(
        new RegExp(`/mymessages/travel/${MESSAGE_ID}`),
      );
      await expect(page.getByRole('heading', { name: SUBJECT })).toBeVisible();
      expect(polyfill).not.toEqual([]);
    });

    test('serves an ordinary route', async ({ page, visit }) => {
      await visit('/contacts');
      await expect(
        page.getByRole('heading', { name: 'Select a contact' }),
      ).toBeVisible();
    });
  });
});

/** Collects the urlpattern-polyfill module requests the page makes from here on. */
function polyfillRequests(page: Page): string[] {
  const urls: string[] = [];

  page.on('request', (request) => {
    if (request.url().includes('urlpattern-polyfill')) urls.push(request.url());
  });

  return urls;
}
