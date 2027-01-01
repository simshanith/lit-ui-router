import { hashLocationPlugin } from '@uirouter/core';
import { Effect, Layer } from 'effect';
import { BrowserHost } from 'effect/ui/html';

import { App, appProps } from './app.ts';
import { ModelViewerLibrary } from './model-viewer.ts';
import { createRouter, Observed, Router } from './router.ts';
import { StarsApi } from './stars.ts';

const hashRouter = () => {
  const router = createRouter();

  router.plugin(hashLocationPlugin);
  // Logs each transition to the console.
  router.trace.enable('TRANSITION');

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
