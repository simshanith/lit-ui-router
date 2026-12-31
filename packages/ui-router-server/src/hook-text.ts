// The text a page hook returned: one check for `render` and `redirectPages`' `page`.
import type { RenderedRedirect } from './prerender.ts';

const isString = (value: string | RenderedRedirect): value is string =>
  typeof value === 'string';

// The text of a string or a `String` object, such as `hono/html` returns; undefined for anything else.
const stringOf = (value: string | RenderedRedirect): string | undefined => {
  if (isString(value)) return value;

  if (!(value instanceof String)) return undefined;

  if (
    'callbacks' in value &&
    Array.isArray(value.callbacks) &&
    value.callbacks.length > 0
  )
    throw new Error(
      'ui-router-server: a `String` object has unresolved content in its `callbacks`; resolve it before returning it',
    );

  return value.toString();
};

/**
 * The text `returned` holds, or undefined when it is neither a string nor a `String` object.
 *
 * @param hook - the hook as an error names it, such as `prerender: the render`
 * @throws an `Error` naming the hook, path and file for a `String` object with unresolved content
 */
export const hookText = (
  hook: string,
  returned: string | RenderedRedirect,
  path: string,
  file: string,
): string | undefined => {
  try {
    return stringOf(returned);
  } catch (error) {
    // SAFETY: `stringOf` throws nothing but its own `Error`.
    throw new Error(
      `${hook} returned unresolved content for '${path}' (${file}): ${(error as Error).message}`,
      { cause: error },
    );
  }
};
