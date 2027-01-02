import * as BackHandler from '@effect/ui-native/kit/BackHandler';
import * as Linking from '@effect/ui-native/kit/Linking';
import * as Native from '@effect/ui-native/Native';
import { Effect, Schema, Stream, SubscriptionRef } from 'effect';
import { Command, Component, Subscription, UiSchema } from 'effect/ui';
import {
  errorRef,
  go,
  readResolve,
  routeRef,
  type TypedRouteSnapshot,
} from 'ui-router-effect';

import { Catalog, OpenStar, StarNotFound } from './router.ts';
import { Routing } from './routing.ts';
import { linkedUrl, SessionStorage } from './session.ts';
import { Star } from './stars.ts';

/** What the screen draws for a settled route. */
const Screen = UiSchema.TaggedEnum({
  Stars: { stars: Schema.Array(Star) },
  Star: { star: Star },
  Astronaut: {},
});

type Screen = typeof Screen.Type;

const Message = UiSchema.TaggedEnum({
  PressedBack: {},
  PressedStar: { starId: Schema.String },
  OpenedLink: { link: Schema.String },
  SettledRoute: {
    screen: Schema.NullOr(Screen),
    canGoBack: Schema.Boolean,
  },
  ChangedError: { error: Schema.NullOr(Schema.String) },
});

type Message = typeof Message.Type;

const screenOf = ({
  includes,
  transition,
}: TypedRouteSnapshot): Screen | null => {
  if (!transition) return null;

  if (includes('galaxy.astronaut')) return Screen.Astronaut();

  const injector = transition.injector();

  return includes('galaxy.stars.star')
    ? Screen.Star({ star: readResolve(injector, OpenStar) })
    : Screen.Stars({ stars: [...readResolve(injector, Catalog)] });
};

/** The previous entry, or out of the app when there is none. */
class GoBack extends Command.Service<GoBack>()('hellogalaxy/GoBack') {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const { location, router } = yield* Routing;
      const storage = yield* SessionStorage;
      const device = yield* Native.Device;

      return () =>
        Effect.suspend(() => {
          if (location.back()) return Effect.void;

          // Leaving with Back ends the session, so the next launch starts fresh. Android keeps the process, where a navigation still loading would save it again.
          router.globals.transition?.abort();
          storage.clear();

          return BackHandler.exit;
        }).pipe(Effect.provideService(Native.Device, device));
    }),
  );
}

class OpenStarPage extends Command.Service<OpenStarPage>()(
  'hellogalaxy/OpenStarPage',
  { args: { starId: Schema.String }, mode: 'switch' },
) {
  static readonly layer = this.toLayer(
    Effect.map(
      Routing,
      ({ router }) =>
        ({ starId }) =>
          // The refs report how it went.
          Effect.ignore(go(router, 'galaxy.stars.star', { starId })),
    ),
  );
}

/** A link that arrives while the app runs is a new entry, so Back returns to where the user was. */
class OpenLink extends Command.Service<OpenLink>()('hellogalaxy/OpenLink', {
  args: { link: Schema.String },
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      Routing,
      ({ router }) =>
        ({ link }) =>
          Effect.sync(() => {
            const url = linkedUrl(router, link);

            if (url !== null) router.urlService.url(url, false);
          }),
    ),
  );
}

const routeChanges = Subscription.make(
  'route',
  Stream.unwrap(
    Effect.map(Routing, ({ router, location }) =>
      SubscriptionRef.changes(routeRef(router)).pipe(
        Stream.map((route) =>
          Message.SettledRoute({
            screen: screenOf(route),
            canGoBack: location.canGoBack,
          }),
        ),
      ),
    ),
  ),
);

const errorChanges = Subscription.make(
  'error',
  Stream.unwrap(
    Effect.map(Routing, ({ router }) =>
      SubscriptionRef.changes(errorRef(router)),
    ),
  ).pipe(
    Stream.map((rejection) => {
      if (!rejection) return Message.ChangedError({ error: null });

      const detail: unknown = rejection.detail;

      return Message.ChangedError({
        error: Schema.is(StarNotFound)(detail)
          ? detail.message
          : 'Could not load this page',
      });
    }),
  ),
);

export const App = Native.component({
  name: 'App',
  props: Schema.Struct({}),
  model: Schema.Struct({
    screen: Schema.NullOr(Screen),
    canGoBack: Schema.Boolean,
    error: Schema.NullOr(Schema.String),
  }),
  message: Message,
})
  .make({
    init: () => ({ screen: null, canGoBack: false, error: null }),
    update: {
      PressedBack: ($) => $.run(GoBack.make()),
      PressedStar: ($, { starId }) => $.run(OpenStarPage.make({ starId })),
      OpenedLink: ($, { link }) => $.run(OpenLink.make({ link })),
      SettledRoute: ($, { screen, canGoBack }) =>
        $.evolve({ screen, canGoBack }),
      ChangedError: ($, { error }) => $.evolve({ error }),
    },
    subscriptions: () => [
      routeChanges,
      errorChanges,
      // Takes every press: the history decides when it is dispatched, and GoBack runs the default when there is no entry.
      BackHandler.onPress(Message.PressedBack()),
      Linking.onURL((link) => Message.OpenedLink({ link })),
    ],
    view: (h, { screen, canGoBack, error }) =>
      h.view.children(
        canGoBack
          ? h.view
              .prop('testID', 'back')
              .prop('role', 'button')
              .on('press', Message.PressedBack())
              .children(h.text.children('Back'))
          : null,
        error === null ? null : h.text.prop('testID', 'error').children(error),
        screen === null
          ? null
          : Screen.match(screen, {
              Stars: ({ stars }) =>
                h.view.children(
                  h.text.prop('testID', 'title').children('Milky Way stars'),
                  ...stars.map(({ id, name }) =>
                    h.view
                      .key(id)
                      .prop('testID', `star-${id}`)
                      .on('press', Message.PressedStar({ starId: id }))
                      .children(h.text.children(name)),
                  ),
                ),
              Star: ({ star }) =>
                h.view.children(
                  h.text.prop('testID', 'title').children(star.name),
                  h.text.children(star.funFact),
                ),
              Astronaut: () =>
                h.text
                  .prop('testID', 'title')
                  .children('Someone is exploring out here too'),
            }),
      ),
  })
  .pipe(
    Component.provide(GoBack.layer),
    Component.provide(OpenStarPage.layer),
    Component.provide(OpenLink.layer),
  );
