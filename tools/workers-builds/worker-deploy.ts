#!/usr/bin/env node
// Read-only check that the Altitude Atlas Worker serves the www/atlas branch
// head. The atlas tree's `ship.mjs deploy` records the head's first eight
// characters as the deployment message, so the head must start with the active
// deployment's message. The caller resolves the head and passes it, so the
// verdict and the check run it feeds name the same commit.
//
// Usage:
//   CLOUDFLARE_API_TOKEN=… CLOUDFLARE_ACCOUNT_ID=… node worker-deploy.ts <www/atlas head sha>
//
// Exit codes: 0 in sync, 1 a deploy is owed (a message that names no commit
// counts), 2 usage/API error. The token needs "Workers Scripts: Read". All
// decisions live in worker-deploy.core.ts.

import { listScriptDeployments } from '@distilled.cloud/cloudflare/workers';
import { type CloudflareApi, call } from '@tools/cloudflare-api/call.ts';

import {
  type Deployment,
  PRODUCTION_BRANCH,
  WORKER,
  deployVerdict,
  deploymentsFromApi,
  isCommitSha,
} from './worker-deploy.core.ts';

/** The first page of the Worker's deployments, validated. */
export const workerDeployments = async (
  api: CloudflareApi,
): Promise<Deployment[]> => {
  const result = await call(
    api,
    `GET /{account_id}/workers/scripts/${WORKER}/deployments`,
    listScriptDeployments({ accountId: api.accountId, scriptName: WORKER }),
  );

  return deploymentsFromApi(result);
};

const main = async ([branchHead, ...extra]: string[]): Promise<void> => {
  if (
    extra.length > 0 ||
    branchHead === undefined ||
    !isCommitSha(branchHead)
  ) {
    console.error(`usage: worker-deploy.ts <${PRODUCTION_BRANCH} head sha>`);
    process.exitCode = 2;

    return;
  }

  const token = process.env.CLOUDFLARE_API_TOKEN;
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;

  if (!token || !accountId) {
    console.error(
      'Missing required env: set CLOUDFLARE_API_TOKEN (token with ' +
        '"Workers Scripts: Read") and CLOUDFLARE_ACCOUNT_ID.',
    );
    process.exitCode = 2;

    return;
  }

  try {
    const deployments = await workerDeployments({
      token,
      accountId,
      fetch: globalThis.fetch,
    });

    const report = deployVerdict(deployments, branchHead);
    console.log(report.text);
    process.exitCode = report.ok ? 0 : 1;
  } catch (error: unknown) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 2;
  }
};

if (import.meta.main) await main(process.argv.slice(2));
