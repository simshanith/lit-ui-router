/**
 * Core's `Rejection` and `RejectType` with no runtime dependencies: why a
 * transition failed, for the modular runtime (#2636).
 *
 * @internal
 * @module
 */
/* oxlint-disable anti-slop/no-unknown-parameters, anti-slop/no-unknown-returns -- a rejection's detail is core's untyped (`any`) value; this port keeps it unknown */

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

type AnyFunction = (...args: never[]) => unknown;

const isObject = (value: unknown): value is object =>
  value !== null && typeof value === 'object';

const isFunction = (value: unknown): value is AnyFunction =>
  typeof value === 'function';

const isString = (value: unknown): value is string => typeof value === 'string';

const isPromise = (value: unknown): value is PromiseLike<unknown> =>
  isObject(value) && 'then' in value && isFunction(value.then);

// Core's isInjectable: a function, or string dependency names then a function. Returns the function.
const injectable = (value: unknown): AnyFunction | undefined => {
  if (!Array.isArray(value)) return isFunction(value) ? value : undefined;

  const last: unknown = value.at(-1);

  return value.slice(0, -1).every(isString) && isFunction(last)
    ? last
    : undefined;
};

const NAMED_FUNCTION = /^(function [^ ]+\([^)]*\))/;

// Core's functionToString: a named function's signature, else its source.
const functionToString = (fn: AnyFunction): string => {
  const source = fn.toString();
  const signature = NAMED_FUNCTION.exec(source)?.[1] ?? source;

  if (fn.name && signature.includes('function ('))
    return `function ${fn.name}${signature.slice(9)}`;

  return signature;
};

const hasToString = (value: unknown): value is { toString(): string } =>
  isObject(value) &&
  !Array.isArray(value) &&
  value.constructor !== Object &&
  isFunction(value.toString);

/**
 * Core's `stringify`: JSON, with `undefined`, `null`, promises, objects with
 * their own `toString`, functions and circular references spelled out.
 */
export const stringify = (value: unknown): string => {
  const seen: object[] = [];

  const format = (each: unknown) => {
    if (isObject(each)) {
      if (seen.includes(each)) return '[circular ref]';
      seen.push(each);
    }

    if (each === undefined) return 'undefined';

    if (each === null) return 'null';

    if (isPromise(each)) return '[Promise]';

    // oxlint-disable-next-line typescript/no-base-to-string -- core calls a class instance's toString, whichever it is
    if (hasToString(each)) return each.toString();

    const fn = injectable(each);

    return fn ? functionToString(fn) : each;
  };

  if (value === undefined) return 'undefined';

  return JSON.stringify(value, (_key, each) => format(each)).replaceAll(
    '\\"',
    '"',
  );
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
    // SAFETY: core takes any number and types the field as its enum.
    this.type = type as RejectType;
    this.message = message;
    this.detail = detail;
  }

  /** Whether a value is a promise {@link Rejection.toPromise} made. */
  static isRejectionPromise(value: unknown): value is RejectionPromise {
    return (
      isPromise(value) &&
      '_transitionRejection' in value &&
      value._transitionRejection instanceof Rejection
    );
  }

  /** A SUPERSEDED rejection: another transition started. */
  static superseded(
    detail?: unknown,
    options?: { redirected?: boolean },
  ): Rejection {
    const rejection = new Rejection(
      RejectType.SUPERSEDED,
      'The transition has been superseded by a different transition',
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
      'This transition is invalid',
      detail,
    );
  }

  /** An IGNORED rejection: the transition goes nowhere new. */
  static ignored(detail?: unknown): Rejection {
    return new Rejection(
      RejectType.IGNORED,
      'The transition was ignored',
      detail,
    );
  }

  /** An ABORTED rejection: a hook returned false. */
  static aborted(detail?: unknown): Rejection {
    return new Rejection(
      RejectType.ABORTED,
      'The transition has been aborted',
      detail,
    );
  }

  /** An ERROR rejection: a hook threw or rejected. */
  static errored(detail?: unknown): Rejection {
    return new Rejection(RejectType.ERROR, 'The transition errored', detail);
  }

  /** The value itself if it is a Rejection, else an ERROR rejection wrapping it. */
  static normalize(detail?: unknown): Rejection {
    return detail instanceof Rejection ? detail : Rejection.errored(detail);
  }

  /** Core's debug string for the rejection. */
  toString(): string {
    const { $id, type, message, detail } = this;
    // SAFETY: a truthy primitive or object; core calls its toString as found.
    const own = detail as { toString(): string } | undefined;

    const described =
      own && own.toString !== Object.prototype.toString
        ? own.toString()
        : stringify(detail);

    return `Transition Rejection($id: ${$id} type: ${type}, message: ${String(message)}, detail: ${described})`;
  }

  /** A rejected promise of this rejection, already handled so it never reports unhandled. */
  toPromise(): RejectionPromise {
    // oxlint-disable-next-line typescript/prefer-promise-reject-errors -- core rejects with the Rejection itself
    const promise = Promise.reject(this);
    promise.catch(() => undefined);

    return Object.assign(promise, { _transitionRejection: this });
  }
}
