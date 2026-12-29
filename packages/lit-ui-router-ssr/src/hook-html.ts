// The html a prerender hook returned: one check for every hook, so none takes a value another refuses.
import {
  isFunction,
  isObject,
  isPromise,
  isString,
  stringOf,
} from './predicates.js';

/** The page a hook was called for, as its context names it. */
interface HookPage {
  readonly path: string;
  readonly file: string;
}

/** What both hono JSX runtimes build, told by its members: this package never imports hono. */
interface JsxElement {
  readonly isEscaped?: unknown;
  readonly toStringToBuffer?: unknown;
  toString(): string | Promise<string>;
}

const isElement = (value: unknown): value is JsxElement =>
  isObject(value) && 'tag' in value && 'props' in value;

/** Whether `element` would stringify to `[object Object]`. */
const lacksHtml = (element: JsxElement): boolean =>
  element.toString === Object.prototype.toString;

/** An object with the fields of a `hono/jsx` element, from hono or not. */
const claimsHtml = (value: unknown): value is JsxElement =>
  isElement(value) && value.isEscaped === true;

/** An element from `hono/jsx`, which stringifies to its html. */
export const isServerElement = (value: unknown): value is JsxElement =>
  claimsHtml(value) &&
  // Only hono's own class has it: without it, `toString` may not have escaped its text.
  isFunction(value.toStringToBuffer) &&
  isFunction(value.toString) &&
  !lacksHtml(value);

/** An object that only looks like a `hono/jsx` element, such as a spread copy of one. */
export const isLookalike = (value: unknown): value is JsxElement =>
  claimsHtml(value) && !isServerElement(value);

/** An element from `hono/jsx/dom`, a plain object. */
export const isDomElement = (value: unknown): value is JsxElement =>
  isElement(value) && !claimsHtml(value) && 'key' in value && lacksHtml(value);

/** A string that hono marked as html. A bare `String` object is text to lit, and stays so. */
const isEscapedString = (value: unknown): value is JsxElement =>
  value instanceof String && 'isEscaped' in value && value.isEscaped === true;

/** What `value` is, and why it can't be written, for an object that is no element of hono's but looks like one. */
const mistaken = (
  // oxlint-disable-next-line anti-slop/no-unknown-parameters -- a hook's return, which no type checks in a prerender script
  value: unknown,
): [what: string, why: string] | undefined => {
  if (isDomElement(value))
    return [
      'a `hono/jsx/dom` element',
      'a `hono/jsx/dom` element has no html to write; return an element from `hono/jsx`, or a string',
    ];

  if (isLookalike(value))
    return [
      'an object that looks like a `hono/jsx` element',
      'an object with the fields of a `hono/jsx` element but not both of its `toString` and `toStringToBuffer` methods may hold unescaped text; return an element from `hono/jsx`, or a string',
    ];

  return undefined;
};

/** The same for an array that holds hono's html or a promise, which lit would write as text. */
const unjoined = (
  items: unknown[],
): [what: string, why: string] | undefined => {
  // First, since an element around one of these would write it wrong.
  const held = items.map(mistaken).find((found) => found !== undefined);

  if (held) return [`an array that holds ${held[0]}`, held[1]];

  if (items.some(isPromise))
    return [
      'an array that holds a promise',
      'a promise in an array is not awaited; await each item before you return the array',
    ];

  if (items.some((item) => isEscapedString(item) || isServerElement(item)))
    return [
      'an array that holds hono html',
      'an array of elements or `html` results is not joined; return one element, fragment or `html` result around the items, none of them a lit template',
    ];

  return undefined;
};

/** The same for any value that a hook would write wrong with no error. */
const unwritable = (
  // oxlint-disable-next-line anti-slop/no-unknown-parameters -- as above
  value: unknown,
): [what: string, why: string] | undefined => {
  if (Array.isArray(value)) return unjoined(value.flat(Infinity));

  if (value instanceof ReadableStream)
    return [
      'a web `ReadableStream`',
      'a web `ReadableStream` is not read; return an element or an awaited string',
    ];

  return mistaken(value);
};

const refusal = (
  hook: string,
  what: string,
  { path, file }: HookPage,
  cause: Error,
): Error =>
  new Error(
    `${hook} returned ${what} for '${path}' (${file}): ${cause.message}`,
    { cause },
  );

/**
 * The error for a value that holds no html at all.
 *
 * @param remedy - what the hook should return
 */
export const notHtml = (
  hook: string,
  { path, file }: HookPage,
  remedy: string,
): Error =>
  new Error(
    `${hook} returned something other than a string for '${path}' (${file}); return ${remedy}`,
  );

/** A redirect in place of a page, which the server's loop turns into a rules line. */
// oxlint-disable-next-line anti-slop/no-unknown-parameters -- as above
export const isRedirect = (value: unknown): boolean =>
  isObject(value) &&
  'location' in value &&
  (isString(value.location) || value.location instanceof String);

/**
 * The html `returned` holds: a string, a `String` object's text, or a
 * `hono/jsx` element stringified. `undefined` for anything else.
 *
 * @param hook - the hook as an error names it, such as ``prerender: `template` ``
 * @throws an `Error` naming the hook and the page, its `cause` the reason, for unresolved content, a `hono/jsx/dom` element, an object that looks like a `hono/jsx` element, an array that holds any of these, hono html or a promise, or a web `ReadableStream`
 */
export const hookHtml = async (
  hook: string,
  // oxlint-disable-next-line anti-slop/no-unknown-parameters -- a hook's return, which no type checks in a prerender script
  returned: unknown,
  page: HookPage,
): Promise<string | undefined> => {
  const refused = unwritable(returned);

  if (refused) {
    const [what, why] = refused;

    throw refusal(hook, what, page, new Error(`lit-ui-router-ssr: ${why}`));
  }

  // Outside the `try`: an error a component throws reaches the caller as it is.
  const value = isServerElement(returned)
    ? await returned.toString()
    : returned;

  try {
    return stringOf(value);
  } catch (error) {
    // SAFETY: `stringOf` throws nothing but its own `Error`.
    throw refusal(hook, 'unresolved content', page, error as Error);
  }
};
