import { html } from 'hono/html';
import { jsx } from 'hono/jsx';
import { Suspense } from 'hono/jsx/streaming';
import type { HtmlEscapedString } from 'hono/utils/html';

import { page } from './app.ts';
import { scriptFor } from './script.ts';

const LateTitle = async (): Promise<HtmlEscapedString> => {
  await Promise.resolve();

  return html`<title>late</title>`;
};

export default scriptFor(
  page,
  () => html`${jsx(Suspense, { fallback: 'loading' }, jsx(LateTitle, {}))}`,
);
