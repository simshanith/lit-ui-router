// Ported from @uirouter/core 6.1.2 (MIT, Copyright (c) 2013-2015 The AngularUI Team, Karsten Sperling) — test/urlMatcherFactorySpec.ts, paramSpec.ts, urlRouterSpec.ts, urlRuleSpec.ts, urlServiceSpec.ts, https://github.com/ui-router/core
import type {
  ParamTypeDefinition,
  StateDeclaration,
  UIRouter,
  UrlMatcher,
  UrlRule,
} from '@uirouter/core';

import type { CoreSpec, UnrecordedCase } from './core-spec-engine.ts';
import { settle } from './engine-router.ts';
import type { CaseTrace } from './engine-router.ts';

/* oxlint-disable typescript/no-deprecated, typescript/no-unsafe-call, typescript/no-unsafe-return, typescript/no-unsafe-member-access -- the ported cases cover core's whole surface: its `any` values, `Function` deregisters, rejections and deprecated members */
/* oxlint-disable anti-slop/no-unsafe-dictionary-type, anti-slop/no-known-value-widening, anti-slop/no-chained-type-assertions -- core's params are untyped (`any`), and some cases pass what core accepts but its types leave out */

type Params = Record<string, unknown>;

type Check =
  | [method: 'exec', path: string, search?: Params]
  | [method: 'format', params?: Params];

const check = (matcher: UrlMatcher, trace: CaseTrace, checks: Check[]) => {
  for (const [method, input, search] of checks) {
    const label = `${method} ${JSON.stringify(input)}${search ? ` ${JSON.stringify(search)}` : ''}`;

    trace.attempt(label, () =>
      // SAFETY: the tuple's method says which input it holds.
      method === 'exec' ? matcher.exec(input, search) : matcher.format(input),
    );
  }
};

const patternCase = (
  label: string,
  pattern: string,
  checks: Check[],
  params?: Params,
): UnrecordedCase => ({
  label,
  run({ urlMatcherFactory }, trace) {
    // SAFETY: core reads only `params` from the state it is given.
    const config = params && ({ state: { params } } as object);
    check(urlMatcherFactory.compile(pattern, config), trace, checks);
  },
});

const compileThrows = (
  label: string,
  patterns: string[],
  params?: Params,
): UnrecordedCase => ({
  label,
  run({ urlMatcherFactory }, trace) {
    // SAFETY: core reads only `params` from the state it is given.
    const config = params && ({ state: { params } } as object);

    for (const pattern of patterns)
      trace.attempt(pattern, () =>
        urlMatcherFactory
          .compile(pattern, config)
          .parameters()
          .map(({ id }) => id),
      );
  },
});

const arrayChecks = (id: string): Check[] => [
  ['format', { [id]: undefined }],
  ['format', { [id]: [] }],
  ['format', { [id]: '' }],
  ['format', { [id]: '1' }],
  ['format', { [id]: ['1', '2'] }],
  ['exec', '/foo'],
  ['exec', '/foo', { [id]: '' }],
  ['exec', '/foo', { [id]: '1' }],
  ['exec', '/foo', { [id]: ['1', '2'] }],
];

const OPTIONAL_USER = {
  id: { value: null, squash: true },
  state: { value: null, squash: true },
};

const squashCase = (squash: boolean | string): UnrecordedCase => {
  const defaults = { userid: 'user', galleryid: 'favorites', photoid: '123' };
  const others = { userid: 'other', galleryid: 'travel', photoid: '987' };

  return patternCase(
    `urlMatcherFactory optional parameters default values squash policy: ${JSON.stringify(squash)}`,
    '/user/:userid/gallery/:galleryid/photo/:photoid',
    [
      ['exec', '/user/gallery/photo/123'],
      ['exec', '/user//gallery//photo/123'],
      ['exec', '/user/~/gallery/~/photo/123'],
      ['exec', '/user/user/gallery/favorites/photo/123'],
      ['format', defaults],
      ['format', others],
    ],
    {
      userid: { squash, value: 'user' },
      galleryid: { squash, value: 'favorites' },
    },
  );
};

const matcherSpec: CoreSpec = {
  spec: 'urlMatcherFactorySpec',
  cases: [
    {
      label:
        'UrlMatcher provider should factory matchers with correct configuration',
      run({ urlMatcherFactory }, trace) {
        for (const insensitive of [false, true])
          for (const strict of [true, false]) {
            urlMatcherFactory.caseInsensitive(insensitive);
            urlMatcherFactory.strictMode(strict);
            const matcher = urlMatcherFactory.compile('/hello');
            trace.log(
              `insensitive ${insensitive} strict ${strict}`,
              matcher.exec('/HELLO'),
              matcher.exec('/hello/'),
            );
          }
      },
      expected: [
        'insensitive false strict true null null',
        'insensitive false strict false null {}',
        'insensitive true strict true {} null',
        'insensitive true strict false {} {}',
      ],
    },
    {
      ...patternCase(
        'UrlMatcher should match static URLs, against the entire path',
        '/hello/world',
        [
          ['exec', '/hello/world'],
          ['exec', '/heLLo/World'],
          ['exec', '/hello/world/'],
          ['exec', '/hello/world/suffix'],
        ],
      ),
      expected: [
        'exec "/hello/world" {}',
        'exec "/heLLo/World" null',
        'exec "/hello/world/" null',
        'exec "/hello/world/suffix" null',
      ],
    },
    {
      ...compileThrows('UrlMatcher should parse parameter placeholders', [
        '/users/:id/details/{type}/{repeat:[0-9]+}?from&to',
        '/users/?from&to&snake-case&snake-case-triple',
        '/users/?from&to&with.periods&with.periods.also',
      ]),
      expected: [
        '/users/:id/details/{type}/{repeat:[0-9]+}?from&to ["id","type","repeat","from","to"]',
        '/users/?from&to&snake-case&snake-case-triple ["from","to","snake-case","snake-case-triple"]',
        '/users/?from&to&with.periods&with.periods.also ["from","to","with.periods","with.periods.also"]',
      ],
    },
    {
      ...compileThrows(
        'UrlMatcher snake-case parameters and parameters containing periods should not match if invalid',
        [
          '/users/?from&to&-snake',
          '/users/?from&to&snake-',
          '/users/?from&to&.periods',
          '/users/?from&to&periods.',
          '/users/:id/:id',
        ],
      ),
      expected: [
        "/users/?from&to&-snake threw Error Invalid parameter name '-snake' in pattern '/users/?from&to&-snake'",
        "/users/?from&to&snake- threw Error Invalid parameter name 'snake-' in pattern '/users/?from&to&snake-'",
        "/users/?from&to&.periods threw Error Invalid parameter name '.periods' in pattern '/users/?from&to&.periods'",
        "/users/?from&to&periods. threw Error Invalid parameter name 'periods.' in pattern '/users/?from&to&periods.'",
        "/users/:id/:id threw Error Duplicate parameter name 'id' in pattern '/users/:id/:id'",
      ],
    },
    {
      ...patternCase(
        'UrlMatcher should encode and decode duplicate query string values as array',
        '/?foo',
        [
          ['exec', '/', { foo: ['bar', 'baz'] }],
          ['format', { foo: ['bar', 'baz'] }],
        ],
      ),
      expected: [
        'exec "/" {"foo":["bar","baz"]} {"foo":["bar","baz"]}',
        'format {"foo":["bar","baz"]} "/?foo=bar&foo=baz"',
      ],
    },
    {
      ...patternCase(
        'UrlMatcher .exec() should capture parameter values, using the optional regexp with curly brace placeholders',
        '/users/:id/details/{type}/{repeat:[0-9]+}?from&to',
        [
          ['exec', '/users/123/details//0', {}],
          ['exec', '/users/123/details/what/thisShouldBeDigits', {}],
          ['exec', '/users/100%25/details/a%2Fb/1', { from: 'x' }],
        ],
      ),
      expected: [
        'exec "/users/123/details//0" {} {"id":"123","type":"","repeat":"0"}',
        'exec "/users/123/details/what/thisShouldBeDigits" {} null',
        'exec "/users/100%25/details/a%2Fb/1" {"from":"x"} {"id":"100%","type":"a/b","repeat":"1","from":"x"}',
      ],
    },
    {
      ...patternCase(
        'UrlMatcher .exec() should capture catch-all parameters, in multiline urls too',
        '/document/*path',
        [
          ['exec', '/document/a/b/c'],
          ['exec', '/document/'],
          ['exec', '/document/\r\na/b\r\n/c'],
        ],
      ),
      expected: [
        'exec "/document/a/b/c" {"path":"a/b/c"}',
        'exec "/document/" {"path":""}',
        'exec "/document/\\r\\na/b\\r\\n/c" {"path":"\\r\\na/b\\r\\n/c"}',
      ],
    },
    {
      ...patternCase(
        "UrlMatcher .exec() should not use optional regexp for '/'",
        '/{language:(?:fr|en|de)}',
        [
          ['exec', '/'],
          ['exec', '/fr'],
        ],
      ),
      expected: ['exec "/" null', 'exec "/fr" {"language":"fr"}'],
    },
    {
      ...patternCase(
        'UrlMatcher .exec() should work with empty default value for regex',
        '/foo/{param:(?:foo|bar|)}',
        [['exec', '/foo/']],
        { param: { value: '' } },
      ),
      expected: ['exec "/foo/" {"param":""}'],
    },
    {
      ...patternCase(
        'UrlMatcher .exec() should throw on unbalanced capture list',
        '/url/{matchedParam:([a-z]+)}/child/{childParam}',
        [['exec', '/url/someword/child/childParam']],
      ),
      expected: [
        `exec "/url/someword/child/childParam" threw Error Unbalanced capture group in route '/url/{matchedParam:([a-z]+)}/child/{childParam}'`,
      ],
    },
    {
      label:
        'UrlMatcher .exec() should treat params as already decoded and not decode it further if decodeParams is false',
      run({ urlMatcherFactory, urlService }, trace) {
        urlService.config._decodeParams = false;
        check(urlMatcherFactory.compile('/users/:id'), trace, [
          ['exec', '/users/100%25'],
        ]);
      },
      expected: ['exec "/users/100%25" {"id":"100%25"}'],
      diverges: { why: '#2924', trace: ['exec "/users/100%25" {"id":"100%"}'] },
    },
    {
      ...patternCase(
        'UrlMatcher .format() should reconstitute the URL and encode URL parameters',
        '/users/:id/details/{type}/{repeat:[0-9]+}?from',
        [
          [
            'format',
            { id: '100%', type: 'a/b', repeat: 444, ignored: 1, from: '1970' },
          ],
          ['format', { id: '1', type: 'x', repeat: 'nope' }],
        ],
      ),
      expected: [
        'format {"id":"100%","type":"a/b","repeat":444,"ignored":1,"from":"1970"} "/users/100%25/details/a%2Fb/444?from=1970"',
        'format {"id":"1","type":"x","repeat":"nope"} null',
      ],
    },
    {
      ...patternCase(
        'UrlMatcher .format() encodes URL parameters with hashes',
        '/users/:id#:section',
        [['format', { id: 'bob', section: 'contact-details' }]],
      ),
      expected: [
        'format {"id":"bob","section":"contact-details"} "/users/bob#contact-details"',
      ],
    },
    {
      label:
        'UrlMatcher .append() should append matchers, in the proper order, and return a new one',
      run({ urlMatcherFactory }, trace) {
        const base = urlMatcherFactory.compile('/foo/:id?q');
        trace.attempt('append', () => {
          const matcher = base.append(urlMatcherFactory.compile('/bar/:sub?p'));

          return [
            matcher !== base,
            matcher.parameters().map(({ id }) => id),
            matcher.format({ id: 1, q: 2, sub: 3, p: 4 }),
          ];
        });
      },
      expected: ['append [true,["id","q","sub","p"],"/foo/1/bar/3?q=2&p=4"]'],
      diverges: {
        why: '#2924',
        trace: ['append threw Error base.append is not a function'],
      },
    },
    {
      label:
        'UrlMatcher .parameter() should return a parameter by id, its own or a parent’s',
      run({ urlMatcherFactory }, trace) {
        const matcher = urlMatcherFactory.compile('/foo/:id');
        trace.attempt('parameter', () => matcher.parameter('id').id);
      },
      expected: ['parameter "id"'],
      diverges: {
        why: '#2924',
        trace: ['parameter threw Error matcher.parameter is not a function'],
      },
    },
    {
      label: 'UrlMatcher .parameters() should return Params',
      run({ urlMatcherFactory }, trace) {
        // SAFETY: core reads only `params` from the state it is given.
        const config = { state: { params: { id: 'x' } } } as object;

        const [param] = urlMatcherFactory
          .compile('/foo/:id', config)
          .parameters();

        trace.attempt('value', () => param?.value());
        trace.attempt('isDefaultValue', () => param?.isDefaultValue('x'));
        trace.attempt('validates', () => param?.validates('y'));
        trace.attempt('equals', () => param?.type.equals('a', 'a'));
      },
      expected: [
        'value "x"',
        'isDefaultValue true',
        'validates true',
        'equals true',
      ],
      diverges: {
        why: '#2924',
        trace: [
          'value threw Error param?.value is not a function',
          'isDefaultValue threw Error param?.isDefaultValue is not a function',
          'validates threw Error param?.validates is not a function',
          'equals threw Error param?.type.equals is not a function',
        ],
      },
    },
    {
      label: 'urlMatcherFactory recognizes matchers',
      run({ urlMatcherFactory }, trace) {
        trace.attempt('isMatcher', () =>
          urlMatcherFactory.isMatcher(urlMatcherFactory.compile('/')),
        );
      },
      expected: ['isMatcher true'],
      diverges: {
        why: '#2924',
        trace: [
          'isMatcher threw Error urlMatcherFactory.isMatcher is not a function',
        ],
      },
    },
    {
      ...patternCase(
        'UrlMatcher multivalue-query-parameters should conditionally be wrapped in an array by default',
        '/foo?param1',
        arrayChecks('param1'),
      ),
      expected: [
        'format {} "/foo"',
        'format {"param1":[]} "/foo"',
        'format {"param1":""} "/foo"',
        'format {"param1":"1"} "/foo?param1=1"',
        'format {"param1":["1","2"]} "/foo?param1=1&param1=2"',
        'exec "/foo" {}',
        'exec "/foo" {"param1":""} {}',
        'exec "/foo" {"param1":"1"} {"param1":"1"}',
        'exec "/foo" {"param1":["1","2"]} {"param1":["1","2"]}',
      ],
    },
    {
      ...patternCase(
        'UrlMatcher multivalue-query-parameters should be wrapped in an array if array: true',
        '/foo?param1',
        arrayChecks('param1'),
        { param1: { array: true } },
      ),
      expected: [
        'format {} "/foo"',
        'format {"param1":[]} "/foo"',
        'format {"param1":""} "/foo"',
        'format {"param1":"1"} "/foo?param1=1"',
        'format {"param1":["1","2"]} "/foo?param1=1&param1=2"',
        'exec "/foo" {}',
        'exec "/foo" {"param1":""} {}',
        'exec "/foo" {"param1":"1"} {"param1":["1"]}',
        'exec "/foo" {"param1":["1","2"]} {"param1":["1","2"]}',
      ],
      diverges: {
        why: '#2919',
        trace: [
          `threw "Error: Array parameters are not supported by the standalone matcher (param 'param1' in pattern '/foo?param1')"`,
        ],
      },
    },
    {
      ...patternCase(
        'UrlMatcher multivalue-query-parameters should be wrapped in an array if paramname looks like param[]',
        '/foo?param1[]',
        arrayChecks('param1[]'),
      ),
      expected: [
        'format {} "/foo"',
        'format {"param1[]":[]} "/foo"',
        'format {"param1[]":""} "/foo"',
        'format {"param1[]":"1"} "/foo?param1[]=1"',
        'format {"param1[]":["1","2"]} "/foo?param1[]=1&param1[]=2"',
        'exec "/foo" {}',
        'exec "/foo" {"param1[]":""} {}',
        'exec "/foo" {"param1[]":"1"} {"param1[]":["1"]}',
        'exec "/foo" {"param1[]":["1","2"]} {"param1[]":["1","2"]}',
      ],
      diverges: {
        why: '#2919',
        trace: [
          `threw "Error: Array parameters are not supported by the standalone matcher (param 'param1[]' in pattern '/foo?param1[]')"`,
        ],
      },
    },
    {
      ...patternCase(
        'UrlMatcher multivalue-query-parameters should not be wrapped by ui-router into an array if array: false',
        '/foo?param1',
        arrayChecks('param1'),
        { param1: { array: false } },
      ),
      expected: [
        'format {} "/foo"',
        'format {"param1":[]} "/foo?param1="',
        'format {"param1":""} "/foo"',
        'format {"param1":"1"} "/foo?param1=1"',
        'format {"param1":["1","2"]} "/foo?param1=1%2C2"',
        'exec "/foo" {}',
        'exec "/foo" {"param1":""} {}',
        'exec "/foo" {"param1":"1"} {"param1":"1"}',
        'exec "/foo" {"param1":["1","2"]} {"param1":"1,2"}',
      ],
    },
    {
      ...patternCase(
        'UrlMatcher multivalue-path-parameters should behave as a single-value by default',
        '/foo/:param1',
        [
          ['exec', '/foo/'],
          ['exec', '/foo/bar'],
          ['format', { param1: 'bar' }],
          ['format', { param1: ['bar', 'baz'] }],
        ],
      ),
      expected: [
        'exec "/foo/" {"param1":""}',
        'exec "/foo/bar" {"param1":"bar"}',
        'format {"param1":"bar"} "/foo/bar"',
        'format {"param1":["bar","baz"]} "/foo/bar%2Cbaz"',
      ],
    },
    {
      ...patternCase(
        "UrlMatcher multivalue-path-parameters should be split on - in url and wrapped in an array, allowing '-' in the values",
        '/foo/:param1[]',
        [
          ['exec', '/foo/'],
          ['exec', '/foo/bar-baz'],
          ['exec', '/foo/bar\\--\\-baz'],
          ['format', { 'param1[]': ['bar', 'baz'] }],
          ['format', { 'param1[]': ['bar-', '-baz'] }],
        ],
      ),
      expected: [
        'exec "/foo/" {}',
        'exec "/foo/bar-baz" {"param1[]":["bar","baz"]}',
        'exec "/foo/bar\\\\--\\\\-baz" {"param1[]":["bar-","-baz"]}',
        'format {"param1[]":["bar","baz"]} "/foo/bar-baz"',
        'format {"param1[]":["bar-","-baz"]} "/foo/bar%5C%2D-%5C%2Dbaz"',
      ],
      diverges: {
        why: '#2919',
        trace: [
          `threw "Error: Array parameters are not supported by the standalone matcher (param 'param1[]' in pattern '/foo/:param1[]')"`,
        ],
      },
    },
    {
      label:
        'urlMatcherFactoryProvider .type() should handle arrays properly with config-time custom type definitions',
      run({ urlMatcherFactory }, trace) {
        const definition = {
          encode: String,
          decode: () => 'decoded',
          is: () => true,
          equals: Object.is,
          pattern: /.*/,
        };

        trace.attempt('exec', () => {
          urlMatcherFactory.type(
            'myType',
            // SAFETY: core takes the definition from the function when one is given.
            {} as ParamTypeDefinition,
            () => definition,
          );
          urlMatcherFactory.$get();

          return urlMatcherFactory
            .compile('/test?{foo:myType}')
            .exec('/test', { foo: ['1', '2'] });
        });
      },
      expected: ['exec {"foo":["decoded","decoded"]}'],
      diverges: {
        why: '#2920',
        trace: [
          "exec threw Error Injected type definitions are not supported by the runtime (type 'myType')",
        ],
      },
    },
    {
      label:
        'urlMatcherFactory typed parameters should reject duplicate definitions',
      run({ urlMatcherFactory }, trace) {
        const definition: ParamTypeDefinition = {
          encode: String,
          decode: String,
          is: () => true,
          equals: Object.is,
        };

        urlMatcherFactory.type('twice', definition);
        trace.log(
          'encode',
          urlMatcherFactory.type('twice').encode === definition.encode,
        );
        trace.attempt('again', () =>
          urlMatcherFactory.type('twice', definition),
        );
      },
      expected: [
        'encode true',
        "again threw Error A type named 'twice' has already been defined.",
      ],
    },
    {
      ...patternCase(
        'urlMatcherFactory typed parameters should match built-in types, with spaces too',
        '/{foo: int}/{flag:  bool}',
        [
          ['exec', '/1138/1'],
          ['exec', '/-1138/0'],
          ['exec', '/alpha/1'],
          ['format', { foo: -5, flag: true }],
          ['format', { foo: 'alpha', flag: true }],
          ['format', { foo: null, flag: false }],
        ],
      ),
      expected: [
        'exec "/1138/1" {"foo":1138,"flag":true}',
        'exec "/-1138/0" {"foo":-1138,"flag":false}',
        'exec "/alpha/1" null',
        'format {"foo":-5,"flag":true} "/-5/1"',
        'format {"foo":"alpha","flag":true} null',
        'format {"foo":null,"flag":false} null',
      ],
    },
    {
      ...patternCase(
        'urlMatcherFactory typed parameters should match types named only in params',
        '/{foo}/{flag}',
        [
          ['exec', '/1138/1'],
          ['format', { foo: 5, flag: true }],
        ],
        { foo: { type: 'int' }, flag: { type: 'bool' } },
      ),
      expected: [
        'exec "/1138/1" {"foo":1138,"flag":true}',
        'format {"foo":5,"flag":true} "/5/1"',
      ],
    },
    {
      ...compileThrows(
        'urlMatcherFactory typed parameters should throw an error if a param type is declared twice',
        ['/{foo:int}'],
        { foo: { type: 'int' } },
      ),
      expected: [
        "/{foo:int} threw Error Param 'foo' has two type configurations.",
      ],
    },
    {
      label:
        'urlMatcherFactory typed parameters should encode/decode dates, by year/month/day (paramSpec: date type)',
      run({ urlMatcherFactory }, trace) {
        const matcher = urlMatcherFactory.compile('/calendar/{date:date}');
        // SAFETY: a date param decodes to a Date.
        const date = matcher.exec('/calendar/2014-03-26')?.date as Date;
        trace.log(
          'exec',
          date instanceof Date,
          date.getFullYear(),
          date.getMonth(),
          date.getDate(),
        );
        trace.log('format', matcher.format({ date: new Date(2014, 2, 26) }));
        trace.log('invalid', matcher.exec('/calendar/2014-3-26'));
        const [param] = matcher.parameters();
        trace.log(
          'equals',
          param?.type.equals(new Date(2010, 0, 1, 1), new Date(2010, 0, 1, 2)),
          param?.type.equals(new Date(2010, 0, 1), new Date(2010, 1, 1)),
        );
      },
      expected: [
        'exec true 2014 2 26',
        'format "/calendar/2014-03-26"',
        'invalid null',
        'equals true false',
      ],
    },
    {
      ...patternCase(
        'urlMatcherFactory typed parameters should encode/decode arbitrary objects to json',
        '/state/{param1:json}',
        [
          ['format', { param1: { foo: 'huh', count: 3 } }],
          ['exec', '/state/{"foo":"huh","count":3}'],
        ],
      ),
      expected: [
        'format {"param1":{"foo":"huh","count":3}} "/state/%7B%22foo%22%3A%22huh%22%2C%22count%22%3A3%7D"',
        'exec "/state/{\\"foo\\":\\"huh\\",\\"count\\":3}" {"param1":{"foo":"huh","count":3}}',
      ],
    },
    {
      ...patternCase(
        'urlMatcherFactory typed parameters should automatically handle multiple search param values',
        '/foo/{fooid:int}?{bar:int}',
        [
          ['exec', '/foo/5', { bar: '1' }],
          ['exec', '/foo/5', { bar: ['1', '2', '3'] }],
          ['exec', '/foo/5', { bar: ['1', 'x'] }],
          ['format', { fooid: 5, bar: [1, 2, 3] }],
        ],
      ),
      expected: [
        'exec "/foo/5" {"bar":"1"} {"fooid":5,"bar":1}',
        'exec "/foo/5" {"bar":["1","2","3"]} {"fooid":5,"bar":[1,2,3]}',
        'exec "/foo/5" {"bar":["1","x"]} {"fooid":5,"bar":[1,null]}',
        'format {"fooid":5,"bar":[1,2,3]} "/foo/5?bar=1&bar=2&bar=3"',
      ],
    },
    {
      ...patternCase(
        'urlMatcherFactory optional parameters should correctly match and format multiple',
        '/users/{id:int}/{state:[A-Z]+}',
        [
          ['exec', '/users/1138'],
          ['exec', '/users/1138/NY'],
          ['exec', '/users/'],
          ['exec', '/users'],
          ['exec', '/users/NY'],
          ['exec', '/users1138'],
          ['format'],
          ['format', { id: 1138 }],
          ['format', { state: 'NY' }],
          ['format', { id: 1138, state: 'NY' }],
        ],
        OPTIONAL_USER,
      ),
      expected: [
        'exec "/users/1138" {"id":1138,"state":null}',
        'exec "/users/1138/NY" {"id":1138,"state":"NY"}',
        'exec "/users/" {"id":null,"state":null}',
        'exec "/users" {"id":null,"state":null}',
        'exec "/users/NY" {"id":null,"state":"NY"}',
        'exec "/users1138" null',
        'format undefined "/users"',
        'format {"id":1138} "/users/1138"',
        'format {"state":"NY"} "/users/NY"',
        'format {"id":1138,"state":"NY"} "/users/1138/NY"',
      ],
    },
    {
      ...patternCase(
        'urlMatcherFactory optional parameters should match in between static segments',
        '/users/{user:int}/photos',
        [
          ['exec', '/users/photos'],
          ['exec', '/users/6/photos'],
          ['format'],
          ['format', { user: 1138 }],
        ],
        { user: { value: 5, squash: true } },
      ),
      expected: [
        'exec "/users/photos" {"user":5}',
        'exec "/users/6/photos" {"user":6}',
        'format undefined "/users/photos"',
        'format {"user":1138} "/users/1138/photos"',
      ],
    },
    {
      ...patternCase(
        'urlMatcherFactory optional parameters default values should populate if not supplied in URL',
        '/users/{id:int}/{test}',
        [
          ['exec', '/users'],
          ['exec', '/users/2'],
          ['exec', '/users/bar'],
          ['exec', '/users/2/bar'],
          ['exec', '/users/bar/2'],
        ],
        {
          id: { value: 0, squash: true },
          test: { value: 'foo', squash: true },
        },
      ),
      expected: [
        'exec "/users" {"id":0,"test":"foo"}',
        'exec "/users/2" {"id":2,"test":"foo"}',
        'exec "/users/bar" {"id":0,"test":"bar"}',
        'exec "/users/2/bar" {"id":2,"test":"bar"}',
        'exec "/users/bar/2" null',
      ],
    },
    {
      ...patternCase(
        'urlMatcherFactory optional parameters default values should populate even if the regexp requires 1 or more chars',
        '/record/{appId}/{recordId:[0-9a-fA-F]{10,24}}',
        [['exec', '/record/546a3e4dd273c60780e35df3/']],
        { appId: null, recordId: null },
      ),
      expected: [
        'exec "/record/546a3e4dd273c60780e35df3/" {"appId":"546a3e4dd273c60780e35df3","recordId":null}',
      ],
    },
    {
      ...patternCase(
        'urlMatcherFactory optional parameters default values should populate query params',
        '/foo?order&{limit:int}&{page:int}',
        [['exec', '/foo']],
        { order: 'name', limit: 25, page: 1 },
      ),
      expected: ['exec "/foo" {"order":"name","limit":25,"page":1}'],
    },
    {
      ...patternCase(
        'urlMatcherFactory optional parameters default values should allow function-calculated values',
        '/foo/:bar',
        [['exec', '/foo/']],
        { bar: () => 'Value from bar()' },
      ),
      expected: ['exec "/foo/" {"bar":"Value from bar()"}'],
      diverges: {
        why: '#2920',
        trace: [
          `threw "Error: Function (injected) defaults are not supported by the standalone matcher (param 'bar' in pattern '/foo/:bar'); use a static value"`,
        ],
      },
    },
    {
      ...squashCase(true),
      expected: [
        'exec "/user/gallery/photo/123" {"userid":"user","galleryid":"favorites","photoid":"123"}',
        'exec "/user//gallery//photo/123" {"userid":"user","galleryid":"favorites","photoid":"123"}',
        'exec "/user/~/gallery/~/photo/123" {"userid":"~","galleryid":"~","photoid":"123"}',
        'exec "/user/user/gallery/favorites/photo/123" {"userid":"user","galleryid":"favorites","photoid":"123"}',
        'format {"userid":"user","galleryid":"favorites","photoid":"123"} "/user/gallery/photo/123"',
        'format {"userid":"other","galleryid":"travel","photoid":"987"} "/user/other/gallery/travel/photo/987"',
      ],
    },
    {
      ...squashCase(false),
      expected: [
        'exec "/user/gallery/photo/123" null',
        'exec "/user//gallery//photo/123" {"userid":"user","galleryid":"favorites","photoid":"123"}',
        'exec "/user/~/gallery/~/photo/123" {"userid":"~","galleryid":"~","photoid":"123"}',
        'exec "/user/user/gallery/favorites/photo/123" {"userid":"user","galleryid":"favorites","photoid":"123"}',
        'format {"userid":"user","galleryid":"favorites","photoid":"123"} "/user/user/gallery/favorites/photo/123"',
        'format {"userid":"other","galleryid":"travel","photoid":"987"} "/user/other/gallery/travel/photo/987"',
      ],
    },
    {
      ...squashCase(''),
      expected: [
        'exec "/user/gallery/photo/123" null',
        'exec "/user//gallery//photo/123" {"userid":"user","galleryid":"favorites","photoid":"123"}',
        'exec "/user/~/gallery/~/photo/123" {"userid":"~","galleryid":"~","photoid":"123"}',
        'exec "/user/user/gallery/favorites/photo/123" {"userid":"user","galleryid":"favorites","photoid":"123"}',
        'format {"userid":"user","galleryid":"favorites","photoid":"123"} "/user//gallery//photo/123"',
        'format {"userid":"other","galleryid":"travel","photoid":"987"} "/user/other/gallery/travel/photo/987"',
      ],
    },
    {
      ...squashCase('~'),
      expected: [
        'exec "/user/gallery/photo/123" null',
        'exec "/user//gallery//photo/123" {"userid":"user","galleryid":"favorites","photoid":"123"}',
        'exec "/user/~/gallery/~/photo/123" {"userid":"user","galleryid":"favorites","photoid":"123"}',
        'exec "/user/user/gallery/favorites/photo/123" {"userid":"user","galleryid":"favorites","photoid":"123"}',
        'format {"userid":"user","galleryid":"favorites","photoid":"123"} "/user/~/gallery/~/photo/123"',
        'format {"userid":"other","galleryid":"travel","photoid":"987"} "/user/other/gallery/travel/photo/987"',
      ],
    },
    {
      label: 'urlMatcherFactory strict matching',
      run({ urlMatcherFactory }, trace) {
        // SAFETY: core reads only `params` from the state it is given.
        const config = {
          strict: false,
          state: { params: { name: { value: null } } },
        } as object;

        check(urlMatcherFactory.compile('/users/{name}', config), trace, [
          ['exec', '/users/'],
          ['exec', '/users/bob'],
          ['exec', '/users/bob/'],
          ['exec', '/users/bob//'],
        ]);
      },
      expected: [
        'exec "/users/" {"name":null}',
        'exec "/users/bob" {"name":"bob"}',
        'exec "/users/bob/" {"name":"bob"}',
        'exec "/users/bob//" null',
      ],
    },
    {
      ...patternCase(
        'param.ts: a `replace` config swaps the values it lists',
        '/foo/:bar',
        [
          ['exec', '/foo/none'],
          ['exec', '/foo/x'],
        ],
        { bar: { value: 'dflt', replace: [{ from: 'none', to: 'swapped' }] } },
      ),
      expected: [
        'exec "/foo/none" {"bar":"swapped"}',
        'exec "/foo/x" {"bar":"x"}',
      ],
      diverges: {
        why: '#2920',
        trace: [
          `threw "Error: 'replace' is not supported by the standalone matcher (param 'bar' in pattern '/foo/:bar')"`,
        ],
      },
    },
    {
      label: 'param.ts: a default its type rejects throws when it is read',
      run({ urlMatcherFactory }, trace) {
        // SAFETY: core reads only `params` from the state it is given.
        const config = { state: { params: { foo: { value: 'x' } } } } as object;
        trace.attempt('exec', () =>
          urlMatcherFactory.compile('/a/{foo:int}', config).exec('/a/'),
        );
      },
      expected: [
        "exec threw Error Default value (x) for parameter 'foo' is not an instance of ParamType (int)",
      ],
      diverges: {
        why: '#2926',
        trace: [
          `exec threw Error Default value ("x") for parameter 'foo' is not an instance of ParamType (int)`,
        ],
      },
    },
  ],
};

const FLAG: ParamTypeDefinition = {
  encode: (value) => (value ? 'true' : 'false'),
  decode: (value) => value === 'true',
  equals: (a, b) => a === b,
  // SAFETY: the values a flag takes.
  is: (value) => [true, false].includes(value as boolean),
  pattern: /(?:true|false)/,
};

const typeFlags = ({ urlService: { config } }: UIRouter) => {
  config.type('on', { ...FLAG, dynamic: true, inherit: true, raw: true });
  config.type('off', { ...FLAG, dynamic: false, inherit: false, raw: false });
  config.type('unset', { ...FLAG });
};

const flagsCase = (
  label: string,
  fields: ('dynamic' | 'inherit' | 'raw' | 'array')[],
  state: Omit<StateDeclaration, 'name'>,
): UnrecordedCase => ({
  label,
  run(router, trace) {
    typeFlags(router);
    trace.attempt('register', () => {
      const registered = router.stateRegistry.register({
        ...state,
        name: 'state',
      });

      return registered
        .parameters({ inherit: false })
        .map((param) => [
          param.id,
          ...fields.map((field) => `${field} ${String(param[field])}`),
        ]);
    });
  },
});

const TYPED = '/{a:on}/{b:off}/{c:unset}';

const paramSpec: CoreSpec = {
  spec: 'paramSpec',
  cases: [
    {
      ...flagsCase(
        'from a custom type with as a simple path parameter should use `dynamic` and `inherit` from the custom type, or the defaults',
        ['dynamic', 'inherit'],
        { url: TYPED },
      ),
      expected: [
        'register [["a","dynamic true","inherit true"],["b","dynamic false","inherit false"],["c","dynamic false","inherit true"]]',
      ],
    },
    {
      ...flagsCase(
        'from a custom type with as a simple path parameter should use `raw` from the custom type, or the default',
        ['raw'],
        { url: TYPED },
      ),
      expected: [
        'register [["a","raw true"],["b","raw false"],["c","raw false"]]',
      ],
      diverges: {
        why: '#2924',
        trace: [
          'register [["a","raw undefined"],["b","raw undefined"],["c","raw undefined"]]',
        ],
      },
    },
    {
      ...flagsCase(
        'from a custom type as an array path parameter should use `dynamic`, `inherit` and `raw` from the custom type',
        ['dynamic', 'inherit', 'raw'],
        { url: '/{a[]:on}/{b[]:off}/{c[]:unset}' },
      ),
      expected: [
        'register [["a[]","dynamic true","inherit true","raw true"],["b[]","dynamic false","inherit false","raw false"],["c[]","dynamic false","inherit true","raw false"]]',
      ],
      diverges: {
        why: '#2919',
        trace: [
          "register threw Error Array parameters are not supported by the standalone matcher (param 'a[]' in pattern '/{a[]:on}/{b[]:off}/{c[]:unset}')",
        ],
      },
    },
    {
      ...flagsCase(
        'parameters on a state with a dynamic flag should prefer the dynamic: true flag from the state over the dynamic flag on a custom type',
        ['dynamic'],
        { url: `${TYPED}/:d`, dynamic: true },
      ),
      expected: [
        'register [["a","dynamic true"],["b","dynamic true"],["c","dynamic true"],["d","dynamic true"]]',
      ],
    },
    {
      ...flagsCase(
        'parameters on a state with a dynamic flag should prefer the dynamic: false flag from the state over the dynamic flag on a custom type',
        ['dynamic'],
        { url: `${TYPED}/:d`, dynamic: false },
      ),
      expected: [
        'register [["a","dynamic false"],["b","dynamic false"],["c","dynamic false"],["d","dynamic false"]]',
      ],
    },
    {
      ...flagsCase(
        'parameters on a state with a dynamic flag should prefer the dynamic flag from a param definition over both the state and custom type flag',
        ['dynamic'],
        { url: TYPED, dynamic: true, params: { a: { dynamic: false } } },
      ),
      expected: [
        'register [["a","dynamic false"],["b","dynamic true"],["c","dynamic true"]]',
      ],
    },
  ],
};

const URL_STATES: StateDeclaration[] = [
  { name: 'foo', url: '/foo' },
  { name: 'bar', url: '/bar' },
  { name: 'otherwise', url: '/otherwise' },
];

const priorityCase = (
  label: string,
  patterns: string[],
  urls: string[],
): UnrecordedCase => ({
  label: `UrlRouter Url Rule priority ${label}`,
  run({ urlService }, trace) {
    for (const pattern of patterns)
      urlService.rules.when(pattern, (match) =>
        trace.log(`matched ${pattern}`, match),
      );

    for (const url of urls) {
      urlService.url(url);
      urlService.sync();
    }
  },
});

const initialCase = (
  label: string,
  initial: string | { state: string },
  otherwise: string | { state: string },
): UnrecordedCase => ({
  label: `UrlRouter .initial(${label}) should activate the initial path when initial path matches '' or '/', and not after the initial transition`,
  states: URL_STATES,
  async run(router, trace) {
    const { stateService, urlService } = router;
    urlService.rules.initial(initial);
    urlService.rules.otherwise(otherwise);
    urlService.listen();

    for (const url of ['', '/']) {
      urlService.url(url);
      await settle();
      trace.where(`initial ${JSON.stringify(url)}`);
    }

    await stateService.go('bar');
    urlService.url('/');
    await settle();
    trace.where('after');
  },
});

const urlRouter: CoreSpec = {
  spec: 'urlRouterSpec',
  cases: [
    {
      label: 'UrlRouter should throw on non-function rules',
      run({ urlService: { rules } }, trace) {
        // SAFETY: what an untyped caller can pass.
        const missing = null as unknown as UrlRule & string;
        trace.attempt('rule', () => rules.rule(missing));
        trace.attempt('otherwise', () => rules.otherwise(missing));
      },
      expected: [
        'rule threw Error invalid rule',
        "otherwise threw Error 'handler' must be a string, function, TargetState, or have a state: 'newtarget' property",
      ],
    },
    {
      label: 'UrlRouter should execute rewrite rules',
      run({ urlService }, trace) {
        const { rules } = urlService;
        rules.rule(rules.urlRuleFactory.create(/\/baz/, '/b4z'));

        for (const url of ['/foo', '/baz']) {
          urlService.url(url);
          urlService.sync();
          trace.where();
        }
      },
      expected: ['at (root) {} /foo', 'at (root) {} /b4z'],
    },
    {
      label: 'UrlRouter should keep otherwise last',
      run({ urlService }, trace) {
        urlService.rules.otherwise('/otherwise');
        urlService.url('/lastrule');
        urlService.sync();
        trace.where();
        urlService.rules.when('/lastrule', () => trace.log('lastrule'));
        urlService.url('/lastrule');
        urlService.sync();
        trace.where();
      },
      expected: [
        'at (root) {} /otherwise',
        'lastrule',
        'at (root) {} /lastrule',
      ],
    },
    {
      ...initialCase('string', '/foo', '/otherwise'),
      expected: [
        'initial "" foo {"#":null} /foo',
        'initial "/" otherwise {"#":null} /otherwise',
        'after otherwise {"#":null} /otherwise',
      ],
    },
    {
      ...initialCase(
        '{ state: "state" }',
        { state: 'foo' },
        { state: 'otherwise' },
      ),
      expected: [
        'initial "" foo {"#":null} /foo',
        'initial "/" otherwise {"#":null} /otherwise',
        'after otherwise {"#":null} /otherwise',
      ],
    },
    {
      label:
        'UrlRouter `rule` should return a deregistration function, and `removeRule` should remove a previously registered rule',
      run({ urlService }, trace) {
        const rule = (label: string): UrlRule => ({
          match: () => trace.log(`match ${label}`),
          handler: (match) => match,
          matchPriority: () => 0,
          $id: 0,
          priority: 0,
          _group: 0,
          type: 'OTHER',
        });

        const second = rule('2');
        const off = urlService.rules.rule(rule('1'));
        urlService.rules.rule(second);
        urlService.sync();
        off();
        urlService.sync();
        urlService.rules.removeRule(second);
        urlService.sync();
        trace.log('rules', urlService.rules.rules().length);
      },
      expected: ['match 1', 'match 2', 'match 2', 'rules 0'],
    },
    {
      ...priorityCase(
        'should prioritize a path with a static string over a param',
        [
          '/foo/:p1/tail',
          '/foo/AAA/tail',
          '/foo/:p1/:p2/tail',
          '/foo/:p1/AAA/tail',
          '/foo/:p1/AAA/:p2',
        ],
        [
          '/foo/AAA/tail',
          '/foo/XXX/tail',
          '/foo/xyz/AAA/tail',
          '/foo/xyz/123/tail',
          '/foo/xyz/AAA/end',
        ],
      ),
      expected: [
        'matched /foo/AAA/tail {}',
        'matched /foo/:p1/tail {"p1":"XXX"}',
        'matched /foo/:p1/AAA/tail {"p1":"xyz"}',
        'matched /foo/:p1/:p2/tail {"p1":"xyz","p2":"123"}',
        'matched /foo/:p1/AAA/:p2 {"p1":"xyz","p2":"end"}',
      ],
    },
    {
      ...priorityCase(
        'rules which sort identically should prioritize the rule with the highest number of matched param values',
        ['/foo/:p1/:p2', '/foo/:p1/:p2?query'],
        ['/foo/123/456', '/foo/123/456?query=blah'],
      ),
      expected: [
        'matched /foo/:p1/:p2 {"p1":"123","p2":"456"}',
        'matched /foo/:p1/:p2?query {"p1":"123","p2":"456","query":"blah"}',
      ],
    },
    {
      label:
        'UrlRouter Url Rule priority should prioritize a rule with a higher priority',
      run({ urlService }, trace) {
        const { rules } = urlService;
        rules.when('/foo/:p1/:p2', () => trace.log('1'), { priority: 1 });
        rules.when('/foo/123/456', () => trace.log('2'));
        urlService.url('/foo/123/456');
        urlService.sync();
      },
      expected: ['1'],
    },
    {
      label:
        'UrlRouter Url Rule priority should sort shorter paths before longer paths, static strings before params, and same-level paths equally',
      run({ urlService: { rules } }, trace) {
        for (const pattern of [
          '/a/b/c',
          '/:x/:y/:z',
          '/a/:id',
          '/:id2/:id3',
          '/b/x',
          '/a/x',
          '/:id1',
          '/a/b',
          '/b',
          '/a',
          '/',
          '/d/:id2/e/:id3',
          '/a/:id/b/c',
        ])
          rules.when(pattern, '/x');

        trace.log(
          'order',
          rules.rules().map((rule) =>
            // SAFETY: a when() rule over a pattern has a matcher.
            (
              rule as unknown as { urlMatcher: UrlMatcher }
            ).urlMatcher.toString(),
          ),
        );
      },
      expected: [
        'order ["/","/b","/a","/b/x","/a/x","/a/b","/a/b/c","/a/:id","/a/:id/b/c","/d/:id2/e/:id3","/:id1","/:id2/:id3","/:x/:y/:z"]',
      ],
    },
    {
      label: 'UrlRouter match should return the best match for a URL',
      states: [
        { name: 'A', url: '/:pA' },
        { name: 'B', url: '/BBB' },
      ],
      run({ urlService }, trace) {
        const rule = urlService.rules.when('/CCC', '/DDD');

        for (const path of ['/BBB', '/EEE', '/CCC']) {
          const result = urlService.match({ path });
          trace.log(path, result.rule.type, result.match, result.rule === rule);
        }

        trace.log('none', urlService.match({ path: '/a/b' }));
      },
      expected: [
        '/BBB "STATE" {} false',
        '/EEE "STATE" {"pA":"EEE"} false',
        '/CCC "URLMATCHER" {} true',
        'none null',
      ],
      diverges: {
        why: '#2926',
        trace: [
          '/BBB "STATE" {} false',
          '/EEE "STATE" {"pA":"EEE"} false',
          '/CCC "URLMATCHER" {} true',
          'none undefined',
        ],
      },
    },
    {
      label:
        'UrlRouter.deferIntercept should allow location changes to be deferred',
      run({ urlService }, trace) {
        const { rules } = urlService;
        urlService.deferIntercept();
        rules.rule(
          rules.urlRuleFactory.create(/.*/, () => trace.log('handled')),
        );
        urlService.url('/foo');
        trace.log('listening');
        urlService.listen();
        urlService.sync();
      },
      expected: ['listening', 'handled'],
    },
    {
      label:
        'UrlRouter location updates: router.urlRouter can push location changes',
      run({ urlMatcherFactory, urlRouter: deprecated, urlService }, trace) {
        trace.attempt('push', () => {
          deprecated.push(urlMatcherFactory.compile('/hello/:name'), {
            name: 'world',
            '#': 'frag',
          });

          return urlService.url();
        });
      },
      expected: ['push "/hello/world#frag"'],
      diverges: {
        why: '#2923',
        trace: [
          "push threw Error Cannot read properties of undefined (reading 'push')",
        ],
      },
    },
    {
      label:
        'UrlRouter location updates: router.urlRouter can read and reset URL including query parameters',
      run({ urlRouter: deprecated, urlService }, trace) {
        urlService.url('/old?param1=hey');
        trace.attempt('update', () => {
          deprecated.update(true);
          urlService.url('/new');
          deprecated.update();

          return urlService.url();
        });
      },
      expected: ['update "/old?param1=hey"'],
      diverges: {
        why: '#2923',
        trace: [
          "update threw Error Cannot read properties of undefined (reading 'update')",
        ],
      },
    },
    {
      label:
        'UrlRouter URL generation: router.urlRouter should return URLs with #fragments',
      run({ urlMatcherFactory, urlRouter: deprecated }, trace) {
        trace.attempt('href', () =>
          deprecated.href(urlMatcherFactory.compile('/hello/:name'), {
            name: 'world',
            '#': 'frag',
          }),
        );
      },
      expected: ['href "/hello/world#frag"'],
      diverges: {
        why: '#2923',
        trace: [
          "href threw Error Cannot read properties of undefined (reading 'href')",
        ],
      },
    },
  ],
};

const urlRule: CoreSpec = {
  spec: 'urlRuleSpec',
  cases: [
    {
      label:
        'should create a UrlRule from a string, a UrlMatcher, a state, a RegExp and a UrlRuleMatchFn',
      run({ stateRegistry, urlMatcherFactory, urlService }, trace) {
        const { urlRuleFactory } = urlService.rules;
        const path = '/foo/bar/baz';
        const state = stateRegistry.register({ name: 'state', url: path });

        for (const [label, what] of [
          ['string', path],
          ['matcher', urlMatcherFactory.compile(path)],
          ['object', state],
          ['declaration', state.self],
          ['regexp', new RegExp(path)],
          ['function', (url?: { path: string }) => url?.path === path],
        ] as const) {
          const rule = urlRuleFactory.create(what);
          trace.log(
            label,
            rule.type,
            Boolean(rule.match({ path })),
            Boolean(rule.match({ path: '/nope/bar/baz' })),
          );
        }
      },
      expected: [
        'string "URLMATCHER" true false',
        'matcher "URLMATCHER" true false',
        'object "STATE" true false',
        'declaration "STATE" true false',
        'regexp "REGEXP" true false',
        'function "RAW" true false',
      ],
    },
    {
      label: 'should compile a UrlMatcher through the factory',
      run({ urlService: { rules } }, trace) {
        trace.attempt('compile', () =>
          rules.urlRuleFactory.compile('/foo/:id').format({ id: 1 }),
        );
      },
      expected: ['compile "/foo/1"'],
      diverges: {
        why: '#2924',
        trace: [
          'compile threw Error rules.urlRuleFactory.compile is not a function',
        ],
      },
    },
  ],
};

const LOCATION = ['url', 'path', 'search', 'hash'] as const;

const CONFIG = [
  'port',
  'protocol',
  'host',
  'baseHref',
  'html5Mode',
  'hashPrefix',
] as const;

const urlService: CoreSpec = {
  spec: 'urlServiceSpec',
  cases: [
    {
      label:
        'should pass url(), path(), search() and hash() through to LocationService, and config calls through to LocationConfig',
      run({ locationConfig, locationService, urlService: service }, trace) {
        for (const member of LOCATION)
          // SAFETY: a stub that names itself, whatever the member returns.
          locationService[member] = (() => `stub ${member}`) as never;

        for (const member of CONFIG)
          // SAFETY: as above.
          locationConfig[member] = (() => `stub ${member}`) as never;

        trace.log('location', ...LOCATION.map((member) => service[member]()));
        trace.log(
          'config',
          ...CONFIG.map((member) => service.config[member]()),
        );
      },
      expected: [
        'location "stub url" "stub path" "stub search" "stub hash"',
        'config "stub port" "stub protocol" "stub host" "stub baseHref" "stub html5Mode" "stub hashPrefix"',
      ],
    },
  ],
};

export const urlSpecs: readonly CoreSpec[] = [
  matcherSpec,
  paramSpec,
  urlRouter,
  urlRule,
  urlService,
];
