// Not `vite/client` (TS 6 `types` defaults to `[]`); never published, since `define` folds every `import.meta.env` read out of dist/.
interface ImportMetaEnv {
  /** `true` in dist/development, `false` in dist (see check:dev-split); unset in src, which keeps core's messages. */
  readonly DEV: boolean;
  /** `true` in dist (oxc-emit --error-codes), `false` in dist/development; unset in src, where @repo/router-url keeps its full messages. */
  readonly ERROR_CODES: boolean;
}

interface ImportMeta {
  /** Optional: node --test runs src unbundled, where nothing defines it. */
  readonly env?: ImportMetaEnv;
}
