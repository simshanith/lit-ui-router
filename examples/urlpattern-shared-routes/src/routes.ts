// The route table as data, with no components: the server compiles its mount from it and the client adds a view to each state.
import type { StateDeclaration } from '@uirouter/core';
import { urlPattern } from 'ui-router-server/url-pattern';

export const states = [
  { name: 'planets', url: urlPattern('/') },
  // `int` decides the match on both sides: `/planets/3` is the number 3 and `/planets/abc` is no route.
  {
    name: 'planet',
    url: urlPattern('/planets/:position'),
    params: { position: { type: 'int' } },
  },
  { name: 'legacy', url: urlPattern('/solar-system'), redirectTo: 'planets' },
  // Url-less: what both sides fall back to for a url no state matches.
  { name: 'notFound' },
] as const satisfies readonly StateDeclaration[];

export const otherwise = { state: 'notFound' } as const;
