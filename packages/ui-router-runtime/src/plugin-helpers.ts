/**
 * The helpers a plugin written for core imports from it, for `./compat`:
 * core's list functions and its plugin base class (#3050).
 *
 * @internal
 * @module
 */
/* oxlint-disable anti-slop/no-unknown-parameters, anti-slop/no-unknown-returns -- core's helpers take any value */

import type { UIRouter, UIRouterPlugin } from './router.ts';

// Core's `curry` for two arguments: any after them, such as a callback's index, are dropped.
const curry =
  <A, B, R>(fn: (first: A, second: B) => R) =>
  (...args: [A, B?]) =>
    args.length > 1
      ? // SAFETY: the second argument was given.
        fn(args[0], args[1] as B)
      : (second: B) => fn(args[0], second);

/** Core's `inArray`: whether the list holds the item; with the list alone, a function of the item. */
// SAFETY: curry() gives both overloads.
export const inArray: {
  (array: readonly unknown[], item: unknown): boolean;
  (array: readonly unknown[]): (item: unknown) => boolean;
} = /* @__PURE__ */ curry((array: unknown[], item: unknown) =>
  array.includes(item),
) as never;

/** Core's `removeFrom`: removes the item from the list and returns the list; with the list alone, a function of the item. */
// SAFETY: as inArray's.
export const removeFrom: {
  <T>(array: T[], item: T): T[];
  <T>(array: T[]): (item: T) => T[];
} = /* @__PURE__ */ curry((array: unknown[], item: unknown) => {
  const index = array.indexOf(item);

  if (index >= 0) array.splice(index, 1);

  return array;
}) as never;

/** Core's `pushTo`: appends the item to the list and returns the item; with the list alone, a function of the item. */
// SAFETY: as inArray's.
export const pushTo: {
  <T>(array: T[], item: T): T;
  <T>(array: T[]): (item: T) => T;
} = /* @__PURE__ */ curry((array: unknown[], item: unknown) => {
  array.push(item);

  return item;
}) as never;

/** Core's `isArray`. */
export const isArray: typeof Array.isArray = Array.isArray;

/** Core's `extend`. */
export const extend: typeof Object.assign = Object.assign;

/** Core's `identity`: its argument. */
export const identity = <T>(value: T): T => value;

/** Core's `tail`: the list's last item, or `undefined` for a falsy one. */
export const tail = <T>(array: readonly T[]): T | undefined =>
  array.at(-1) || undefined;

/** Core's `anyTrueR`: a reducer that gives the first truthy value. */
export const anyTrueR = <T>(memo: T, item: T): T => memo || item;

/** Core's `uniqR`: a reducer that drops duplicates. */
export const uniqR = <T>(list: T[], item: T): T[] => {
  if (!list.includes(item)) list.push(item);

  return list;
};

/** Core's `not`: the predicate's negation. */
export const not =
  <A extends unknown[]>(predicate: (...args: A) => unknown) =>
  (...args: A): boolean =>
    !predicate(...args);

/** Core's `assertMap`: the mapper, throwing the message when it maps an item to a falsy value. */
export const assertMap =
  <T, U>(
    mapper: (item: T) => U,
    message: string | ((item: T) => string) = 'assert failure',
  ) =>
  (item: T): U => {
    const result = mapper(item);

    if (!result)
      throw new Error(
        // oxlint-disable-next-line anti-slop/no-runtime-typeof -- core's union: a message or a function of the item
        typeof message === 'function' ? message(item) : message,
      );

    return result;
  };

/** Core's `UIRouterPluginBase`: a plugin class's base, with a `dispose()` that does nothing. */
export interface UIRouterPluginBase extends UIRouterPlugin {
  dispose(router: UIRouter): void;
}

// A function, not a class: upstream plugins are ES5 and call their base without `new`.
/** Core's `UIRouterPluginBase`: extend it, and set `name`. */
// SAFETY: `new` gives an object with this prototype.
export const UIRouterPluginBase: abstract new () => UIRouterPluginBase =
  /* @__PURE__ */ Object.assign(function () {}, {
    prototype: { dispose() {} },
  }) as never;
