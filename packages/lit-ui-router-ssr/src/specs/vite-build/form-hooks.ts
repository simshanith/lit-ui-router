import type { PrerenderScriptOptions } from 'lit-ui-router-ssr/vite';

/** The hooks that return html. */
export type FormHook =
  | 'template'
  | 'renderShell'
  | '404 document'
  | 'head'
  | 'document';

type Form = () => string | Promise<string>;

const body = () => '<main>body</main>';

const HOOKS: Record<FormHook, (make: Form) => Partial<PrerenderScriptOptions>> =
  {
    template: (make) => ({ template: make }),
    renderShell: (make) => ({ renderShell: make }),
    '404 document': (make) => ({
      notFound: undefined,
      template: ({ globals }) =>
        globals.current.name === 'notFound' ? make() : body(),
    }),
    head: (make) => ({ template: body, head: make }),
    document: (make) => ({ template: body, document: make }),
  };

/** The options that write `/` alone, or the 404 document beside it, with what `make` returns from `hook`. */
export const formOptions = (
  hook: FormHook,
  make: Form,
): Partial<PrerenderScriptOptions> => ({
  paths: ['/'],
  notFound: false,
  ...HOOKS[hook](make),
});
