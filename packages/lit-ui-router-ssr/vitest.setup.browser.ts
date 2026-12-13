// The browser lane: lit's hydrate support installs through `globalThis.litElementHydrateSupport`, which `lit-element` reads once at module evaluation, so it comes before anything reaches `lit`.
import '@lit-labs/ssr-client/lit-element-hydrate-support.js';
import {
  assertLitMajor,
  silenceLitDevModeBanner,
} from '@tools/lit-test-env/setup.ts';

silenceLitDevModeBanner();

// A real click's native navigation would load a server path into the tester frame; bubble-phase, so the router's own handler decides first.
window.addEventListener('click', (event) => {
  event.preventDefault();
});

// @lit-labs/ssr 4 needs lit 3, so this package has no lit 2 compat lane.
await import('lit');

assertLitMajor('3');

export {};
