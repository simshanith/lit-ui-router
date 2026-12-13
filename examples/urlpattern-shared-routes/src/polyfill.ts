// Node before 24 and older browsers have no URLPattern. Import this first: the server module compiles its mount as it loads.
if (!('URLPattern' in globalThis)) await import('urlpattern-polyfill');

export {};
