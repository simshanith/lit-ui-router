// The line and column of the `throw` below are what vite-prerender-build.test.ts looks for in the stack.
export const fail = (): never => {
  throw new Error('thrown while prerendering');
};
