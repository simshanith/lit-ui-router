import { Effect, Layer } from 'effect';
import { BrowserHost } from 'effect/ui/html';
import { hashLocationPlugin } from 'ui-router-runtime/location/hash';
import { tracePlugin } from 'ui-router-runtime/trace';

import { App, appProps } from './app.ts';
import { ModelViewerLibrary } from './model-viewer.ts';
import { createRouter, Observed, Router } from './router.ts';
import { StarsApi } from './stars.ts';

const hashRouter = () => {
  const router = createRouter();

  router.plugin(hashLocationPlugin);
  // Logs each transition to the console.
  router.plugin(tracePlugin).trace.enable('TRANSITION');

  return router;
};

const Main = Layer.unwrap(
  Effect.map(Router, (router) =>
    BrowserHost.mount(App, appProps(router), document.getElementById('root')!),
  ),
).pipe(
  Layer.provide(Router.layer(hashRouter)),
  Layer.provide([Observed.layer, StarsApi.layer, ModelViewerLibrary.layer]),
);

Layer.launch(Main).pipe(Effect.runFork);
