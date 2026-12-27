import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import Negotiator from 'negotiator';

import { preferredType, preferredTypes } from '../releases/accept.ts';

const HTML = 'text/html';

const HAL = 'application/hal+json';

const JSON_TYPE = 'application/json';

const PROBLEM = 'application/problem+json';

/** What the version page offers, and what an error offers, in declared order. */
const PAGE = [HTML, HAL, JSON_TYPE];

const ERROR = [HTML, PROBLEM, HAL, JSON_TYPE];

const BROWSERS = [
  // Chrome and Safari navigations
  'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7',
  // Firefox navigations
  'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  // fetch() in every browser, curl and node
  '*/*',
  // axios
  'application/json, text/plain, */*',
  // jQuery's json dataType
  'application/json, text/javascript, */*; q=0.01',
];

const WELL_FORMED = [
  'application/json',
  'application/hal+json',
  'application/problem+json',
  'application/*',
  'text/*',
  'text/html',
  'text/markdown',
  'text/markdown, text/html;q=0.5',
  'image/png',
  'application/json, text/html;q=0.9',
  'application/json;q=0.9, text/html',
  'text/html, application/json',
  'application/json, text/html',
  'application/json;q=0, */*',
  'text/html;q=0, */*',
  'text/html;q=0',
  '*/*;q=0',
  '*/*;q=0, application/json',
  'application/*;q=0.2, application/json;q=0.1, text/html;q=0.15',
  'application/json;q=0.5, application/json;q=0.9',
  'application/json;q=0.9, application/json;q=0.5',
  'application/json, text/html, application/json',
  'APPLICATION/JSON',
  'Application/Hal+Json;Q=0.5, text/HTML;q=0.4',
  'application/json;charset=utf-8',
  'application/json;charset=*',
  'application/hal+json;profile="https://example.test/a,b;c"',
  'text/html;level=1, application/json;q=0.5',
  'application/json ; q=0.4 , text/html ; q=0.3',
  '\tapplication/json\t;\tq=0.4\t,\ttext/html',
  'application/json;q=1.0',
  'application/json;q=0.001',
  'application/json;q="0.4", text/html;q="0.5"',
  'application/json;q=0.5;charset=utf-8, text/html;q=0.4',
  'application/json;charset=utf-8;q=0.5, text/html;q=0.4',
];

const MALFORMED = [
  '',
  ' ',
  ',',
  ',,application/json,,',
  'application/json,',
  ', text/html',
  'json',
  'application',
  'application/',
  '/json',
  '/',
  '*',
  '*/json',
  'application/json/extra',
  'application /json',
  'application/json;q',
  'application/json;q=',
  'application/json;q=abc',
  'application/json;q=abc, text/html;q=0.1',
  'application/json;q=-1',
  'application/json;q=2, text/html',
  'application/json;q=0.5x, text/html;q=0.4',
  'application/json;q=1e-3, text/html;q=0.01',
  'application/json;q=0.5;q=0.9, text/html;q=0.7',
  'application/json;;q=0.2;, text/html;q=0.1',
  'application/json;=x',
  'application/json;charset',
  'application/json;charset="utf-8',
  'application/json;charset="a\\"b", text/html;q=0.2',
  'application/json;charset="utf-8"junk;q=0.2, text/html;q=0.5',
  'application/json;q="0.2", text/html;q="0.1',
  'application/json; q = 0.2, text/html; q = 0.3',
  'text/html\\, application/json',
  'application/json text/html',
  'application/json;text/html',
  '"application/json"',
  'application/json;a="b,c", text/html',
  'application/json;a="b',
  '🙂/🙂, application/json;q=0.3',
  '*/*, */*;q=0',
  '*/*;q=0, */*',
];

const HEADERS = [...BROWSERS, ...WELL_FORMED, ...MALFORMED];

/** Offered lists beyond the release pages': parameters, wildcards and input no media type spells. */
const OFFERS = [
  PAGE,
  ERROR,
  [JSON_TYPE, HTML],
  ['application/json;charset=utf-8', 'text/html;level=1', JSON_TYPE],
  ['Application/JSON', 'TEXT/html'],
  ['text/markdown', 'text/plain', '*/*', 'json', ''],
];

describe('the Accept matcher', () => {
  it('orders what every header takes as negotiator does', () => {
    for (const offered of OFFERS)
      for (const accept of HEADERS)
        assert.deepEqual(
          preferredTypes(accept, offered),
          new Negotiator({ headers: { accept } }).mediaTypes(offered),
          `Accept: ${JSON.stringify(accept)} over ${offered.join(' | ')}`,
        );
  });

  it('takes anything, in declared order, for a request with no Accept', () => {
    for (const offered of OFFERS)
      assert.deepEqual(
        preferredTypes(null, offered),
        new Negotiator({ headers: {} }).mediaTypes(offered),
      );

    assert.equal(preferredType(null, PAGE), HTML);
  });

  it('answers the page unless the header prefers JSON', () => {
    const chosen = (accept: string) => preferredType(accept, PAGE);

    for (const accept of BROWSERS.slice(0, 3))
      assert.equal(chosen(accept), HTML);

    assert.equal(chosen('application/json'), JSON_TYPE);
    assert.equal(chosen('application/hal+json'), HAL);
    assert.equal(chosen('application/*'), HAL);
    assert.equal(chosen('application/json, text/html;q=0.9'), JSON_TYPE);
    assert.equal(chosen('text/html, application/json'), HTML);
    assert.equal(chosen('application/json;q=0, */*'), HTML);
  });

  it('takes nothing from a header that names only other types, or none', () => {
    assert.equal(preferredType('text/markdown', PAGE), undefined);
    assert.equal(preferredType('image/png', ERROR), undefined);
    assert.equal(preferredType('', PAGE), undefined);
    assert.equal(preferredType('*/*;q=0', PAGE), undefined);
  });

  it('lets any JSON type choose the problem body of an error', () => {
    const chosen = (accept: string) => preferredType(accept, ERROR);

    assert.equal(chosen('application/problem+json'), PROBLEM);
    assert.equal(chosen('application/json'), JSON_TYPE);
    assert.equal(chosen('application/hal+json'), HAL);
    assert.equal(chosen('application/*'), PROBLEM);
    assert.equal(chosen('*/*'), HTML);
  });
});
