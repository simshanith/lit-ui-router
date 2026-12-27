import { prerender } from 'ui-router-server/prerender';
import { definePrerender } from 'ui-router-server/vite';

import { mounts } from './routes.ts';
import { renderSummary } from './virtual-consumer.ts';

export default definePrerender((site) =>
  prerender({
    ...site,
    mounts,
    paths: ['/'],
    render: () =>
      site.shellHtml.replace(
        '<div id="root"></div>',
        `<div id="root"><p>${renderSummary()}</p></div>`,
      ),
  }),
);
