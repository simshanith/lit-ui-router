// What a runtime simulate entry gives its router for a hook's criterion; imports no router.

import type { CriterionView } from './simulate-tier.ts';

// Core reads any other criterion as globs, by its live `length`, holes included and a Set's or a number's as none; the runtime calls its `some`. `undefined`, which throws on core, matches nothing here.
export const asGlobs: CriterionView = (criterion) => {
  if (
    // oxlint-disable-next-line anti-slop/no-runtime-typeof -- core's union: globs or a boolean
    typeof criterion === 'string' ||
    // oxlint-disable-next-line anti-slop/no-runtime-typeof -- as above
    typeof criterion === 'boolean' ||
    criterion === undefined
  )
    return undefined;

  const globs: readonly string[] = criterion;

  // SAFETY: the value itself is the target, so what getHooks() returns reads and writes it.
  return new Proxy<never>(Object(globs) as never, {
    get: (_, key) =>
      key === 'some'
        ? (
            matches: (
              ...entry: [string | undefined, number, object]
            ) => boolean,
          ) => {
            for (let index = 0; index < globs.length; index++)
              if (matches(globs[index], index, globs)) return true;

            return false;
          }
        : // SAFETY: a router reads the length and entries of any value but undefined.
          globs[key as never],
  });
};
