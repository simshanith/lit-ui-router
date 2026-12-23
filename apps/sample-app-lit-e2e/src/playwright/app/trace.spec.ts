import { expect, test } from './fixtures.ts';

// The enable-trace flag turns on TRANSITION, VIEWCONFIG and UIVIEW: core's
// trace on the core apps, tracePlugin on the runtime app, with the same lines.

const STARTED = /^Transition #\d+-\d+: Started {2}-> "Transition#\d+\( /;

const SUCCEEDED =
  /^Transition #\d+-\d+: <- Success {2}"Transition#\d+\( .* \)", final state: welcome$/;

const VIEW_CONFIG =
  /^VIEWCONFIG: -> Registering \[View#\d+ from 'welcome' state\]: target ui-view: /;

const VIEW_UPDATED =
  /^ui-view: Updating {23}\[ui-view#\d+ lit:.*\] with ViewConfig from context='app\.welcome'$/;

test('logs transitions, view configs and view updates under the trace flag', async ({
  page,
  visitRoot,
}) => {
  const lines: string[] = [];
  let tables = 0;

  page.on('console', (message) => {
    if (message.type() === 'log') lines.push(message.text());
    else if (message.type() === 'table') tables++;
  });

  // Session storage, not a query param: hash routing would keep the param in every url.
  await page.addInitScript(() => {
    // SAFETY: the app's featureFlags.save writes this key as JSON of the flags
    const flags = JSON.parse(
      sessionStorage.getItem('featureFlags') ?? '{}',
    ) as Record<string, string | boolean>;

    flags['enable-trace'] = true;
    sessionStorage.setItem('featureFlags', JSON.stringify(flags));
  });

  await visitRoot();
  await expect(page.getByText('Welcome to the sample app!')).toBeVisible();

  for (const line of [STARTED, SUCCEEDED, VIEW_CONFIG, VIEW_UPDATED])
    await expect.poll(() => lines).toContainEqual(expect.stringMatching(line));

  // Each view sync prints its pairing as a table.
  expect(tables).toBeGreaterThan(0);
});
