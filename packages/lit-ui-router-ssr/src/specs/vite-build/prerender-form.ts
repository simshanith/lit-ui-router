import { definePrerender } from 'lit-ui-router-ssr/vite';
import { form, hook } from 'virtual:cell';

import { formOptions } from './form-hooks.ts';
import { forms } from './forms.tsx';
import { mounts, paths } from './routes.ts';
import { appRouter } from './script.ts';

export default definePrerender(() => ({
  mounts,
  router: appRouter(),
  paths,
  ...formOptions(hook, forms[form]),
}));
