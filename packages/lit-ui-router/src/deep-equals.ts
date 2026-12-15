// The runtime entry's stand-in for `@uirouter/core`'s `equals`; the default entries register core's own.
// oxlint-disable-next-line anti-slop/no-object-parameters -- structural equality compares arbitrary param objects
const equalKeys = (left: object, right: object): boolean => {
  // SAFETY: two non-null objects compared key by key
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- dynamic param record comparison
  const one = left as Record<string, unknown>;
  // SAFETY: two non-null objects compared key by key
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- dynamic param record comparison
  const two = right as Record<string, unknown>;
  const keys = new Set<string>();

  for (const key in one) {
    if (!deepEquals(one[key], two[key])) return false;
    keys.add(key);
  }

  for (const key in two) {
    if (!keys.has(key)) return false;
  }

  return true;
};

// oxlint-disable-next-line anti-slop/no-object-parameters -- structural equality compares arbitrary param objects
const equalObjects = (left: object, right: object): boolean => {
  if (Array.isArray(left)) {
    return (
      Array.isArray(right) &&
      left.length === right.length &&
      Array.from(left).every((each, index) => deepEquals(each, right[index]))
    );
  }

  if (Array.isArray(right)) return false;

  if (left instanceof Date) {
    return right instanceof Date && left.getTime() === right.getTime();
  }

  if (right instanceof Date) return false;

  if (left instanceof RegExp) {
    return right instanceof RegExp && String(left) === String(right);
  }

  if (right instanceof RegExp) return false;

  return equalKeys(left, right);
};

/**
 * Deep structural compare matching `@uirouter/core`'s `equals` (arrays, Date,
 * RegExp, NaN, plain objects).
 *
 * @internal
 */
export const deepEquals = (
  // oxlint-disable-next-line anti-slop/no-unknown-parameters -- params may hold arbitrary JS values
  left: unknown,
  // oxlint-disable-next-line anti-slop/no-unknown-parameters -- params may hold arbitrary JS values
  right: unknown,
): boolean => {
  if (left === right) return true;

  if (left === null || right === null) return false;

  if (Number.isNaN(left) && Number.isNaN(right)) return true;

  // oxlint-disable-next-line anti-slop/no-runtime-typeof -- params may hold arbitrary JS values
  if (typeof left !== 'object' || typeof right !== 'object') return false;

  return equalObjects(left, right);
};
