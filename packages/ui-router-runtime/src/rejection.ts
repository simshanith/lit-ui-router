/**
 * Core's `Rejection` and `RejectType` with no runtime dependencies: why a
 * transition failed, for the modular runtime (#2636).
 *
 * @internal
 * @module
 */
/* oxlint-disable anti-slop/no-unknown-parameters, anti-slop/no-unknown-returns -- a rejection's detail is core's untyped (`any`) value; this port keeps it unknown by design */

import { isPromise } from './promise.ts';

// Core's full message, except in dist/ (production), which throws a short code: see the README's error codes.
const DEV = import.meta.env?.DEV !== false;

/** Core's `RejectType` enum: names to numbers and numbers back to names. */
export const RejectType = {
  /** Another transition started. */
  SUPERSEDED: 2,
  /** A hook returned false. */
  ABORTED: 3,
  /** The target state or params are invalid. */
  INVALID: 4,
  /** The transition goes nowhere new. */
  IGNORED: 5,
  /** A hook threw or rejected. */
  ERROR: 6,
  /** The name of {@link RejectType.SUPERSEDED}. */
  2: 'SUPERSEDED',
  /** The name of {@link RejectType.ABORTED}. */
  3: 'ABORTED',
  /** The name of {@link RejectType.INVALID}. */
  4: 'INVALID',
  /** The name of {@link RejectType.IGNORED}. */
  5: 'IGNORED',
  /** The name of {@link RejectType.ERROR}. */
  6: 'ERROR',
} as const;

/** A rejection type number: one of the {@link RejectType} values. */
export type RejectType = 2 | 3 | 4 | 5 | 6;

/** A rejected promise from {@link Rejection.toPromise}, carrying its rejection. */
export type RejectionPromise = Promise<never> & {
  _transitionRejection: Rejection;
};

const isFunction = (value: unknown): value is (...args: never[]) => unknown =>
  typeof value === 'function';

/** Compact value formatter for debug strings; core's `stringify` belongs in compat (#2636). */
export const stringify = (value: unknown): string => {
  try {
    return (
      JSON.stringify(value, (_key, each: unknown) =>
        each instanceof Error ? String(each) : each,
      ) ?? String(value)
    );
  } catch {
    return Object.prototype.toString.call(value);
  }
};

/** Core's `Rejection.toString()`. */
export const rejectionString = ({
  $id,
  type,
  message,
  detail,
}: Rejection): string => {
  // SAFETY: a truthy primitive or object; call its own toString when it defines one.
  const own = detail as { toString?: () => string } | undefined;

  const described =
    own &&
    isFunction(own.toString) &&
    own.toString !== Object.prototype.toString
      ? own.toString()
      : stringify(detail);

  return `Transition Rejection($id: ${$id} type: ${type}, message: ${String(message)}, detail: ${described})`;
};

let nextId = 0;

/** Why a transition failed: core's `Rejection`. */
export class Rejection {
  /** A unique id for the rejection. */
  readonly $id: number = nextId++;
  /** Why the transition failed. */
  type: RejectType;
  /** A description of the failure. */
  message: string | undefined;
  /** The value behind the failure: an error, a redirect target, or a hook result. */
  detail: unknown;
  /** Set on a SUPERSEDED rejection a redirect caused. */
  declare redirected?: boolean;

  constructor(type: number, message?: string, detail?: unknown) {
    // @repo/router-events' brand (#2667), set here because a class body or module statement keeps an unused class in esbuild.
    Reflect.set(Rejection.prototype, Symbol.for('@uirouter/rejection'), true);

    // SAFETY: core takes any number and types the field as its enum.
    this.type = type as RejectType;
    this.message = message;
    this.detail = detail;
  }

  /** A SUPERSEDED rejection: another transition started. */
  static superseded(
    detail?: unknown,
    options?: { redirected?: boolean },
  ): Rejection {
    const rejection = new Rejection(
      RejectType.SUPERSEDED,
      DEV
        ? 'The transition has been superseded by a different transition'
        : 'SUPERSEDED',
      detail,
    );

    if (options?.redirected) rejection.redirected = true;

    return rejection;
  }

  /** A SUPERSEDED rejection a redirect caused. */
  static redirected(detail?: unknown): Rejection {
    return Rejection.superseded(detail, { redirected: true });
  }

  /** An INVALID rejection: the target state or params are invalid. */
  static invalid(detail?: unknown): Rejection {
    return new Rejection(
      RejectType.INVALID,
      DEV ? 'This transition is invalid' : 'INVALID',
      detail,
    );
  }

  /** An IGNORED rejection: the transition goes nowhere new. */
  static ignored(detail?: unknown): Rejection {
    return new Rejection(
      RejectType.IGNORED,
      DEV ? 'The transition was ignored' : 'IGNORED',
      detail,
    );
  }

  /** An ABORTED rejection: a hook returned false. */
  static aborted(detail?: unknown): Rejection {
    return new Rejection(
      RejectType.ABORTED,
      DEV ? 'The transition has been aborted' : 'ABORTED',
      detail,
    );
  }

  /** An ERROR rejection: a hook threw or rejected. */
  static errored(detail?: unknown): Rejection {
    return new Rejection(
      RejectType.ERROR,
      DEV ? 'The transition errored' : 'ERROR',
      detail,
    );
  }

  /** The value itself if it is a Rejection, else an ERROR rejection wrapping it. */
  static normalize(detail?: unknown): Rejection {
    return detail instanceof Rejection ? detail : Rejection.errored(detail);
  }

  /** Core's debug string in development; the id, type and message in production, where `ui-router-runtime/compat` puts core's back. */
  toString(): string {
    const { $id, type, message } = this;

    return DEV
      ? rejectionString(this)
      : `Transition Rejection($id: ${$id} type: ${type}, message: ${String(message)})`;
  }

  /** A rejected promise of this rejection, already handled so it never reports unhandled. */
  toPromise(): RejectionPromise {
    // oxlint-disable-next-line typescript/prefer-promise-reject-errors -- core rejects with the Rejection itself
    const promise = Promise.reject(this);
    promise.catch(() => undefined);

    return Object.assign(promise, { _transitionRejection: this });
  }
}

/**
 * Whether a value is a promise {@link Rejection.toPromise} made. Core's
 * static `Rejection.isRejectionPromise`, which `./compat` adds.
 */
export const isRejectionPromise = (value: unknown): value is RejectionPromise =>
  isPromise(value) &&
  '_transitionRejection' in value &&
  value._transitionRejection instanceof Rejection;
