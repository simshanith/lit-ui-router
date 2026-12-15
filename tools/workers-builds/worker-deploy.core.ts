// Pure verdict logic for worker-deploy.ts; no network here.

import type { ListScriptDeploymentsResponse } from '@distilled.cloud/cloudflare/workers';
import * as v from 'valibot';

import type { Report } from './workers-builds-triggers.core.ts';

/** The Worker that serves atlas.lit-ui-router.dev. */
export const WORKER = 'altitude-atlas';

/** The branch the atlas tree's `ship.mjs deploy` deploys the Worker from. */
export const PRODUCTION_BRANCH = 'www/atlas';

const COMMIT_SHA = /^[0-9a-f]{40}$/;

/** A full lowercase commit sha, the form GitHub records. */
export function isCommitSha(value: string): boolean {
  return COMMIT_SHA.test(value);
}

// ship.mjs records the head's first eight characters; a shorter run of hex is too weak to name a commit.
const COMMIT_SHA_PREFIX = /^[0-9a-f]{8,40}$/;

/** A lowercase sha prefix long enough to name the deployed commit. */
export function isCommitShaPrefix(value: string): boolean {
  return COMMIT_SHA_PREFIX.test(value);
}

const timestamp = v.pipe(
  v.string(),
  v.check((value) => !Number.isNaN(Date.parse(value)), 'not a timestamp'),
);

// looseObject throughout: a deployment carries more than this check reads.
// The SDK camelCases wire names (`workers/message` is `workersMessage`) but, lenient by default, validates none of them.
// https://developers.cloudflare.com/api/resources/workers/subresources/scripts/subresources/deployments/methods/list/
const DeploymentSchema = v.looseObject({
  id: v.pipe(v.string(), v.nonEmpty()),
  createdOn: timestamp,
  source: v.string(),
  versions: v.array(
    v.looseObject({
      versionId: v.pipe(v.string(), v.nonEmpty()),
      percentage: v.number(),
    }),
  ),
  annotations: v.nullish(
    v.looseObject({ workersMessage: v.nullish(v.string()) }),
  ),
});

const DeploymentsSchema = v.looseObject({
  deployments: v.array(DeploymentSchema),
});

export type Deployment = v.InferOutput<typeof DeploymentSchema>;

/** The deployments list `result`, validated; throws with every issue's path. */
export function deploymentsFromApi(
  result: ListScriptDeploymentsResponse,
): Deployment[] {
  const parsed = v.safeParse(DeploymentsSchema, result);

  if (!parsed.success) {
    const details = parsed.issues.map((issue) => {
      const path = v.getDotPath(issue);

      return path ? `  ${path}: ${issue.message}` : `  ${issue.message}`;
    });

    throw new Error(
      ['unexpected Worker deployments response:', ...details].join('\n'),
    );
  }

  return parsed.output.deployments;
}

/**
 * The deployment serving traffic: the newest one. The API lists it first;
 * sorting keeps the pick independent of that order.
 */
export function activeDeployment(
  deployments: readonly Deployment[],
): Deployment | undefined {
  return [...deployments].sort(
    (a, b) => Date.parse(b.createdOn) - Date.parse(a.createdOn),
  )[0];
}

/** Compare the commit the active deployment's message names with the branch head. */
export function deployVerdict(
  deployments: readonly Deployment[],
  branchHead: string,
): Report {
  const header = [
    `worker: ${WORKER}`,
    `${PRODUCTION_BRANCH} head: ${branchHead}`,
  ];

  const active = activeDeployment(deployments);

  if (!active) {
    return {
      ok: false,
      text: [
        ...header,
        '',
        '✗ the Worker has no deployment; a deploy is owed.',
      ].join('\n'),
    };
  }

  const message = active.annotations?.workersMessage ?? '';

  const lines = [
    ...header,
    `deployment message: ${message ? JSON.stringify(message) : '(none recorded)'}`,
    `deployment: ${active.id} (${active.createdOn}, ${active.source})`,
    ...active.versions.map(
      ({ versionId, percentage }) => `version: ${versionId} (${percentage}%)`,
    ),
    '',
  ];

  if (message === '') {
    lines.push(
      '✗ the active deployment records no message, so the commit it serves is unknown; a deploy through ship.mjs is owed.',
    );

    return { ok: false, text: lines.join('\n') };
  }

  if (!isCommitShaPrefix(message)) {
    lines.push(
      '✗ the active deployment message is not a commit sha prefix, so the commit it serves is unknown; a deploy through ship.mjs is owed.',
    );

    return { ok: false, text: lines.join('\n') };
  }

  // The message names one commit; versions sharing traffic may serve another.
  if (active.versions.length !== 1 || active.versions[0]?.percentage !== 100) {
    lines.push(
      '✗ the active deployment splits traffic across versions, so the commit it serves is unknown; a deploy through ship.mjs is owed.',
    );

    return { ok: false, text: lines.join('\n') };
  }

  const ok = branchHead.startsWith(message);
  lines.push(
    ok
      ? `✓ production serves the ${PRODUCTION_BRANCH} head.`
      : `✗ production does not serve the ${PRODUCTION_BRANCH} head; a deploy is owed.`,
  );

  return { ok, text: lines.join('\n') };
}
