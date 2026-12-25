import { aliasedValue } from '@fixture-alias/aliased.ts';
import { marker } from 'virtual:build-only';
import { isBuild, snippet } from 'virtual:highlighted-code';

const transformed = '__TRANSFORM_TOKEN__';

export const renderSummary = (): string =>
  `${snippet}|build:${String(isBuild)}|${marker}|${aliasedValue}|${__PRERENDER_DEFINE__}|${transformed}`;
