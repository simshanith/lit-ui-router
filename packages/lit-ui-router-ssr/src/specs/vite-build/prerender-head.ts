import { page } from './app.ts';
import { scriptFor } from './script.ts';

export default scriptFor(
  page,
  (_context, router) => `<title>${router.globals.current.name}</title>`,
);
