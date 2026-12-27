// pnpm-workspace.yaml as text, for revisions that are not on disk. Kept apart
// from workspace.ts because its caller is synchronous, so the SDK import here
// is static.

import {
  validateWorkspaceManifest,
  type WorkspaceManifest,
} from '@pnpm/workspace.workspace-manifest-reader';
import { parse } from 'yaml';

import { messageOf } from '@tools/shared/errors.ts';

/**
 * Parse and validate pnpm-workspace.yaml text, e.g. from
 * `git show <rev>:pnpm-workspace.yaml`; errors name `file`. undefined for an
 * empty document.
 */
export function parseWorkspaceManifest(
  text: string,
  file: string,
): WorkspaceManifest | undefined {
  try {
    const manifest: unknown = parse(text) ?? undefined;

    validateWorkspaceManifest(manifest);

    return manifest;
  } catch (error) {
    throw new Error(`${file}: ${messageOf(error)}`, { cause: error });
  }
}
