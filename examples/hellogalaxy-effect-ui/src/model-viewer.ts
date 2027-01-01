import { Context, Effect, Layer } from 'effect';
import { Html } from 'effect/ui/html';

/** `<model-viewer>`, as an element the view can draw. Its library is loaded by the astronaut state's resolve. */
export const ModelViewer = Html.customElement({
  tag: 'model-viewer',
  properties: {},
});

/** Loads the library that defines `<model-viewer>`. A service, so a test without a DOM can swap it. */
export class ModelViewerLibrary extends Context.Service<
  ModelViewerLibrary,
  { readonly load: Effect.Effect<void> }
>()('hellogalaxy/ModelViewerLibrary') {
  /** A dynamic import, so the bundler splits the library into its own chunk. */
  static readonly layer = Layer.succeed(ModelViewerLibrary, {
    load: Effect.promise(() => import('@google/model-viewer')).pipe(
      Effect.asVoid,
    ),
  });
}
