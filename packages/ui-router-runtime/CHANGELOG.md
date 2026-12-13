# Changelog

Prereleases and canaries are not listed here; see [all releases](https://lit-ui-router.dev/releases/ui-router-runtime/).

## 0.2.0 (2026-12-11)

<!-- notes-through: df86108c9099937d62bdbf166ac027711ca2885d -->

### Features

* **ui-router-runtime:** compile state urls lazily when a url plugin installs ([#2702](https://github.com/simshanith/lit-ui-router/issues/2702)) ([23519d5](https://github.com/simshanith/lit-ui-router/commit/23519d5fbbee527d5c9852d6031b96a31c7db047)), references [#2636](https://github.com/simshanith/lit-ui-router/issues/2636)
* **ui-router-runtime:** split format-only url matcher from matching and sorting ([#2703](https://github.com/simshanith/lit-ui-router/issues/2703)) ([38f09e8](https://github.com/simshanith/lit-ui-router/commit/38f09e8fddc19a5566ec19f485fd6cf290e6baf5)), references [#2636](https://github.com/simshanith/lit-ui-router/issues/2636) [#2702](https://github.com/simshanith/lit-ui-router/issues/2702)

### Performance Improvements

* **ui-router-runtime:** replace core stringify with compact formatter ([#2701](https://github.com/simshanith/lit-ui-router/issues/2701)) ([3d1dfec](https://github.com/simshanith/lit-ui-router/commit/3d1dfeca0193ce90e634e02cf01d27b902a84df4)), references [#2636](https://github.com/simshanith/lit-ui-router/issues/2636)
* **ui-router-runtime:** tighten url-format, url-service and headless modules ([#2705](https://github.com/simshanith/lit-ui-router/issues/2705)) ([df86108](https://github.com/simshanith/lit-ui-router/commit/df86108c9099937d62bdbf166ac027711ca2885d)), references [#2636](https://github.com/simshanith/lit-ui-router/issues/2636) [#2703](https://github.com/simshanith/lit-ui-router/issues/2703)

[Release page](https://lit-ui-router.dev/releases/ui-router-runtime/0.2.0/) · [Diff from 0.1.0](https://lit-ui-router.dev/releases/ui-router-runtime/diff/0.1.0...0.2.0/)

## 0.1.0 (2026-12-10)

<!-- notes-through: 4907862a6e045b2027f3032eb974a73dd4e1ac50 -->

### Features

* **ui-router-runtime:** extract the headless runtime into its own package ([#2690](https://github.com/simshanith/lit-ui-router/issues/2690))
* **ui-router-runtime:** wire the package into the release pipeline ([#2691](https://github.com/simshanith/lit-ui-router/issues/2691))

[Release page](https://lit-ui-router.dev/releases/ui-router-runtime/0.1.0/)
