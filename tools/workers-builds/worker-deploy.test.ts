import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import type { Json } from '@tools/bootstrap/types.ts';
import type { CloudflareApi } from '@tools/cloudflare-api/call.ts';

import {
  type Deployment,
  WORKER,
  activeDeployment,
  deployVerdict,
  isCommitSha,
  isCommitShaPrefix,
} from './worker-deploy.core.ts';
import { workerDeployments } from './worker-deploy.ts';

// Expected values live in the fixture so it doubles as documentation of the
// API deployment shape.
type Fixtures = {
  liveCommit: string;
  branchAhead: string;
  result: { deployments: { [key: string]: Json }[] };
  forbidden: Json;
};

// SAFETY: the checked-in fixture file is authored in the Fixtures shape
const fixtures = JSON.parse(
  await readFile(
    join(import.meta.dirname, 'worker-deploy.fixtures.json'),
    'utf8',
  ),
) as Fixtures;

const { liveCommit, branchAhead, forbidden } = fixtures;

/** An API whose fetch answers each request with one envelope, and records it. */
const answering = (result: Json) => {
  const requests: Request[] = [];

  const api: CloudflareApi = {
    token: 'test-token',
    accountId: 'test-account',
    fetch: (input, init) => {
      requests.push(new Request(input, init));

      return Promise.resolve(
        Response.json({ success: true, errors: [], messages: [], result }),
      );
    },
  };

  return { api, requests };
};

const fetched = answering(fixtures.result);

const deployments = await workerDeployments(fetched.api);

/** The active deployment, its message replaced. */
const withMessage = (workersMessage: string | null): Deployment[] => {
  const active = activeDeployment(deployments);
  assert.ok(active);

  return [{ ...active, annotations: { workersMessage } }];
};

describe('workerDeployments', () => {
  it("lists the Worker's deployments with the token", () => {
    assert.deepEqual(
      fetched.requests.map(({ method, url }) => `${method} ${url}`),
      [
        `GET https://api.cloudflare.com/client/v4/accounts/test-account/workers/scripts/${WORKER}/deployments`,
      ],
    );
    assert.equal(
      fetched.requests[0]?.headers.get('authorization'),
      'Bearer test-token',
    );
  });

  it('reads the wire `workers/message` annotation', () => {
    assert.deepEqual(
      deployments.map(({ annotations }) => annotations?.workersMessage),
      ['7c893cda', '8086afee'],
    );
  });

  it('names the path of a field the check cannot read', async () => {
    const { api } = answering({
      deployments: [{ ...fixtures.result.deployments[0], versions: null }],
    });

    await assert.rejects(workerDeployments(api), /deployments\.0\.versions/);
  });

  it('rejects an envelope result that is not a deployments list', async () => {
    const { api } = answering({ items: [] });

    await assert.rejects(workerDeployments(api), /unexpected Worker/);
  });
});

describe('activeDeployment', () => {
  it('picks the newest deployment, whatever the order', () => {
    assert.equal(activeDeployment(deployments)?.id, '4a5b6c7d-live');
    assert.equal(
      activeDeployment([...deployments].reverse())?.id,
      '4a5b6c7d-live',
    );
  });
});

describe('deployVerdict', () => {
  it('is in sync when the head starts with the deployment message', () => {
    const report = deployVerdict(deployments, liveCommit);
    assert.equal(report.ok, true);
    assert.match(report.text, /deployment message: "7c893cda"/);
    assert.match(report.text, /version: 1f2e3d4c-live \(100%\)/);
    assert.match(report.text, /✓ production serves the www\/atlas head/);
  });

  it('is in sync on a longer prefix, up to the full sha', () => {
    for (const length of [12, 40]) {
      const report = deployVerdict(
        withMessage(liveCommit.slice(0, length)),
        liveCommit,
      );

      assert.equal(report.ok, true, report.text);
    }
  });

  it('owes a deploy when the head does not start with the deployment message', () => {
    const report = deployVerdict(deployments, branchAhead);
    assert.equal(report.ok, false);
    assert.match(report.text, /does not serve the www\/atlas head/);
    assert.match(report.text, /deployment message: "7c893cda"/);
  });

  it('owes a deploy when the Worker has no deployment', () => {
    const report = deployVerdict([], liveCommit);
    assert.equal(report.ok, false);
    assert.match(report.text, /the Worker has no deployment/);
  });

  it('owes a deploy, and says why, when the active deployment recorded no message', () => {
    const active = activeDeployment(deployments);
    assert.ok(active);

    for (const candidates of [
      withMessage(null),
      withMessage(''),
      [{ ...active, annotations: null }],
    ]) {
      const report = deployVerdict(candidates, liveCommit);
      assert.equal(report.ok, false);
      assert.match(report.text, /deployment message: \(none recorded\)/);
      assert.match(report.text, /records no message, so the commit/);
    }
  });

  it('owes a deploy, and says why, when the active deployment splits traffic', () => {
    const active = activeDeployment(deployments);
    assert.ok(active);

    const [version] = active.versions;
    assert.ok(version);

    for (const versions of [
      [
        { ...version, percentage: 10 },
        { versionId: 'other-version', percentage: 90 },
      ],
      [{ ...version, percentage: 50 }],
      [],
    ]) {
      const report = deployVerdict([{ ...active, versions }], liveCommit);
      assert.equal(report.ok, false);
      assert.match(report.text, /splits traffic across versions/);
    }
  });

  // A prefix under eight characters would match the head too easily.
  it('owes a deploy, and says why, when the message is not a sha prefix', () => {
    for (const message of [
      'Rollback to the last good version',
      liveCommit.slice(0, 7),
      liveCommit.slice(0, 8).toUpperCase(),
      ` ${liveCommit.slice(0, 8)}`,
    ]) {
      const report = deployVerdict(withMessage(message), liveCommit);
      assert.equal(report.ok, false, message);
      assert.match(report.text, /is not a commit sha prefix/);
      assert.ok(report.text.includes(JSON.stringify(message)));
    }
  });
});

describe('isCommitSha', () => {
  it('accepts only a full lowercase sha', () => {
    assert.equal(isCommitSha(liveCommit), true);
    assert.equal(isCommitSha(liveCommit.slice(0, 12)), false);
    assert.equal(isCommitSha(liveCommit.toUpperCase()), false);
  });
});

describe('isCommitShaPrefix', () => {
  it('accepts eight to forty lowercase hex characters', () => {
    assert.equal(isCommitShaPrefix(liveCommit.slice(0, 8)), true);
    assert.equal(isCommitShaPrefix(liveCommit), true);
    assert.equal(isCommitShaPrefix(liveCommit.slice(0, 7)), false);
    assert.equal(isCommitShaPrefix(`${liveCommit}0`), false);
    assert.equal(isCommitShaPrefix('deadbeeg'), false);
  });
});

describe('worker-deploy CLI', () => {
  const script = join(import.meta.dirname, 'worker-deploy.ts');

  // Preloads a fetch stub, so the CLI's exit code is exercised end to end
  // without reaching Cloudflare.
  const runCheck = (
    args: string[],
    response?: { status: number; body: Json },
    env: NodeJS.ProcessEnv = {
      CLOUDFLARE_API_TOKEN: 'test-token',
      CLOUDFLARE_ACCOUNT_ID: 'test-account',
    },
  ) => {
    const stub = response
      ? `globalThis.fetch = async (url) => { if (!String(url).endsWith('/workers/scripts/${WORKER}/deployments')) throw new Error('unexpected ' + url); return new Response(${JSON.stringify(JSON.stringify(response.body))}, { status: ${response.status} }); };`
      : `globalThis.fetch = async () => { throw new Error('fetch failed'); };`;

    const result = spawnSync(
      process.execPath,
      [
        '--import',
        `data:text/javascript,${encodeURIComponent(stub)}`,
        script,
        ...args,
      ],
      {
        encoding: 'utf8',
        // The ambient Cloudflare credentials never reach the stubbed run.
        env: {
          ...process.env,
          CLOUDFLARE_API_TOKEN: undefined,
          CLOUDFLARE_ACCOUNT_ID: undefined,
          ...env,
        },
      },
    );

    return {
      status: result.status,
      output: `${result.stdout}${result.stderr}`,
    };
  };

  const ok = (result: Json) => ({
    status: 200,
    body: { success: true, errors: [], messages: [], result },
  });

  it('exits 0 in sync', () => {
    const { status, output } = runCheck([liveCommit], ok(fixtures.result));
    assert.equal(status, 0, output);
    assert.match(output, /✓ production serves/);
  });

  it('exits 1 when a deploy is owed', () => {
    const { status, output } = runCheck([branchAhead], ok(fixtures.result));

    assert.equal(status, 1, output);
    assert.match(output, /a deploy is owed/);
  });

  it('exits 2 when the token lacks Workers Scripts read scope', () => {
    const { status, output } = runCheck([liveCommit], {
      status: 403,
      body: forbidden,
    });

    assert.equal(status, 2, output);
    assert.match(output, /failed — Unauthorized/);
    assert.match(output, /Authentication error/);
    assert.doesNotMatch(output, /test-token/);
    assert.doesNotMatch(output, /test-account/);
    assert.match(output, /\/\{account_id\}\/workers\/scripts\//);
  });

  it('exits 2 when Cloudflare is unreachable', () => {
    const { status, output } = runCheck([liveCommit]);
    assert.equal(status, 2, output);
    assert.match(output, /fetch failed/);
  });

  it('exits 2 on a response it cannot read', () => {
    const { status, output } = runCheck([liveCommit], ok({ items: [] }));
    assert.equal(status, 2, output);
    assert.match(output, /unexpected Worker deployments response/);
  });

  it('exits 2 without credentials, before any request', () => {
    const { status, output } = runCheck([liveCommit], undefined, {});
    assert.equal(status, 2, output);
    assert.match(output, /Missing required env/);
  });

  it('prints usage and exits 2 without a full sha', () => {
    for (const args of [[], ['main'], [liveCommit, 'extra']]) {
      const { status, output } = runCheck(args, ok(fixtures.result));
      assert.equal(status, 2, output);
      assert.match(output, /usage: worker-deploy\.ts <www\/atlas head sha>/);
    }
  });
});
