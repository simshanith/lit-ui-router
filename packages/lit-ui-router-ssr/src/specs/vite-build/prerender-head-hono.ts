import { html } from 'hono/html';

import { page } from './app.ts';
import { scriptFor } from './script.ts';

const unsafe = 'a & <b>';

export default scriptFor(page, (_context, { globals }) => {
  const { name } = globals.current;

  // `html` returns a promise only when one is interpolated.
  return name === 'about'
    ? html`<title>${Promise.resolve(name)}: ${unsafe}</title>`
    : html`<title>${name}: ${unsafe}</title>`;
});
