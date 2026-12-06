import { authenticate, expect, logIn, syncUrl, test } from './fixtures.ts';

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
});
