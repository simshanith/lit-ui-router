// The runtime entry's stand-in for `@uirouter/core`'s `equals`; the default entries register core's own.
// oxlint-disable-next-line anti-slop/no-object-parameters -- structural equality compares arbitrary param objects
const equalKeys = (left: object, right: object): boolean => {
  // SAFETY: two non-null objects compared key by key
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- dynamic param record comparison
  const one = left as Record<string, unknown>;
  // SAFETY: two non-null objects compared key by key
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- dynamic param record comparison
  const two = right as Record<string, unknown>;
  // A plain object, as core's: a key `Object.prototype` carries (`toString`) reads as seen.
  const keys: Record<string, boolean> = {};

  for (const key in one) {
    if (!deepEquals(one[key], two[key])) return false;
    keys[key] = true;
  }

  for (const key in two) {
    if (!keys[key]) return false;
  }

  return true;
};

// oxlint-disable-next-line anti-slop/no-object-parameters -- structural equality compares arbitrary param objects
const tagOf = (value: object): string => Object.prototype.toString.call(value);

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

  const leftTag = tagOf(left);
  const rightTag = tagOf(right);

  if (leftTag === '[object Date]' || rightTag === '[object Date]') {
    return (
      leftTag === rightTag &&
      // SAFETY: both tagged `[object Date]`, as core's `isDate` checks
      (left as Date).getTime() === (right as Date).getTime()
    );
  }

  if (leftTag === '[object RegExp]' || rightTag === '[object RegExp]') {
    return (
      leftTag === rightTag &&
      RegExp.prototype.toString.call(left) ===
        RegExp.prototype.toString.call(right)
    );
  }

  return equalKeys(left, right);
};

/**
 * Deep structural compare matching `@uirouter/core`'s `equals`: arrays, Date by
 * `getTime`, RegExp by source and flags, NaN, and plain objects key by key.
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
