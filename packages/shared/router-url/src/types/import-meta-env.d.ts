// Not `vite/client` (TS 6 `types` defaults to `[]`); never published, since `define` folds every `import.meta.env` read out of dist/.
interface ImportMetaEnv {
  /** `true` only in ui-router-runtime's dist (oxc-emit --error-codes), `false` in every other emit. */
  readonly ERROR_CODES: boolean;
}

interface ImportMeta {
  /** Optional: node --test runs src unbundled, where nothing defines it. */
  readonly env?: ImportMetaEnv;
}
