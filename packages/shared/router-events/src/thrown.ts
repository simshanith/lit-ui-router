import * as RejectType from './reject-type.ts';
import type { RouterRejection, RouterTransition } from '@repo/router-types';

// The Symbol.for key of the brand ui-router-runtime sets on its Rejection.prototype (#2667).
const REJECTION_BRAND = '@uirouter/rejection';

const isRejectionField = (key: string): boolean =>
  key === '$id' ||
  key === 'type' ||
  key === 'message' ||
  key === 'detail' ||
  key === 'redirected';

// A value app code threw or rejected with, from a resolve, a hook or a lazyLoad: no contract says what it is.
const isThrownRejection = (value: unknown): value is RouterRejection => {
  if (typeof value !== 'object' || value === null) return false;

  if (Symbol.for(REJECTION_BRAND) in value) return true;

  // @uirouter/core sets no brand: match its Rejection's own fields exactly, and only for values app code threw.
  const keys = Object.keys(value);

  return (
    keys.every(isRejectionField) &&
    keys.includes('message') &&
    keys.includes('detail') &&
    '$id' in value &&
    typeof value.$id === 'number' &&
    'type' in value &&
    typeof value.type === 'number' &&
    value.type >= RejectType.SUPERSEDED &&
    value.type <= RejectType.ERROR
  );
};

/** The value as a `Rejection`, when it carries the brand or exactly core's own `Rejection` fields. */
// oxlint-disable-next-line anti-slop/no-unknown-parameters -- a thrown value, which the app types
export const rejectionOf = (value: unknown): RouterRejection | undefined =>
  isThrownRejection(value) ? value : undefined;

// oxlint-disable-next-line anti-slop/no-unknown-parameters -- a rejection's detail, which core types any
const describe = (detail: unknown, otherwise: () => string): string => {
  if (detail instanceof Error) return detail.message;

  // oxlint-disable-next-line anti-slop/no-runtime-typeof -- hooks may reject with a bare string
  if (typeof detail === 'string') return detail;

  return otherwise();
};

/** The message a transition's `Rejection` carries: its detail's, else its own. */
export const rejectionMessageOf = (rejection: RouterRejection): string =>
  describe(rejection.detail, () => rejection.message ?? '');

/** The `name` of the Error a transition's `Rejection` wraps, if it wraps one. */
export const rejectionErrorNameOf = (
  rejection: RouterRejection,
): string | undefined => {
  const detail: unknown = rejection.detail;

  return detail instanceof Error ? detail.name : undefined;
};

/** The message a value app code threw or rejected with carries, unwrapping a `Rejection`. */
// oxlint-disable-next-line anti-slop/no-unknown-parameters -- a thrown value, which the app types
export const messageOf = (error: unknown): string => {
  const rejection = rejectionOf(error);

  return rejection
    ? rejectionMessageOf(rejection)
    : describe(error, () => String(error));
};

/** The thrown Error's `name`, when a hook or resolve threw or rejected with an Error. */
// oxlint-disable-next-line anti-slop/no-unknown-parameters -- a thrown value, which the app types
export const errorNameOf = (error: unknown): string | undefined => {
  const rejection = rejectionOf(error);

  if (rejection) return rejectionErrorNameOf(rejection);

  return error instanceof Error ? error.name : undefined;
};

// Core's enum widened to its number, to compare with the mirrored constants.
const typeOf = (rejection: RouterRejection): number => rejection.type;

/**
 * The INVALID rejection behind an ERROR one, when the target is abstract or a
 * parameter value isn't valid: the router's invalid-transition hook throws
 * `trans.error()` as a plain Error's message, so the rejection arrives as an error.
 */
export const invalidOf = (
  trans: Pick<RouterTransition, 'error'>,
  error: RouterRejection,
): RouterRejection | null => {
  if (typeOf(error) !== RejectType.ERROR) return null;

  const invalid = trans.error();

  if (!invalid || typeOf(invalid) !== RejectType.INVALID) return null;

  const thrown: unknown = error.detail;

  return thrown instanceof Error &&
    thrown.message.includes(String(invalid.detail))
    ? invalid
    : null;
};
