import type { UIRouter } from '@uirouter/core';
import { Effect, Schema, Stream, SubscriptionRef } from 'effect';
import { Command, Component, Mount, Subscription, UiSchema } from 'effect/ui';
import { Html } from 'effect/ui/html';
import { errorRef, go, pendingRef, routeRef } from 'ui-router-effect';

import { ModelViewer } from './model-viewer.ts';
import { isStarNotFound, Observed, Router } from './router.ts';
import { SettledPage, settledPage } from './settled-page.ts';
import { spectralColor, type Star } from './stars.ts';

/** Where a link goes. */
const Target = UiSchema.TaggedEnum({
  Stars: {},
  Star: { starId: Schema.String },
  Astronaut: {},
});

type Target = typeof Target.Type;

const Message = UiSchema.TaggedEnum({
  ClickedLink: { target: Target },
  SettledRoute: { page: Schema.NullOr(SettledPage) },
  ChangedPending: { pending: Schema.NullOr(Schema.String) },
  ChangedError: { error: Schema.NullOr(Schema.String) },
  TickedObserved: { seconds: Schema.NullOr(Schema.Finite) },
});

type Message = typeof Message.Type;

/** Go to a link's target. `switch` interrupts an earlier `go`, which aborts its transition. */
class Navigate extends Command.Service<Navigate>()('hellogalaxy/Navigate', {
  args: { target: Target },
  mode: 'switch',
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const router = yield* Router;

      return ({ target }) =>
        Target.match(target, {
          Stars: () => go(router, 'galaxy.stars'),
          Star: ({ starId }) => go(router, 'galaxy.stars.star', { starId }),
          Astronaut: () => go(router, 'galaxy.astronaut'),
        }).pipe(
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
      Message.ChangedPending({ pending: transition?.to().name ?? null }),
    ),
  ),
);

const errorChanges = Subscription.make(
  'error',
  Stream.unwrap(
    Effect.map(Router, (router) => SubscriptionRef.changes(errorRef(router))),
  ).pipe(
    Stream.map((rejection) => {
      if (!rejection) return Message.ChangedError({ error: null });

      const detail: unknown = rejection.detail;

      // Only a failure the app names is worded for the reader; a defect's text is not.
      return Message.ChangedError({
        error: isStarNotFound(detail)
          ? detail.message
          : 'Could not load this page',
      });
    }),
  ),
);

const observedChanges = Subscription.make(
  'observed',
  Stream.unwrap(Effect.map(Observed, SubscriptionRef.changes)).pipe(
    Stream.map((seconds) => Message.TickedObserved({ seconds })),
  ),
);

/** The stacked (narrow) layout draws the detail below the list, so bring it into view, but only if it is off-screen. */
const RevealDetail = Mount.make('RevealDetail', {}, (node: HTMLElement) =>
  Effect.sync(() => {
    const { top, bottom } = node.getBoundingClientRect();

    if (top >= window.innerHeight || bottom <= 0) {
      node.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }

    return Component.noop;
  }),
);

/** A real link, so it can be copied or opened in a tab; a plain click goes through `go`. */
const routeLink = (
  h: Html.H<Message>,
  link: { href: string; target: Target; active: boolean; current: boolean },
) =>
  h.a
    .attr('href', link.href)
    .attr('aria-current', link.current ? 'page' : undefined)
    .class(link.active ? 'active' : '')
    .on(
      'click',
      ({ meta, ctrl, shift, alt }) =>
        meta || ctrl || shift || alt
          ? undefined
          : Message.ClickedLink({ target: link.target }),
      { preventDefault: true },
    );

const outsideLink = (h: Html.H<Message>, href: string, text: string) =>
  h.a.attrs({ href, target: '_blank', rel: 'noopener' }).children(text);

const starDetail = (h: Html.H<Message>, star: Star, observed: number | null) =>
  h.article
    // A new star is a new element, so it is revealed again.
    .key(star.id)
    .onMount(RevealDetail())
    .children(
      h.h3
        .style({ color: spectralColor(star.spectralClass) })
        .children(star.name),
      h.p.class('constellation').children(star.constellation),
      h.dl(
        h.dt('Spectral class'),
        h.dd(star.spectralClass),
        h.dt('Distance'),
        h.dd(star.distance),
        h.dt('Apparent magnitude'),
        h.dd(star.apparentMagnitude),
      ),
      h.p.class('fact').children(star.funFact),
      h.p
        .class('observing')
        .children(`observing ${star.id} for ${observed ?? 0}s`),
    );

const starsPage = (
  h: Html.H<Message>,
  { stars, open }: Extract<SettledPage, { _tag: 'Stars' }>,
  observed: number | null,
) =>
  h.div.class('container').children(
    h.div.class('list').children(
      h.h2('Milky Way stars'),
      h.ul(
        stars.map(({ star, href }) =>
          h.li.key(star.id).children(
            routeLink(h, {
              href,
              target: Target.Star({ starId: star.id }),
              active: open?.id === star.id,
              current: open?.id === star.id,
            }).children(
              h.span
                .class('dot')
                .style({ color: spectralColor(star.spectralClass) }),
              star.name,
            ),
          ),
        ),
      ),
    ),
    h.div
      .class('detail')
      .children(
        open === null
          ? h.p.class('hint').children('Select a star from the list')
          : starDetail(h, open, observed),
      ),
  );

const astronautPage = (h: Html.H<Message>) =>
  h.div.class('astronaut').children(
    h.h2('Someone is exploring out here too'),
    h.p('Drag to orbit the astronaut. Scroll to zoom.'),
    ModelViewer(h).attrs({
      src: 'https://modelviewer.dev/shared-assets/models/NeilArmstrong.glb',
      alt: "Neil Armstrong's Apollo 11 spacesuit, 3D scan",
      'camera-controls': '',
      'auto-rotate': '',
      ar: '',
      // Keeps one-finger vertical swipes scrolling the page
      'touch-action': 'pan-y',
    }),
    h.p
      .class('attribution')
      .children(
        outsideLink(
          h,
          'https://3d.si.edu/object/3d/neil-armstrong-spacesuit:d8c63ba6-4ebc-11ea-b77f-2e728ce88125',
          'Neil Armstrong Space Suit',
        ),
        ' provided by the Smithsonian Digitization Programs Office and the National Air and Space Museum. ',
        outsideLink(
          h,
          'https://www.si.edu/Termsofuse',
          'Usage Conditions Apply',
        ),
      ),
    h.p
      .class('attribution')
      .children(
        'Viewer backdrop: ',
        outsideLink(
          h,
          'https://science.nasa.gov/image-detail/web-first-images-release/',
          '“Cosmic Cliffs” in the Carina Nebula',
        ),
        ', James Webb Space Telescope — NASA, ESA, CSA, and STScI.',
      ),
  );

const AppProps = Schema.Struct({
  starsHref: Schema.String,
  astronautHref: Schema.String,
});

/** The section links' hrefs: the view is pure, so it takes them from the router as props. */
export const appProps = (router: UIRouter): typeof AppProps.Type => ({
  starsHref: router.stateService.href('galaxy.stars'),
  astronautHref: router.stateService.href('galaxy.astronaut'),
});

const whereabouts = (pending: string | null, onStars: boolean) => {
  if (pending !== null) return `Loading ${pending}…`;

  return onStars ? 'Under galaxy.stars' : 'Elsewhere in the galaxy';
};

export const App = Html.component({
  name: 'App',
  props: AppProps,
  model: Schema.Struct({
    page: Schema.NullOr(SettledPage),
    pending: Schema.NullOr(Schema.String),
    error: Schema.NullOr(Schema.String),
    observed: Schema.NullOr(Schema.Finite),
  }),
  message: Message,
})
  .make({
    init: () => ({ page: null, pending: null, error: null, observed: null }),
    update: {
      // Clears the error here: a click on the open star starts no transition, so errorRef keeps its value.
      ClickedLink: ($, { target }) =>
        $.evolve({ error: null }).run(Navigate.make({ target })),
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
    view: (h, { page, pending, error, observed }) => {
      const onStars = page !== null && SettledPage.guards.Stars(page);
      const onAstronaut = page !== null && SettledPage.guards.Astronaut(page);

      return h.main(
        h.h1('Hello Galaxy (Effect UI)'),
        h.p
          .class('tagline')
          .children('Nested states, one component — a tour of the Milky Way'),
        h.p
          .class(onStars ? 'here on-stars' : 'here')
          .attr('role', 'status')
          .children(whereabouts(pending, onStars)),
        error === null
          ? null
          : h.p.class('error').attr('role', 'alert').children(error),
        h.nav
          .class('sections')
          .attr('aria-label', 'Hello Galaxy (Effect UI)')
          .children(
            // Lit on the nested detail state too, where the star is the current page
            routeLink(h, {
              href: h.props.starsHref,
              target: Target.Stars(),
              active: onStars,
              current: onStars && page.open === null,
            }).children('Stars'),
            routeLink(h, {
              href: h.props.astronautHref,
              target: Target.Astronaut(),
              active: onAstronaut,
              current: onAstronaut,
            }).children('Astronaut'),
          ),
        page === null
          ? null
          : h.div.class('panel').children(
              SettledPage.match(page, {
                Stars: (stars) => starsPage(h, stars, observed),
                Astronaut: () => astronautPage(h),
              }),
            ),
        h.p
          .class('backdrop-credit')
          .children(
            'Backdrop: ',
            outsideLink(
              h,
              'https://science.nasa.gov/image-detail/ssc2006-02a-0/',
              'the Milky Way’s center in infrared',
            ),
            ' — NASA, JPL-Caltech, Susan Stolovy (SSC/Caltech) et al.',
          ),
      );
    },
  })
  .pipe(Component.provide(Navigate.layer));
