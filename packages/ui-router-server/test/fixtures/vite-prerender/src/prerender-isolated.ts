import { prerender } from 'ui-router-server/prerender';
import { definePrerender } from 'ui-router-server/vite';

import { aliasedValue } from './aliased.ts';
import { mounts } from './routes.ts';

const token = '__TRANSFORM_TOKEN__';

const defined =
  typeof __PRERENDER_DEFINE__ === 'undefined'
    ? 'no define'
    : __PRERENDER_DEFINE__;

// oxlint-disable-next-line turbo/no-undeclared-env-vars -- Vite's own constant, not the environment's
const baseUrl = import.meta.env?.BASE_URL;

export default definePrerender((site) =>
  prerender({
    ...site,
    mounts,
    paths: ['/'],
    render: () =>
      site.shellHtml.replace(
        '<div id="root"></div>',
        `<div id="root"><p>${token}|${aliasedValue}|${defined}|${baseUrl}</p></div>`,
      ),
  }),
);
