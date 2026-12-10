import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { TestContext } from 'node:test';

// The emitted router, as a consumer loads it: build:js writes dist before this suite runs.
type Router = typeof import('../src/router.ts');

const load = async (): Promise<Router> =>
  // SAFETY: dist/router.js is compiled from src/router.ts
  (await import(new URL('../dist/router.js', import.meta.url).href)) as Router;

// oxlint-disable-next-line anti-slop/no-unknown-parameters -- reportError takes any failure
type ReportError = (error: unknown) => void;

const withReportError = (t: TestContext, report: ReportError | undefined) => {
  // SAFETY: reportError is a host global the ES2022 lib doesn't declare.
  const host = globalThis as { reportError?: ReportError };
  const previous = host.reportError;

  t.after(() => {
    if (previous) host.reportError = previous;
    else delete host.reportError;
  });

  if (report) host.reportError = report;
  else delete host.reportError;
};

// The default error handler logs, as core's does.
describe('the default error handler in the emit', () => {
  const failure = new Error('boom');

  const handle = async () => {
    const { UIRouter } = await load();

    new UIRouter().stateService.defaultErrorHandler()(failure);
  };

  it('logs in one console.error call', async (t) => {
    withReportError(t, undefined);
    const error = t.mock.method(console, 'error', () => undefined);

    await handle();
    assert.equal(error.mock.callCount(), 1);
  });

  // reportError reports an uncaught error: Deno and Bun exit on it, browsers fire `error`.
  it("logs where the host has reportError, and doesn't call it", async (t) => {
    const reported: unknown[] = [];
    withReportError(t, (error) => reported.push(error));
    const error = t.mock.method(console, 'error', () => undefined);

    await handle();
    assert.deepEqual(reported, []);
    assert.equal(error.mock.callCount(), 1);
  });
});
