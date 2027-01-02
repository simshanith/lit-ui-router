import {
  OpenTui,
  OpenTuiCommand,
  OpenTuiSubscription,
} from '@effect/ui-opentui';
import type { LedgerVersion } from '@tools/release-ledger';
import { Effect, Schema, Stream, SubscriptionRef } from 'effect';
import { Command, Subscription, UiSchema } from 'effect/ui';
import { errorRef, go, pendingRef, routeRef } from 'ui-router-effect';

import { releasedAt } from './ledger.ts';
import { Page, settledPage } from './page.ts';
import { NotInLedger, Router } from './router.ts';

const Message = UiSchema.TaggedEnum({
  MovedCursor: { index: Schema.Number },
  PressedOpen: {},
  PressedBack: {},
  PressedQuit: {},
  SettledRoute: { page: Schema.NullOr(Page) },
  ChangedPending: { pending: Schema.NullOr(Schema.String) },
  ChangedError: { error: Schema.NullOr(Schema.String) },
});

/** Starts a transition. `switch` interrupts an earlier `go`, which aborts its transition. */
export class Navigate extends Command.Service<Navigate>()(
  'ledger-tui/Navigate',
  {
    args: {
      to: Schema.String,
      params: Schema.Record(Schema.String, Schema.String),
    },
    mode: 'switch',
  },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const router = yield* Router;

      // The refs report how it went.
      return ({ to, params }) => go(router, to, params).pipe(Effect.ignore);
    }),
  );
}

const routeChanges = Subscription.make(
  'route',
  Stream.unwrap(
    Effect.map(Router, (router) => SubscriptionRef.changes(routeRef(router))),
  ).pipe(
    Stream.map((route) => Message.SettledRoute({ page: settledPage(route) })),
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

const isNotInLedger = Schema.is(NotInLedger);

const errorChanges = Subscription.make(
  'error',
  Stream.unwrap(
    Effect.map(Router, (router) => SubscriptionRef.changes(errorRef(router))),
  ).pipe(
    Stream.map((rejection) => {
      if (!rejection) return Message.ChangedError({ error: null });

      const detail: unknown = rejection.detail;

      return Message.ChangedError({
        error: isNotInLedger(detail) ? detail.message : 'Could not load this',
      });
    }),
  ),
);

/** The rows the cursor moves over. */
const rowsOf = (page: Page | null): readonly LedgerVersion[] => {
  if (page?._tag === 'Packages') return page.latest;

  return page?._tag === 'Package' ? page.releases : [];
};

/** Where the cursor lands on `page`: on the row `left` was opened from, else the top. */
const cursorOn = (page: Page | null, left: Page | null): number => {
  const rows = rowsOf(page);

  if (left?._tag === 'Package') {
    return Math.max(
      rows.findIndex(({ name }) => name === left.name),
      0,
    );
  }

  if (left?._tag === 'Release') {
    return Math.max(
      rows.findIndex(({ version }) => version === left.release.version),
      0,
    );
  }

  return 0;
};

/** What Enter opens from `page`. */
const openTarget = (
  page: Page | null,
  row: LedgerVersion,
): { to: string; params: Record<string, string> } =>
  page?._tag === 'Packages'
    ? { to: 'packages.package', params: { name: row.name } }
    : { to: '.release', params: { version: row.version } };

const day = (row: LedgerVersion) => releasedAt(row).slice(0, 10);

const option = (page: Page, row: LedgerVersion) => ({
  name: page._tag === 'Packages' ? `${row.name}  ${row.version}` : row.version,
  description: `${row.status} ${day(row)}`,
});

/** One release's facts, a label and a value each. */
const facts = ({ release, distTags }: Extract<Page, { _tag: 'Release' }>) => [
  ['status', release.status],
  ['npm', `${release.npm_state} ${release.npm_published_at ?? ''}`],
  ['dist-tags', distTags.join(', ') || 'none'],
  ['github', `${release.gh_state} ${release.gh_published_at ?? ''}`],
  ['commit', release.git_sha ?? 'untagged'],
  ['deprecated', release.npm_deprecated ?? 'no'],
];

const titleOf = (page: Page | null): string => {
  if (page?._tag === 'Package') return page.name;

  if (page?._tag === 'Release') {
    return `${page.release.name}@${page.release.version}`;
  }

  return 'Release ledger';
};

const statusLine = (model: {
  readonly pending: string | null;
  readonly error: string | null;
}): string => {
  if (model.pending !== null) return `Loading ${model.pending}…`;

  return model.error ?? 'enter open  esc back  q quit';
};

export const App = OpenTui.component({
  name: 'LedgerTui',
  model: Schema.Struct({
    page: Schema.NullOr(Page),
    cursor: Schema.Number,
    pending: Schema.NullOr(Schema.String),
    error: Schema.NullOr(Schema.String),
  }),
  message: Message,
}).make({
  init: () => ({ page: null, cursor: 0, pending: null, error: null }),
  update: {
    MovedCursor: ($, { index }) => $.evolve({ cursor: index }),
    PressedOpen: ($) => {
      const row = rowsOf($.model.page)[$.model.cursor];

      return row
        ? $.run(Navigate.make(openTarget($.model.page, row)))
        : $.model;
    },
    PressedBack: ($) => {
      const { page } = $.model;

      if (page?._tag === 'Packages') return $.model;

      // A first deep link that failed left the router on no state, which has no parent.
      return $.run(
        Navigate.make({ to: page === null ? 'packages' : '^', params: {} }),
      );
    },
    PressedQuit: ($) => $.run(OpenTuiCommand.quit()),
    SettledRoute: ($, { page }) =>
      $.evolve({ page, cursor: cursorOn(page, $.model.page) }),
    ChangedPending: ($, { pending }) => $.evolve({ pending }),
    ChangedError: ($, { error }) => $.evolve({ error }),
  },
  subscriptions: () => [
    routeChanges,
    pendingChanges,
    errorChanges,
    OpenTuiSubscription.shortcuts([
      { key: 'return', message: Message.PressedOpen() },
      { key: 'right', message: Message.PressedOpen() },
      { key: 'escape', message: Message.PressedBack() },
      { key: 'backspace', message: Message.PressedBack() },
      { key: 'left', message: Message.PressedBack() },
      { key: 'q', message: Message.PressedQuit() },
    ]),
  ],
  view: (h, model) => {
    const { page } = model;

    return h.box
      .style({
        border: true,
        flexDirection: 'column',
        flexGrow: 1,
        paddingLeft: 1,
        paddingRight: 1,
      })
      .title(titleOf(page))
      .children(
        page?._tag === 'Release'
          ? h.box
              .style({ flexDirection: 'column', flexGrow: 1 })
              .children(
                facts(page).map(([label, value]) =>
                  h.text.key(label).children(`${label.padEnd(11)}${value}`),
                ),
              )
          : h.select
              // A new list is a new element, so its scroll offset starts over.
              .key(titleOf(page))
              .style({ flexGrow: 1 })
              .options(page ? rowsOf(page).map((row) => option(page, row)) : [])
              .selectedIndex(model.cursor)
              .focused(true)
              .on('selectionChanged', ({ index }) =>
                Message.MovedCursor({ index }),
              ),
        h.text(statusLine(model)),
      );
  },
});
