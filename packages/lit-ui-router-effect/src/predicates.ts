// Local: importing core's isFunction bundles @uirouter/core into a lit-ui-router/runtime app.
/** @internal */
export const isFunction = (
  value: unknown,
  // oxlint-disable-next-line anti-slop/no-unknown-returns -- narrows to any callable
): value is (...args: never[]) => unknown => typeof value === 'function';
