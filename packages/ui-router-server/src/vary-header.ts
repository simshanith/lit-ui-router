// The adapters' `vary` option: a mount whose setup hooks read locals answers differently per request, so a cache in front must key on what they read.

import { registeredDelegates } from './delegate-registry.ts';
import type { ServerRouter } from './server-router.ts';

/**
 * A `Vary` value with `names` merged in: header names compare
 * case-insensitively, no name repeats, and `*` already varies on everything.
 *
 * @internal
 */
export function mergeVary(
  current: string | number | readonly string[] | null | undefined,
  names: readonly string[],
): string {
  const listed = [current ?? []]
    .flat()
    .join(',')
    .split(',')
    .map((name) => name.trim())
    .filter((name) => name !== '');

  if (listed.includes('*')) return '*';
  const merged: string[] = [];
  const seen = new Set<string>();

  for (const name of [...listed, ...names]) {
    const key = name.toLowerCase();

    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(name);
  }

  return merged.join(', ');
}

/**
 * Whether the answers of the mount at a base vary with the adapter's
 * `vary` list: a mount with setup hooks does, and so does every mount of a
 * router `createServerRouter` didn't build, whose setup the adapter can't see.
 *
 * @internal
 */
export function variesWith(
  router: ServerRouter,
  vary: readonly string[] | undefined,
): (mount: string | undefined) => boolean {
  if (vary === undefined || vary.length === 0) return () => false;
  const guarded = registeredDelegates(router)?.guarded;

  return (mount) =>
    mount !== undefined && (guarded === undefined || guarded.has(mount));
}
