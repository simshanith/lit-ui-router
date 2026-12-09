// The console methods dev-warn.ts and the runtime's default error handler
// call, absent from the DOM-free ES2022 lib this graph compiles against. It
// merges with node's Console in the test graph, and
// tsconfig.runtime-globals.json withdraws it as it does fetch.globals.d.ts, so
// node's real console checks the same call sites there.

interface Console {
  warn(message: string, ...details: string[]): void;
  error(...data: unknown[]): void;
}

// oxlint-disable-next-line no-var -- merges with node's own `var console` in the test graph
declare var console: Console;
