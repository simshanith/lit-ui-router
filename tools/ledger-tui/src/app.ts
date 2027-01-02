import {
  OpenTui,
  OpenTuiCommand,
  OpenTuiSubscription,
} from '@effect/ui-opentui';
import { Effect, Schema, Stream, SubscriptionRef } from 'effect';
import { Command, Subscription, UiSchema } from 'effect/ui';
import { errorRef, go, pendingRef, routeRef } from 'ui-router-effect';

import type { Release } from './ledger.ts';
import { Page, settledPage } from './page.ts';
import { NotFound, Router } from './router.ts';
import { SourceError } from './sources.ts';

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

const isWorded = Schema.is(Schema.Union([NotFound, SourceError]));

const errorChanges = Subscription.make(
  'error',
  Stream.unwrap(
    Effect.map(Router, (router) => SubscriptionRef.changes(errorRef(router))),
  ).pipe(
    Stream.map((rejection) => {
      if (!rejection) return Message.ChangedError({ error: null });

      const detail: unknown = rejection.detail;

      return Message.ChangedError({
        error: isWorded(detail) ? detail.message : 'Could not load this',
      });
    }),
  ),
);

/** A row of a list, and the params of what Enter opens from it. */
interface Row {
  readonly key: string;
  readonly label: string;
  readonly release: Release;
}

/** The rows the cursor moves over. */
const rowsOf = (page: Page | null): readonly Row[] => {
  if (page?._tag === 'Packages') {
    return page.packages.map(({ name, latest }) => ({
      key: name,
      label: `${name}  ${latest.version}`,
      release: latest,
    }));
  }

  if (page?._tag === 'Package') {
    return page.entry.releases.map((release) => ({
      key: release.version,
      label: release.version,
      release,
    }));
  }

  return [];
};

/** The row that opens `page`. */
const keyOf = (page: Page | null): string | undefined => {
  if (page?._tag === 'Package') return page.entry.name;

  return page?._tag === 'Release' ? page.release.version : undefined;
};

/** Where the cursor lands on `page`: on the row `left` was opened from, else the top. */
const cursorOn = (page: Page | null, left: Page | null): number =>
  Math.max(
    rowsOf(page).findIndex(({ key }) => key === keyOf(left)),
    0,
  );

/** What Enter opens from `page`. */
const openTarget = (
  page: Page | null,
  { key }: Row,
): { to: string; params: Record<string, string> } =>
  page?._tag === 'Packages'
    ? { to: 'packages.package', params: { name: key } }
    : { to: '.release', params: { version: key } };

const option = ({ label, release }: Row) => ({
  name: label,
  description: `${release.deprecated ? 'deprecated, ' : ''}on npm ${release.publishedAt.slice(0, 10)}`,
});

/** One release's facts, a label and a value each. */
const facts = ({
  release: { status, conflicts, npm, github, tag },
}: Extract<Page, { _tag: 'Release' }>) => [
  ['status', [status, ...conflicts].join(' ')],
  ['npm', npm ? `${npm.state} ${npm.publishedAt}` : 'absent'],
  [
    'dist-tags',
    npm?.distTags === null ? 'not read' : npm?.distTags.join(', ') || 'none',
  ],
  ['github', github ? `${github.state} ${github.publishedAt}` : 'none'],
  ['commit', tag?.sha ?? 'untagged'],
  ['deprecated', npm?.deprecated ?? 'no'],
];

const titleOf = (page: Page | null): string => {
  if (page?._tag === 'Package') return page.entry.name;

  if (page?._tag === 'Release') {
    return `${page.release.name}@${page.release.version}`;
  }

  return 'Release ledger';
};

const statusLine = (model: {
  readonly page: Page | null;
  readonly pending: string | null;
  readonly error: string | null;
}): string => {
  if (model.pending !== null) return `Loading ${model.pending}…`;

  if (model.error === null) return 'enter open  esc back  q quit';

  // With no page behind the error, Esc asks for the list again.
  return model.page ? model.error : `${model.error}  (esc for the list)`;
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
              .options(rowsOf(page).map(option))
              .selectedIndex(model.cursor)
              .focused(true)
              .on('selectionChanged', ({ index }) =>
                Message.MovedCursor({ index }),
              ),
        h.text(statusLine(model)),
      );
  },
});
