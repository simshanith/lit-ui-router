// The verdicts a simulate mount's setup hooks decide; kept out of the root entry, which only constructs and validates.

import { markGuarded } from './guard-marks.ts';
import { redirectVerdict } from './server-router.ts';
import type { Mount, Verdict } from './server-router.ts';

// Always 302: a state's redirectStatusCode belongs to its data redirectTo, and a cached permanent redirect would outlive a sign-in.
export const guardedVerdict = (mount: Mount, path: string): Verdict =>
  markGuarded(redirectVerdict(mount, path, 302));

// The denied projection: the shell at the mount's denied status, for a request a setup hook refused; marked, since a 404 alone reads as otherwise's.
export const deniedVerdict = (mount: Mount): Verdict =>
  markGuarded({
    kind: 'shell',
    mount: mount.base,
    status: mount.config.denied?.status ?? 403,
  });
