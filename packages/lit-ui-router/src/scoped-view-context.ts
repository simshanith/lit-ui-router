/** The state the server's enclosing `<ui-view>` renders for. A plain module slot, never an async context. */
let scoped: string | undefined;

/**
 * Returns the view context the innermost enclosing
 * {@link withViewContextSync | `withViewContextSync`} call scoped, or
 * `undefined` outside one.
 *
 * @internal
 */
export const getScopedViewContext = (): string | undefined => scoped;

/**
 * Runs `run` with `context` as the state a relative sref name resolves
 * against: the server twin of an enclosing `<ui-view>`'s `viewContext`, which
 * a server render has no element to seek. Restores the previous value when
 * `run` returns or throws.
 *
 * @param context - the name of the state the enclosing view renders for
 * @param run - the call the context is scoped to, consumed synchronously
 * @returns whatever `run` returned
 *
 * @internal
 */
export const withViewContextSync = <T>(
  context: string | undefined,
  run: () => T,
): T => {
  const previous = scoped;
  scoped = context;

  try {
    return run();
  } finally {
    scoped = previous;
  }
};
