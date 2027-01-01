import { Effect, Schema, Stream, SubscriptionRef } from 'effect';
import { Command, Subscription, UiSchema } from 'effect/ui';
import { Html } from 'effect/ui/html';
import { errorRef, go, pendingRef, routeRef } from 'ui-router-effect';

import { Observed, Router } from './router.ts';
import { SettledPage, settledPage } from './settled-page.ts';

const Message = UiSchema.TaggedEnum({
  ClickedLink: { starId: Schema.NullOr(Schema.String) },
  SettledRoute: { page: Schema.NullOr(SettledPage) },
  ChangedPending: { pending: Schema.NullOr(Schema.String) },
  ChangedError: { error: Schema.NullOr(Schema.String) },
  TickedObserved: { seconds: Schema.NullOr(Schema.Number) },
});

type Message = typeof Message.Type;

/** Go to the star list, or to a star in it. `switch` interrupts an earlier `go`, which aborts its transition. */
export class Navigate extends Command.Service<Navigate>()('Navigate', {
  args: { starId: Schema.NullOr(Schema.String) },
  mode: 'switch',
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const router = yield* Router;

      return ({ starId }) =>
        (starId === null
          ? go(router, 'stars')
          : go(router, 'stars.star', { starId })
        ).pipe(
          // The refs below report how it went, for url changes too.
          Effect.ignore,
        );
    }),
  );
}

const routeChanges = Subscription.make(
  'route',
  Stream.unwrap(
    Effect.map(Router, (router) =>
      SubscriptionRef.changes(routeRef(router)).pipe(
        Stream.map((route) =>
          Message.SettledRoute({ page: settledPage(router, route) }),
        ),
      ),
    ),
  ),
);

const pendingChanges = Subscription.make(
  'pending',
  Stream.unwrap(
    Effect.map(Router, (router) => SubscriptionRef.changes(pendingRef(router))),
  ).pipe(
    Stream.map((transition) =>
      Message.ChangedPending({
        pending: transition
          ? String(transition.params().starId ?? 'the star list')
          : null,
      }),
    ),
  ),
);

const errorChanges = Subscription.make(
  'error',
  Stream.unwrap(
    Effect.map(Router, (router) => SubscriptionRef.changes(errorRef(router))),
  ).pipe(
    Stream.map((rejection) =>
      Message.ChangedError({
        error: rejection
          ? rejection.detail instanceof Error
            ? rejection.detail.message
            : rejection.message
          : null,
      }),
    ),
  ),
);

const observedChanges = Subscription.make(
  'observed',
  Stream.unwrap(Effect.map(Observed, SubscriptionRef.changes)).pipe(
    Stream.map((seconds) => Message.TickedObserved({ seconds })),
  ),
);

/** A real link, so it can be copied or opened in a tab; a plain click goes through `go`. */
const routeLink = (
  h: Html.H<Message>,
  href: string,
  starId: string | null,
  current: boolean,
) =>
  h.a
    .attr('href', href)
    .attr('aria-current', current ? 'page' : undefined)
    .on(
      'click',
      ({ meta, ctrl, shift, alt }) =>
        meta || ctrl || shift || alt
          ? undefined
          : Message.ClickedLink({ starId }),
      { preventDefault: true },
    );

const starDetail = (
  h: Html.H<Message>,
  { star, fact }: NonNullable<SettledPage['open']>,
  observed: number | null,
) =>
  h.article.children(
    h.h2(star.name),
    h.p.class('muted').children(star.constellation),
    h.dl.children(
      h.dt('Spectral class'),
      h.dd(star.spectralClass),
      h.dt('Distance'),
      h.dd(star.distance),
    ),
    h.p(fact),
    h.p.class('muted').children(`Observed for ${observed ?? 0}s`),
  );

export const App = Html.component({
  name: 'App',
  model: Schema.Struct({
    page: Schema.NullOr(SettledPage),
    pending: Schema.NullOr(Schema.String),
    error: Schema.NullOr(Schema.String),
    observed: Schema.NullOr(Schema.Number),
  }),
  message: Message,
}).make({
  init: () => ({ page: null, pending: null, error: null, observed: null }),
  update: {
    // Clears the error here: a click on the open star starts no transition, so errorRef keeps its value.
    ClickedLink: ($, { starId }) =>
      $.evolve({ error: null }).run(Navigate.make({ starId })),
    SettledRoute: ($, { page }) => $.evolve({ page }),
    ChangedPending: ($, { pending }) => $.evolve({ pending }),
    ChangedError: ($, { error }) => $.evolve({ error }),
    TickedObserved: ($, { seconds }) => $.evolve({ observed: seconds }),
  },
  subscriptions: () => [
    routeChanges,
    pendingChanges,
    errorChanges,
    observedChanges,
  ],
  view: (h, { page, pending, error, observed }) =>
    h.main.children(
      h.h1('Hello Galaxy'),
      h.p
        .class('status')
        .attr('role', 'status')
        .children(pending === null ? '' : `Loading ${pending}…`),
      error === null
        ? null
        : h.p.class('error').attr('role', 'alert').children(error),
      // A bad url on the first load leaves no page to go back to.
      page === null && error !== null
        ? h.button
            .attr('type', 'button')
            .on('click', Message.ClickedLink({ starId: null }))
            .children('Show all stars')
        : null,
      page === null
        ? null
        : h.div
            .class('columns')
            .children(
              h.nav
                .attr('aria-label', 'Stars')
                .children(
                  routeLink(
                    h,
                    page.listHref,
                    null,
                    page.open === null,
                  ).children('All stars'),
                  h.ul(
                    page.stars.map(({ id, name, href }) =>
                      h.li
                        .key(id)
                        .children(
                          routeLink(
                            h,
                            href,
                            id,
                            page.open?.star.id === id,
                          ).children(name),
                        ),
                    ),
                  ),
                ),
              page.open === null
                ? h.p.class('muted').children('Select a star from the list')
                : starDetail(h, page.open, observed),
            ),
    ),
});
