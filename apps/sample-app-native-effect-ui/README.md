# sample-app-native-effect-ui

A proof that `ui-router-runtime` can route a native app: the three-level Hello
Galaxy (the star list, a star, an easter egg) from
[`examples/hellogalaxy-effect-ui`](../../examples/hellogalaxy-effect-ui/), drawn
with `@effect/ui-native` components and run on that package's fake device in
Node. It uses no browser, React Native or device SDK, and it has no build:
bundling it for a phone needs React Native.

It lives in `apps/` because it is a private workspace member with tests. The
folders in `examples/` install published packages with npm, and the router's
memory history is not published yet.

```sh
mise exec -- turbo run test --filter=sample-app-native-effect-ui
```

## How it works

- [`src/routing.ts`](./src/routing.ts) starts the router on the location from
  `ui-router-runtime/location/memory-history`, and saves the history after each
  navigation.
- [`src/session.ts`](./src/session.ts) picks the history a launch starts with.
- [`src/app.ts`](./src/app.ts) draws the page, and turns Back presses and
  incoming links into navigations.

## Navigation rules

- **Back** goes to the previous entry. With none left it closes the app and
  clears the saved session, so the next launch starts at the list: pressing Back
  on the first screen is how a user ends the session. It also cancels a screen
  still loading, which would otherwise save the session again, as Android keeps
  the process.
- **A refused Back** leaves the history and the screen as they were.
- **A link that launches the app** opens over the list, so Back leads there. A
  link to the list itself, with or without a trailing slash or a query, or to
  the parent that redirects there, has nothing behind it.
- **A link no state has**, or a malformed one, counts as no link. At launch the
  app restores the saved session, or opens the list when there is none; later
  the link does nothing.
- **A link that arrives while the app runs** is a new entry.
- **If the system ends the app**, the next launch restores the saved history.
  A damaged save counts as none, as does one whose index is outside its entries
  or whose urls are malformed.
- **The launch link is read once.** Android keeps reporting it while the app
  runs, and may report it again when it recreates the app. A launch link equal
  to the saved session's is therefore taken as old, and the session is restored.
  The cost: opening that same link again after the system ended the app restores
  the session instead of opening the link.

## What the fake device covers

The tests cover each rule above. The fake device keeps reporting the launch link
after a later link arrives, as Android does. It records an exit but does not end
the process, so the tests stand in for a relaunch by starting the app again with
the same storage.

It says nothing about native rendering, real taps, Android's predictive back
gesture, the iOS swipe back, or storage on a device.

## Next, on devices

Found by running separate throwaway apps, not this one, with React Native 0.89.1
and version 4.2.2 of both `effect` and `@effect/ui-native`:

- Native text renders on the iOS simulator and on Android, with no `react` in
  the bundle.
- Custom-scheme links arrive on both, at launch and while the app runs.
- On Android, Back with no handler finishes the activity but leaves the process
  alive. Reopening makes a new activity with its state lost and no launch link.

Setup traps:

- `@effect/ui-native` imports React Native's internal files, and its README
  names 0.88.1, so pin both packages exactly.
- Pin the export-namespace Babel plugin that its README asks for to major 7; the
  latest needs Babel 8.
- `NativeMetro.withEffectUi` works with the community Metro config, without
  Expo.

Not yet tried on a device: taps and state updates, Back inside an
`@effect/ui-native` app, its `NativeRouter` links and kit controls, and iOS
release builds.

## Upkeep

`@effect/ui-native` is pinned exactly and moves by hand with `effect`, because
its modules are marked experimental. Its `react-native` peer is made optional in
`pnpm-workspace.yaml`, which keeps React Native out of the install.
