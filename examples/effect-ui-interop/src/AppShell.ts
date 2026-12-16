import { Command, Subscription, UiSchema } from '@effect/ui';
import { Html } from '@effect/ui/html';
import { Effect, Schema, Stream, SubscriptionRef } from 'effect';
import { UIRouterLit } from 'lit-ui-router/runtime';
import { pendingRef, routeRef, snapshotRoute } from 'ui-router-effect';

import { readStationId, STATIONS } from './data.js';
import { asEffectRouter, go, RouterService } from './router.js';

const isRouter = (value: unknown): value is UIRouterLit =>
  value instanceof UIRouterLit;

const RouterSchema = Schema.declare(isRouter);

const LitRouterIsland = Html.customElement({
  tag: 'lit-router-island',
  properties: {
    router: RouterSchema,
  },
});

// Pure `init` and `view` have no Effect context, so the router also arrives via props alongside `RouterService`.
const AppShellProps = Schema.Struct({
  router: RouterSchema,
});

const AppShellModel = Schema.Struct({
  routeName: Schema.String,
  stationId: Schema.NullOr(Schema.String),
  pendingTarget: Schema.NullOr(Schema.String),
  lastError: Schema.NullOr(Schema.String),
  transitionCount: Schema.Number,
});

const AppShellMessage = UiSchema.TaggedEnum({
  ClickedNav: {
    state: Schema.String,
    stationId: Schema.NullOr(Schema.String),
  },
  ChangedRoute: {
    name: Schema.String,
    stationId: Schema.NullOr(Schema.String),
  },
  ChangedPending: {
    target: Schema.NullOr(Schema.String),
  },
  SucceededNavigate: {},
  FailedNavigate: {
    reason: Schema.String,
  },
});

type AppShellMessageType = typeof AppShellMessage.Type;

export class Navigate extends Command.Service<Navigate>()('router/Navigate', {
  args: {
    state: Schema.String,
    stationId: Schema.NullOr(Schema.String),
  },
  success: AppShellMessage,
  mode: 'switch',
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const router = yield* RouterService;

      return ({ state, stationId }) =>
        go(router, state, stationId === null ? undefined : { stationId }).pipe(
          Effect.catchTag('TransitionSuperseded', () => Effect.void),
          Effect.catchTag('TransitionAborted', () => Effect.void),
          Effect.match({
            onSuccess: () => AppShellMessage.SucceededNavigate(),
            onFailure: (error) =>
              AppShellMessage.FailedNavigate({ reason: error.message }),
          }),
        );
    }),
  );
}

const routeSubscription = Subscription.make(
  'ui-router-route',
  Stream.unwrap(
    Effect.gen(function* () {
      const router = yield* RouterService;

      return SubscriptionRef.changes(routeRef(asEffectRouter(router)));
    }),
  ).pipe(
    Stream.map((snapshot) =>
      AppShellMessage.ChangedRoute({
        name: snapshot.current?.name ?? '',
        stationId: readStationId(snapshot.params),
      }),
    ),
  ),
);

const pendingSubscription = Subscription.make(
  'ui-router-pending',
  Stream.unwrap(
    Effect.gen(function* () {
      const router = yield* RouterService;

      return SubscriptionRef.changes(pendingRef(asEffectRouter(router)));
    }),
  ).pipe(
    Stream.map((transition) =>
      AppShellMessage.ChangedPending({
        target: transition?.to().name ?? null,
      }),
    ),
  ),
);

interface NavTarget {
  readonly label: string;
  readonly state: string;
  readonly stationId: string | null;
}

const NAV_TARGETS: readonly NavTarget[] = [
  { label: 'Overview', state: 'overview', stationId: null },
  ...STATIONS.map((station) => ({
    label: station.name,
    state: 'station',
    stationId: station.id,
  })),
  { label: 'Alerts', state: 'alerts', stationId: null },
];

const isTargetActive = (
  routeName: string,
  stationId: string | null,
  target: NavTarget,
): boolean => routeName === target.state && stationId === target.stationId;

const NavButton = (
  h: Html.H<AppShellMessageType>,
  target: NavTarget,
  active: boolean,
) =>
  h.button
    .attr('type', 'button')
    .attr('aria-current', active ? 'page' : undefined)
    .class(active ? 'active' : '')
    .on(
      'click',
      AppShellMessage.ClickedNav({
        state: target.state,
        stationId: target.stationId,
      }),
    )
    .children(target.label);

export const AppShell = Html.component({
  name: 'AppShell',
  props: AppShellProps,
  model: AppShellModel,
  message: AppShellMessage,
}).make({
  init: ($) => {
    const initial = snapshotRoute(asEffectRouter($.props.router));

    return {
      routeName: initial.current?.name ?? '',
      stationId: readStationId(initial.params),
      pendingTarget: null,
      lastError: null,
      transitionCount: 0,
    };
  },
  update: {
    ClickedNav: ($, { state, stationId }) =>
      $.evolve({ lastError: null }).run(Navigate.make({ state, stationId })),
    ChangedRoute: ($, { name, stationId }) => {
      const changed =
        name !== $.model.routeName || stationId !== $.model.stationId;

      return $.evolve({
        routeName: name,
        stationId,
        lastError: null,
        transitionCount: (count) => (changed ? count + 1 : count),
      });
    },
    ChangedPending: ($, { target }) => $.evolve({ pendingTarget: target }),
    SucceededNavigate: ($) => $.evolve({ lastError: null }),
    FailedNavigate: ($, { reason }) => $.evolve({ lastError: reason }),
  },
  subscriptions: () => [routeSubscription, pendingSubscription],
  view: (h, model) =>
    h.main.children(
      h.h1('Effect UI + UI-Router Interop'),
      h.p
        .class('subtitle')
        .children(
          'One ui-router-runtime router owns the state tree and browser URL; @effect/ui subscribes via ui-router-effect and drives navigation with a Command.',
        ),
      h.section.class('shell-card').children(
        h.p
          .class('section-kicker')
          .children(
            '@effect/ui shell (Command navigation + Subscription state)',
          ),
        h.nav
          .class('nav')
          .attr('aria-label', 'Effect UI navigation')
          .children(
            ...NAV_TARGETS.map((target) =>
              NavButton(
                h,
                target,
                isTargetActive(model.routeName, model.stationId, target),
              ),
            ),
          ),
        h.div
          .class('status-row')
          .children(
            h.span.class('pill').children('State: ', h.code(model.routeName)),
            model.stationId !== null
              ? h.span
                  .class('pill')
                  .children('stationId: ', h.code(model.stationId))
              : null,
            h.span
              .class('pill')
              .children(
                'Settled transitions: ',
                h.code(String(model.transitionCount)),
              ),
            model.pendingTarget !== null
              ? h.span
                  .class('pill pending')
                  .attr('role', 'status')
                  .children(`Transitioning to ${model.pendingTarget}…`)
              : null,
            model.lastError !== null
              ? h.span
                  .class('pill error')
                  .attr('role', 'alert')
                  .children(`Navigation failed: ${model.lastError}`)
              : null,
          ),
      ),
      LitRouterIsland(h).router(h.props.router),
      h.p
        .class('footnote')
        .children(
          'Station routes simulate a 240 ms async onEnter hook so pendingRef lights up in the @effect/ui shell while the transition is in flight.',
        ),
    ),
});
