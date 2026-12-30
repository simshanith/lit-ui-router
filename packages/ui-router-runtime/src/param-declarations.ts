/**
 * Core's function defaults and `replace` configs, which the shared url
 * compiler refuses. Only `./compat` loads it, so no other entry bundles it.
 *
 * @internal
 * @module
 */

import { isString, unwrapShorthand } from './params.ts';
import type { ParamDeclaration } from './params.ts';
import type { RawParams } from './target-state.ts';
import type { CompiledParam, Replace } from '@repo/router-url/compiled-param';

// Core's full message, except in dist/ (production), which throws a short code: see the README's error codes.
const DEV = import.meta.env?.DEV !== false;

// Core calls one through its injector, which has nothing to inject.
// oxlint-disable-next-line anti-slop/no-unknown-returns -- a default is any value
const isDefaultFn = (value: unknown): value is () => unknown =>
  typeof value === 'function';

/** @internal The declarations as the shared url compiler takes them: static defaults and no `replace`. */
export const staticParams = (params: RawParams): RawParams => {
  // Descriptors, as an assignment throws over a frozen declaration or a getter.
  let own: PropertyDescriptorMap | undefined;

  // for…in, as the compiler reads an inherited declaration too.
  for (const id in params) {
    const declared = unwrapShorthand(params[id]);
    const isFn = isDefaultFn(declared.value);

    // The compiler's own test: it refuses a `replace` key, even undefined.
    if (isFn || Object.hasOwn(declared, 'replace')) {
      const config = { ...declared };
      delete config.replace;

      // Any static value marks the param optional; completeParam gives the default.
      if (isFn) config.value = null;

      (own ??= {})[id] = { value: config };
    }
  }

  // SAFETY: an object over the declarations, which answers for the rest.
  return own ? (Object.create(params, own) as RawParams) : params;
};

/** @internal The compiled param with its declaration's function default, called on each read, and `replace` list. */
export const completeParam = (
  compiled: CompiledParam,
  { value, replace }: ParamDeclaration,
): CompiledParam => {
  const isFn = isDefaultFn(value);

  if (isFn && value.length)
    throw new Error(
      DEV
        ? `A function default takes no arguments, as nothing injects them: wrap it, as in () => getDefault() (param '${compiled.id}')`
        : `UIR20 ${compiled.id}`,
    );

  // As core: anything but an array is no list.
  // SAFETY: core reads the entries unchecked.
  const configured = Array.isArray(replace) ? (replace as Replace[]) : [];

  if (!isFn && configured.length === 0) return compiled;

  const defaults = [...compiled.replace];
  const squash = isString(compiled.squash) ? defaults.splice(-1) : [];

  return {
    ...compiled,
    // As core: a listed '' or null outranks the default policy, and the squash placeholder goes last.
    replace: [
      ...defaults.filter(
        ({ from }) => !configured.some((each) => each.from === from),
      ),
      ...configured,
      ...squash,
    ],
    get defaultValue() {
      return isFn ? value() : value;
    },
  };
};
