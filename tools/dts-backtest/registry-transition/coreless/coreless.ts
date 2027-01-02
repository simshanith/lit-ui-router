// ../runtime's consumer, in a program without @uirouter/core.
// @ts-expect-error -- proves this program has no core: the directive is unused, and fails, once it resolves
export type Core = import('@uirouter/core').UIRouter;
