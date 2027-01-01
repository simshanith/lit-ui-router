import { caseTrace, settle } from './engine-router.ts';
import type {
  CaseState,
  CaseTrace,
  RouterEngine,
  RouterUnderTest,
} from './engine-router.ts';

/* oxlint-disable anti-slop/no-unknown-parameters, anti-slop/no-unsafe-dictionary-type -- rule handlers, params and matches are core's untyped (`any`) values */

export interface RouterCase {
  label: string;
  /** Hrefs as paths; default true. False runs core's own hash-shaped memory location. */
  html5?: boolean;
  states?: CaseState[];
  run(router: RouterUnderTest, trace: CaseTrace): void | Promise<void>;
  /** The trace, recorded from @uirouter/core 6.1.2. */
  expected: string[];
}

export const STATES: CaseState[] = [
  { name: 'home', url: '/home' },
  { name: 'home.top', url: '^/top/:t' },
  {
    name: 'users',
    url: '/users?sort&{page:int}',
    params: { page: { value: 1, squash: true } },
  },
  { name: 'users.user', url: '/{id:int}' },
  { name: 'users.user.edit', url: '/edit' },
  { name: 'abs', abstract: true, url: '/abs' },
  { name: 'abs.child', url: '/child/:slug' },
  { name: 'nourl' },
  { name: 'nourl.kid' },
  {
    name: 'opt',
    url: '/opt/:a/:b',
    params: {
      a: { value: 'x', squash: true },
      b: { value: 'y', squash: true },
    },
  },
  {
    name: 'cfg',
    url: '/cfg',
    params: { flag: { value: false }, data: { type: 'json', value: null } },
  },
  { name: 'old', url: '/old', redirectTo: 'home' },
];

const hrefs = (
  { stateService }: RouterUnderTest,
  trace: CaseTrace,
  calls: [string, Record<string, unknown>?, Record<string, unknown>?][],
) => {
  for (const [name, params, options] of calls)
    trace.attempt(
      `href ${name} ${JSON.stringify(params)} ${JSON.stringify(options)}`,
      () => stateService.href(name, params, options),
    );
};

const HREF_CALLS: [
  string,
  Record<string, unknown>?,
  Record<string, unknown>?,
][] = [
  ['home'],
  ['home', { '#': 'frag' }],
  ['home.top', { t: 'a b' }],
  ['users'],
  ['users', { sort: 'name', page: 1 }],
  ['users', { sort: ['a', 'b'], page: 3 }],
  ['users', { page: 'x' }],
  ['users.user', { id: 5 }],
  ['users.user', { id: 'five' }],
  ['users.user.edit', { id: 5, sort: 'z' }],
  ['abs'],
  ['abs.child', { slug: 'a/b' }],
  ['nourl'],
  ['nourl.kid'],
  ['nourl.kid', {}, { lossy: false }],
  ['opt'],
  ['opt', { a: 'x', b: 'q' }],
  ['opt', { a: 'p' }],
  ['cfg', { flag: true }],
  ['missing'],
  ['home', {}, { absolute: true }],
  ['users.user', { id: 2 }, { absolute: true }],
];

export const routerCases: RouterCase[] = [
  {
    label: 'href builds paths, with squash, search and hash',
    run(router, trace) {
      hrefs(router, trace, HREF_CALLS);
    },
    expected: [
      'href home undefined undefined "/home"',
      'href home {"#":"frag"} undefined "/home#frag"',
      'href home.top {"t":"a b"} undefined "/top/a%20b"',
      'href users undefined undefined "/users"',
      'href users {"sort":"name","page":1} undefined "/users?sort=name"',
      'href users {"sort":["a","b"],"page":3} undefined "/users?sort=a&sort=b&page=3"',
      'href users {"page":"x"} undefined null',
      'href users.user {"id":5} undefined "/users/5"',
      'href users.user {"id":"five"} undefined null',
      'href users.user.edit {"id":5,"sort":"z"} undefined "/users/5/edit?sort=z"',
      'href abs undefined undefined "/abs"',
      'href abs.child {"slug":"a/b"} undefined "/abs/child/a%2Fb"',
      'href nourl undefined undefined null',
      'href nourl.kid undefined undefined null',
      'href nourl.kid {} {"lossy":false} null',
      'href opt undefined undefined "/opt"',
      'href opt {"a":"x","b":"q"} undefined "/opt/q"',
      'href opt {"a":"p"} undefined "/opt/p"',
      'href cfg {"flag":true} undefined "/cfg"',
      'href missing undefined undefined null',
      'href home {} {"absolute":true} "http://localhost/home"',
      'href users.user {"id":2} {"absolute":true} "http://localhost/users/2"',
    ],
  },
  {
    label: 'href builds fragments on a hash location, with its prefix',
    html5: false,
    run(router, trace) {
      hrefs(router, trace, HREF_CALLS);
      router.urlService.config.hashPrefix('!');
      trace.log('hashPrefix', router.urlService.config.hashPrefix());
      hrefs(router, trace, [['home'], ['home', {}, { absolute: true }]]);
    },
    expected: [
      'href home undefined undefined "#/home"',
      'href home {"#":"frag"} undefined "#/home#frag"',
      'href home.top {"t":"a b"} undefined "#/top/a%20b"',
      'href users undefined undefined "#/users"',
      'href users {"sort":"name","page":1} undefined "#/users?sort=name"',
      'href users {"sort":["a","b"],"page":3} undefined "#/users?sort=a&sort=b&page=3"',
      'href users {"page":"x"} undefined null',
      'href users.user {"id":5} undefined "#/users/5"',
      'href users.user {"id":"five"} undefined null',
      'href users.user.edit {"id":5,"sort":"z"} undefined "#/users/5/edit?sort=z"',
      'href abs undefined undefined "#/abs"',
      'href abs.child {"slug":"a/b"} undefined "#/abs/child/a%2Fb"',
      'href nourl undefined undefined null',
      'href nourl.kid undefined undefined null',
      'href nourl.kid {} {"lossy":false} null',
      'href opt undefined undefined "#/opt"',
      'href opt {"a":"x","b":"q"} undefined "#/opt/q"',
      'href opt {"a":"p"} undefined "#/opt/p"',
      'href cfg {"flag":true} undefined "#/cfg"',
      'href missing undefined undefined null',
      'href home {} {"absolute":true} "http://localhost/#/home"',
      'href users.user {"id":2} {"absolute":true} "http://localhost/#/users/2"',
      'hashPrefix "!"',
      'href home undefined undefined "#!/home"',
      'href home {} {"absolute":true} "http://localhost/#!/home"',
    ],
  },
  {
    label: 'href inherits, or not, and resolves relative names',
    async run(router, trace) {
      const { stateService } = router;
      await trace.outcome(
        'go',
        stateService.go('users.user', { id: 7, sort: 's' }),
      );
      hrefs(router, trace, [
        ['users.user.edit'],
        ['users.user.edit', { id: 8 }],
        ['users.user.edit', {}, { inherit: false }],
        ['.edit'],
        ['^'],
        ['^.^.home'],
        ['.edit', {}, { relative: 'users.user' }],
        ['home'],
        ['users'],
      ]);
    },
    expected: [
      'go resolved "users.user"',
      'href users.user.edit undefined undefined "/users/7/edit?sort=s"',
      'href users.user.edit {"id":8} undefined "/users/8/edit?sort=s"',
      'href users.user.edit {} {"inherit":false} null',
      'href .edit undefined undefined "/users/7/edit?sort=s"',
      'href ^ undefined undefined "/users?sort=s"',
      'href ^.^.home undefined undefined "/home"',
      'href .edit {} {"relative":"users.user"} "/users/7/edit?sort=s"',
      'href home undefined undefined "/home"',
      'href users undefined undefined "/users?sort=s"',
    ],
  },
  {
    label: 'is() and includes() read the current state and params',
    async run(router, trace) {
      const { stateService } = router;
      await trace.outcome(
        'go',
        stateService.go('users.user.edit', { id: 3, sort: 'n' }),
      );

      const checks: [
        string,
        Record<string, unknown>?,
        Record<string, unknown>?,
      ][] = [
        ['users.user.edit'],
        ['users.user'],
        ['users'],
        ['missing'],
        ['users.user.edit', { id: 3 }],
        ['users.user.edit', { id: '3' }],
        ['users.user.edit', { id: 4 }],
        ['users.user.edit', { sort: 'n', id: 3 }],
        ['users.user.edit', { other: 1 }],
        ['users', { sort: 'n' }],
        ['users', { sort: 'm' }],
        ['users.*'],
        ['users.**'],
        ['*.user.*'],
        ['**.edit'],
        ['home.**'],
        ['.edit', {}, { relative: 'users.user' }],
        ['^', {}, { relative: 'users.user.edit' }],
        ['^'],
      ];

      for (const [name, params, options] of checks) {
        trace.attempt(`is ${name} ${JSON.stringify(params)}`, () =>
          stateService.is(name, params, options),
        );
        trace.attempt(`includes ${name} ${JSON.stringify(params)}`, () =>
          stateService.includes(name, params, options),
        );
      }
    },
    expected: [
      'go resolved "users.user.edit"',
      'is users.user.edit undefined true',
      'includes users.user.edit undefined true',
      'is users.user undefined false',
      'includes users.user undefined true',
      'is users undefined false',
      'includes users undefined true',
      'is missing undefined undefined',
      'includes missing undefined undefined',
      'is users.user.edit {"id":3} true',
      'includes users.user.edit {"id":3} true',
      'is users.user.edit {"id":"3"} true',
      'includes users.user.edit {"id":"3"} true',
      'is users.user.edit {"id":4} false',
      'includes users.user.edit {"id":4} false',
      'is users.user.edit {"sort":"n","id":3} true',
      'includes users.user.edit {"sort":"n","id":3} true',
      'is users.user.edit {"other":1} true',
      'includes users.user.edit {"other":1} true',
      'is users {"sort":"n"} false',
      'includes users {"sort":"n"} true',
      'is users {"sort":"m"} false',
      'includes users {"sort":"m"} false',
      'is users.* undefined undefined',
      'includes users.* undefined false',
      'is users.** undefined undefined',
      'includes users.** undefined true',
      'is *.user.* undefined undefined',
      'includes *.user.* undefined true',
      'is **.edit undefined undefined',
      'includes **.edit undefined true',
      'is home.** undefined undefined',
      'includes home.** undefined false',
      'is .edit {} true',
      'includes .edit {} true',
      'is ^ {} false',
      'includes ^ {} true',
      'is ^ undefined false',
      'includes ^ undefined true',
    ],
  },
  {
    label: 'get() resolves names, relative to the current state by default',
    async run(router, trace) {
      const { stateService } = router;
      await trace.outcome('go', stateService.go('users.user', { id: 1 }));
      trace.log(
        'all',
        stateService.get().map(({ name }) => name),
      );

      for (const [name, base] of [
        ['users'],
        ['.edit'],
        ['^'],
        ['.user', 'users'],
        ['missing'],
      ])
        trace.attempt(
          `get ${name} ${base}`,
          () => stateService.get(name, base)?.name,
        );
    },
    expected: [
      'go resolved "users.user"',
      'all ["","home","home.top","users","users.user","users.user.edit","abs","abs.child","nourl","nourl.kid","opt","cfg","old"]',
      'get users undefined "users"',
      'get .edit undefined "users.user.edit"',
      'get ^ undefined "users"',
      'get .user users "users.user"',
      'get missing undefined undefined',
    ],
  },
  {
    label:
      'go() resolves relative names and inherits params; transitionTo() does not',
    async run(router, trace) {
      const { stateService } = router;
      await trace.outcome(
        'go users.user',
        stateService.go('users.user', { id: 2, sort: 'q' }),
      );
      trace.where();
      await trace.outcome('go .edit', stateService.go('.edit'));
      trace.where();
      await trace.outcome('go ^', stateService.go('^'));
      trace.where();
      await trace.outcome('go ^.^.home', stateService.go('^.^.home'));
      trace.where();
      await trace.outcome(
        'transitionTo users.user.edit',
        stateService.transitionTo('users.user.edit', {}),
      );
      await trace.outcome('go abs', stateService.go('abs'));
      await trace.outcome(
        'go users.user bad id',
        stateService.go('users.user', { id: 'x' }),
      );
      await trace.outcome('go missing', stateService.go('missing'));
      trace.attempt('go .rel without a base', () => {
        void stateService.transitionTo('.rel');
      });
      trace.where();
      // Core binds every method.
      const { go, href, is } = stateService;
      await trace.outcome('bound go', go('home'));
      trace.log('bound href is', href('users'), is('home'));
    },
    expected: [
      'go users.user resolved "users.user"',
      'at users.user {"#":null,"sort":"q","page":1,"id":2} /users/2?sort=q',
      'go .edit resolved "users.user.edit"',
      'at users.user.edit {"#":null,"sort":"q","page":1,"id":2} /users/2/edit?sort=q',
      'go ^ resolved "users.user"',
      'at users.user {"#":null,"sort":"q","page":1,"id":2} /users/2?sort=q',
      'go ^.^.home resolved "home"',
      'at home {"#":null} /home',
      'defaultErrorHandler ERROR',
      'transitionTo users.user.edit rejected ERROR',
      'defaultErrorHandler ERROR',
      'go abs rejected ERROR',
      'defaultErrorHandler ERROR',
      'go users.user bad id rejected ERROR',
      "go missing rejected INVALID Could not resolve 'missing' from state 'home'",
      "go .rel without a base threw Error No reference point given for path '.rel'",
      'at home {"#":null} /home',
      'bound go resolved "home"',
      'bound href is "/users" true',
    ],
  },
  {
    label: 'reload() exits and re-enters from the given state',
    async run(router, trace) {
      const { stateService, transitionService } = router;
      await trace.outcome('go', stateService.go('users.user.edit', { id: 1 }));

      transitionService.onEnter({}, (_trans, state) => {
        trace.log('enter', state.name);
      });

      await trace.outcome('reload', stateService.reload());
      await trace.outcome(
        'reload users.user',
        stateService.reload('users.user'),
      );
      trace.attempt('reload missing', () => {
        void stateService.reload('missing');
      });
      trace.where();
    },
    expected: [
      'go resolved "users.user.edit"',
      'enter ""',
      'enter "users"',
      'enter "users.user"',
      'enter "users.user.edit"',
      'reload resolved "users.user.edit"',
      'enter "users.user"',
      'enter "users.user.edit"',
      'reload users.user resolved "users.user.edit"',
      "reload missing threw Error No such reload state 'missing'",
      'at users.user.edit {"#":null,"page":1,"id":1} /users/1/edit',
    ],
  },
  {
    label: 'onInvalid() callbacks run in turn until one redirects',
    async run(router, trace) {
      const { stateService } = router;

      const first = stateService.onInvalid((to, from) => {
        // A root target's name() is its state object, in core too.
        trace.log('first', to.name(), from.state()?.name, from.params());

        return undefined;
      });

      // oxlint-disable-next-line typescript/require-await -- an async callback is the case: core awaits its promise
      stateService.onInvalid(async (to) => {
        trace.log('second', to.name(), to.params());

        if (to.name() === 'gone')
          return stateService.target('users.user', { id: 9 });

        if (to.name() === 'elsewhere') return stateService.target('nowhere');

        return undefined;
      });

      await trace.outcome('go gone', stateService.go('gone', { x: 1 }));
      trace.where();
      first();
      await trace.outcome('go elsewhere', stateService.go('elsewhere'));
      await trace.outcome('go nope', stateService.go('nope'));
      trace.where();
    },
    expected: [
      'first "gone" "" {}',
      'second "gone" {"x":1}',
      'go gone resolved "users.user"',
      'at users.user {"#":null,"page":1,"id":9} /users/9',
      'second "elsewhere" {}',
      "go elsewhere rejected INVALID No such state 'nowhere'",
      'second "nope" {}',
      "go nope rejected INVALID Could not resolve 'nope' from state 'users.user'",
      'at users.user {"#":null,"page":1,"id":9} /users/9',
    ],
  },
  {
    label:
      'an onInvalid redirect is superseded by a transition that starts meanwhile',
    async run(router, trace) {
      const { stateService } = router;

      stateService.onInvalid(async () => {
        await settle();

        return stateService.target('home');
      });

      const invalid = trace.outcome('go gone', stateService.go('gone'));
      await trace.outcome('go users', stateService.go('users'));
      await invalid;
      trace.where();
    },
    expected: [
      'go users resolved "users"',
      'go gone rejected SUPERSEDED',
      'at users {"#":null,"page":1} /users',
    ],
  },
  {
    label: 'sync() reads the path, search and hash into params',
    async run(router, trace) {
      const { urlService } = router;

      for (const url of [
        '/users?sort=name&page=2',
        '/users/5?sort=a&sort=b',
        '/users/5/edit?sort=a%20b#frag',
        '/home#x',
        '/users?page=0',
        '/opt',
        '/opt/p',
        '/cfg',
        '/top/a%2Fb',
        '/abs/child/zz',
        '/abs',
        '/nowhere',
      ]) {
        urlService.url(url);
        urlService.sync();
        await settle();
        trace.where(url);
      }

      urlService.url('/home');
      urlService.sync({ defaultPrevented: true });
      await settle();
      trace.where('prevented');
    },
    expected: [
      '/users?sort=name&page=2 users {"#":null,"sort":"name","page":2} /users?sort=name&page=2',
      '/users/5?sort=a&sort=b users.user {"#":null,"sort":["a","b"],"page":1,"id":5} /users/5?sort=a&sort=b',
      '/users/5/edit?sort=a%20b#frag users.user.edit {"#":"frag","sort":"a b","page":1,"id":5} /users/5/edit?sort=a%20b#frag',
      '/home#x home {"#":"x"} /home#x',
      '/users?page=0 users {"#":null,"page":0} /users?page=0',
      '/opt opt {"#":null,"a":"x","b":"y"} /opt',
      '/opt/p opt {"#":null,"a":"p","b":"y"} /opt/p',
      '/cfg cfg {"#":null,"flag":false,"data":null} /cfg',
      '/top/a%2Fb home.top {"#":null,"t":"a/b"} /top/a%2Fb',
      '/abs/child/zz abs.child {"#":null,"slug":"zz"} /abs/child/zz',
      '/abs abs.child {"#":null,"slug":"zz"} /abs',
      '/nowhere abs.child {"#":null,"slug":"zz"} /nowhere',
      'prevented abs.child {"#":null,"slug":"zz"} /home',
    ],
  },
  {
    label: 'a transition writes its url: replace, location false and redirects',
    async run(router, trace) {
      const { stateService, urlService } = router;
      const changes: string[] = [];
      urlService.onChange((event) => changes.push(String(event.url)));
      await trace.outcome(
        'go users',
        stateService.go('users', { sort: 'x y', page: 3 }),
      );
      trace.where();
      await trace.outcome(
        'go users.user replace',
        stateService.go('users.user', { id: 4 }, { location: 'replace' }),
      );
      trace.where();
      await trace.outcome(
        'go home no location',
        stateService.go('home', {}, { location: false }),
      );
      trace.where();
      await trace.outcome('go old', stateService.go('old'));
      trace.where();
      await trace.outcome('go nourl', stateService.go('nourl'));
      trace.where();
      await trace.outcome('go cfg', stateService.go('cfg', { flag: true }));
      trace.where();
      trace.log('changes', changes);
    },
    expected: [
      'go users resolved "users"',
      'at users {"#":null,"sort":"x y","page":3} /users?sort=x%20y&page=3',
      'go users.user replace resolved "users.user"',
      'at users.user {"#":null,"sort":"x y","page":3,"id":4} /users/4?sort=x%20y&page=3',
      'go home no location resolved "home"',
      'at home {"#":null} /users/4?sort=x%20y&page=3',
      'go old resolved "home"',
      'at home {"#":null} /users/4?sort=x%20y&page=3',
      'go nourl resolved "nourl"',
      'at nourl {"#":null} /users/4?sort=x%20y&page=3',
      'go cfg resolved "cfg"',
      'at cfg {"#":null,"flag":true,"data":null} /cfg',
      'changes ["/users?sort=x%20y&page=3","/users/4?sort=x%20y&page=3","/cfg"]',
    ],
  },
  {
    label: 'an ignored or aborted url sync puts the url back',
    async run(router, trace) {
      const { stateService, transitionService, urlService } = router;
      await trace.outcome('go home', stateService.go('home'));
      urlService.rules.when('/alias', () => ({ state: 'home' }));
      urlService.url('/alias');
      urlService.sync();
      await settle();
      trace.where('after ignored');

      transitionService.onBefore({ to: 'users' }, () => false);
      urlService.url('/users');
      urlService.sync();
      await settle();
      trace.where('after aborted');

      urlService.url('/old');
      urlService.sync();
      await settle();
      trace.where('after redirect');
    },
    expected: [
      'go home resolved "home"',
      'after ignored home {"#":null} /home',
      'after aborted home {"#":null} /home',
      'after redirect home {"#":null} /home',
    ],
  },
  {
    label: 'when() takes patterns, matchers, regexps and functions',
    async run(router, trace) {
      const { urlService, urlMatcherFactory } = router;
      const { rules } = urlService;

      rules.when('/legacy/:id', '/users/:id');
      rules.when(/^\/re\/(\w+)\/(\w+)$/, '/users/$2?sort=$1');
      rules.when(/^\/fn\/(\d+)$/, (match: unknown) => {
        // SAFETY: a regexp rule's match is the exec result.
        const [, id] = match as RegExpExecArray;

        return `/users/${id}`;
      });
      rules.when(urlMatcherFactory.compile('/m/:id?q'), (match: unknown) => ({
        state: 'users.user',
        // SAFETY: a matcher rule's match is its params.
        params: { id: Number((match as { id: string }).id) },
      }));
      rules.when(
        (url) => url.path === '/raw' && { raw: true },
        () => '/home',
      );
      rules.when('/target', () =>
        router.stateService.target('opt', { a: 'z' }),
      );
      rules.when((url) => url.path === '/ident' && '/opt/i');
      rules.when(/^\/dd\/(\d+)$/, '/users/1?sort=$$');
      // A state declaration makes a STATE rule, as the registry's own do.
      const stateRule = rules.when(router.stateRegistry.get('abs.child')!);
      trace.log('state rule', stateRule.type, stateRule.state?.name);

      for (const url of [
        '/legacy/3',
        '/re/name/4',
        '/fn/6',
        '/m/7?q=1',
        '/raw',
        '/target',
        '/ident',
        '/dd/5',
      ]) {
        urlService.url(url);
        urlService.sync();
        await settle();
        trace.where(url);
      }
    },
    expected: [
      'state rule "STATE" "abs.child"',
      '/legacy/3 (root) {} /users/3',
      '/re/name/4 (root) {} /users/4?sort=$1',
      '/fn/6 (root) {} /users/6',
      '/m/7?q=1 users.user {"#":null,"page":1,"id":7} /users/7',
      '/raw users.user {"#":null,"page":1,"id":7} /home',
      '/target opt {"#":null,"a":"z","b":"y"} /opt/z',
      '/ident opt {"#":null,"a":"z","b":"y"} /opt/i',
      '/dd/5 opt {"#":null,"a":"z","b":"y"} /users/1?sort=/dd/5',
    ],
  },
  {
    label:
      'rules sort by priority, type and specificity; equal ones by match weight',
    run(router, trace) {
      const { urlService } = router;
      const { rules } = urlService;

      const show = (path: string, search: Record<string, string> = {}) => {
        const best = urlService.match({ path, search, hash: '' });
        trace.log(
          `match ${path} ${JSON.stringify(search)}`,
          // Core returns the first rule's falsy match where the runtime returns undefined.
          best
            ? {
                type: best.rule.type,
                match: best.match,
                weight: best.weight,
                state: best.rule.state?.name,
              }
            : 'none',
        );
      };

      rules.when('/p/:a?q', () => 'first');
      rules.when('/p/:b?r&s', () => 'second');
      rules.when(/^\/p\/.*$/, () => 'regexp', { priority: -1 });
      rules.when('/p/{n:int}', () => 'int');
      rules.when('/hi', () => 'low');
      const high = rules.when('/hi', () => 'high', { priority: 5 });

      show('/p/1');
      show('/p/1', { q: 'x' });
      show('/p/1', { r: 'x' });
      show('/p/1', { r: 'x', s: 'y' });
      show('/p/abc', { q: 'x' });
      show('/hi');
      show('/opt');
      show('/opt/a/b');
      show('/users/5');
      show('/zzz');
      trace.log(
        'types',
        rules.rules().map((rule) => [rule.type, rule.priority]),
      );
      rules.removeRule(high);
      show('/hi');
      rules.sort((a, b) => b.$id - a.$id);
      trace.log(
        'custom sort',
        rules.rules().map((rule) => rule.$id),
      );
      show('/p/1');
    },
    expected: [
      'match /p/1 {} {"type":"URLMATCHER","match":{"n":1},"weight":0.000001}',
      'match /p/1 {"q":"x"} {"type":"URLMATCHER","match":{"a":"1","q":"x"},"weight":1}',
      'match /p/1 {"r":"x"} {"type":"URLMATCHER","match":{"b":"1","r":"x"},"weight":0.5}',
      'match /p/1 {"r":"x","s":"y"} {"type":"URLMATCHER","match":{"b":"1","r":"x","s":"y"},"weight":1}',
      'match /p/abc {"q":"x"} {"type":"URLMATCHER","match":{"a":"abc","q":"x"},"weight":1}',
      'match /hi {} {"type":"URLMATCHER","match":{},"weight":0.000001}',
      'match /opt {} {"type":"STATE","match":{"a":"x","b":"y"},"weight":1,"state":"opt"}',
      'match /opt/a/b {} {"type":"STATE","match":{"a":"a","b":"b"},"weight":1,"state":"opt"}',
      'match /users/5 {} {"type":"STATE","match":{"id":5,"page":1},"weight":0.5,"state":"users.user"}',
      'match /zzz {} "none"',
      'types [["URLMATCHER",5],["STATE",0],["STATE",0],["STATE",0],["STATE",0],["URLMATCHER",0],["STATE",0],["STATE",0],["STATE",0],["URLMATCHER",0],["URLMATCHER",0],["URLMATCHER",0],["STATE",0],["STATE",0],["REGEXP",-1]]',
      'match /hi {} {"type":"URLMATCHER","match":{},"weight":0.000001}',
      'custom sort [13,12,11,10,9,8,7,6,5,4,3,2,1,0]',
      'match /p/1 {} {"type":"URLMATCHER","match":{"n":1},"weight":0.000001}',
    ],
  },
  {
    label: 'otherwise() and initial() take urls, targets and functions',
    async run(router, trace) {
      const { urlService, stateService } = router;
      const { rules } = urlService;

      rules.initial('/users');
      rules.otherwise({ state: 'home' });

      for (const url of ['', '/', '/missing']) {
        urlService.url(url);
        urlService.sync();
        await settle();
        trace.where(JSON.stringify(url));
      }

      rules.otherwise(stateService.target('users.user', { id: 1 }));
      urlService.url('/missing2');
      urlService.sync();
      await settle();
      trace.where('/missing2');

      rules.otherwise(
        (_match: unknown, url: { path: string }) =>
          `/users?sort=${url.path.slice(1)}`,
      );
      urlService.url('/fallback');
      urlService.sync();
      await settle();
      trace.where('/fallback');

      trace.attempt('otherwise(42)', () => {
        // SAFETY: an untyped caller may pass anything.
        // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- the case feeds a value no declared type admits
        rules.otherwise(42 as unknown as string);
      });
      trace.attempt('when(42)', () => {
        // SAFETY: as above.
        // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- as above
        rules.when(42 as unknown as string);
      });
      trace.attempt('rule({})', () => {
        // SAFETY: as above.
        rules.rule({} as never);
      });
      trace.attempt('when(/g/g)', () => {
        rules.when(/g/g, '/home');
      });
      trace.attempt('when(/y/y)', () => {
        rules.when(/y/y, '/home');
      });
    },
    expected: [
      '"" (root) {} /users',
      '"/" (root) {} /users',
      '"/missing" home {"#":null} /home',
      '/missing2 users.user {"#":null,"page":1,"id":1} /users/1',
      '/fallback users.user {"#":null,"page":1,"id":1} /users?sort=fallback',
      "otherwise(42) threw Error 'handler' must be a string, function, TargetState, or have a state: 'newtarget' property",
      "when(42) threw Error invalid 'what' in when()",
      'rule({}) threw Error invalid rule',
      'when(/g/g) threw Error Rule RegExp must not be global or sticky',
      'when(/y/y) threw Error Rule RegExp must not be global or sticky',
    ],
  },
  {
    label: "otherwise() and initial() pass a target definition's options",
    async run(router, trace) {
      const { transitionService, urlService } = router;
      const { rules } = urlService;

      transitionService.onSuccess({}, (transition) => {
        const { location, custom } = transition.options();
        trace.log('options', location, custom);
      });

      rules.initial({
        state: 'users.user',
        params: { id: 1 },
        options: { location: false },
      });
      rules.otherwise({
        state: 'home',
        options: { location: 'replace', custom: { from: 'otherwise' } },
      });

      for (const url of ['/', '/missing']) {
        urlService.url(url);
        urlService.sync();
        await settle();
        trace.where(JSON.stringify(url));
      }
    },
    expected: [
      'options false {}',
      '"/" users.user {"#":null,"page":1,"id":1} /',
      'options "replace" {"from":"otherwise"}',
      '"/missing" home {"#":null} /home',
    ],
  },
  {
    label: 'removing a rule, and deregistering a state, stop its matches',
    run(router, trace) {
      const { urlService, stateRegistry } = router;

      const remove = urlService.rules.rule(
        urlService.rules.urlRuleFactory.create('/gone', () => '/home'),
      );

      trace.log('match /gone', urlService.match({ path: '/gone' })?.rule.type);
      remove();
      trace.log('match /gone', urlService.match({ path: '/gone' })?.rule.type);
      trace.log(
        'match /users/1',
        urlService.match({ path: '/users/1' })?.rule.type,
      );
      stateRegistry.deregister('users');
      trace.log(
        'match /users/1',
        urlService.match({ path: '/users/1' })?.rule.type,
      );
      stateRegistry.register({ name: 'later', url: '/later/:x' });
      trace.log(
        'match /later/1',
        urlService.match({ path: '/later/1' })?.match,
      );
    },
    expected: [
      'match /gone "URLMATCHER"',
      'match /gone undefined',
      'match /users/1 "STATE"',
      'match /users/1 undefined',
      'match /later/1 {"x":"1"}',
    ],
  },
  {
    label:
      'the memory location parses and rebuilds its url, and reports changes',
    run(router, trace) {
      const { urlService } = router;
      const seen: unknown[] = [];
      const stop = urlService.onChange((event) => seen.push(event.url));

      for (const url of [
        '/a?x=1&x=2&y#h',
        '/a?b=c=d&&e=#?q',
        '/a#h?x=1',
        '/p%20q?k=v%20w',
        '',
      ]) {
        trace.log(`url ${url}`, urlService.url(url), urlService.parts());
      }

      urlService.url('/same');
      urlService.url('/same');
      stop();
      urlService.url('/after');
      trace.log('seen', seen);
    },
    expected: [
      'url /a?x=1&x=2&y#h "/a?x=1&x=2&y=#h" {"path":"/a","search":{"x":["1","2"],"y":""},"hash":"h"}',
      'url /a?b=c=d&&e=#?q "/a?b=c=d&e=#?q" {"path":"/a","search":{"b":"c=d","e":""},"hash":"?q"}',
      'url /a#h?x=1 "/a#h?x=1" {"path":"/a","search":{},"hash":"h?x=1"}',
      'url /p%20q?k=v%20w "/p%20q?k=v%20w" {"path":"/p%20q","search":{"k":"v%20w"},"hash":""}',
      'url  "" {"path":"","search":{},"hash":""}',
      'seen ["/a?x=1&x=2&y#h","/a?b=c=d&&e=#?q","/a#h?x=1","/p%20q?k=v%20w","","/same"]',
    ],
  },
  {
    label: 'urlService.config registers types and sets matching modes',
    states: [],
    async run(router, trace) {
      const { urlService, stateRegistry, stateService, urlMatcherFactory } =
        router;

      const { config } = urlService;

      config.type('upper', {
        pattern: /[A-Z]+/,
        is: (value: unknown) =>
          // oxlint-disable-next-line anti-slop/no-runtime-typeof -- a param type's is() receives core's untyped value
          typeof value === 'string' && /^[A-Z]*$/.test(value),
        encode: (value: unknown) => String(value).toLowerCase(),
        decode: (value: string) => value.toUpperCase(),
        equals: (a: unknown, b: unknown) => a === b,
      });

      trace.log('type upper', config.type('upper')?.name);
      trace.log('type int', config.type('int')?.name);
      trace.log('type missing', config.type('missing'));
      // A built-in may be replaced once; a name registered before throws.
      trace.attempt('replace date', () => {
        config.type('date', { pattern: /\d+/ });
      });
      trace.log('type date', config.type('date')?.pattern.source);
      trace.attempt('replace date again', () => {
        config.type('date', { pattern: /x/ });
      });
      trace.attempt('type upper again', () => {
        config.type('upper', { pattern: /x/ });
      });
      trace.log(
        'defaults',
        config.strictMode(),
        config.caseInsensitive(),
        config.defaultSquashPolicy(),
      );
      trace.attempt('bad squash', () => {
        // SAFETY: an untyped caller may pass anything.
        // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- the case feeds a value no declared type admits
        config.defaultSquashPolicy(1 as unknown as string);
      });

      stateRegistry.register({ name: 'shout', url: '/shout/{word:upper}' });
      config.strictMode(false);
      config.caseInsensitive(true);
      config.defaultSquashPolicy('~');
      trace.log(
        'set',
        config.strictMode(),
        config.caseInsensitive(),
        config.defaultSquashPolicy(),
      );

      const loose: CaseState = {
        name: 'loose',
        url: '/Loose/:p',
        params: { p: { value: 'd' } },
      };

      stateRegistry.register(loose);
      // A type with only a pattern takes core's defaults for the rest.
      config.type('word', { pattern: /[a-z]+/ });
      stateRegistry.register({ name: 'w', url: '/w/{x:word}' });
      trace.log('href w', stateService.href('w', { x: 'abc' }));
      await trace.outcome('go w', stateService.go('w', { x: 'abc' }));
      trace.where();

      for (const path of [
        '/shout/abc',
        '/shout/ABC',
        '/shout/ABC/',
        '/loose/~',
        '/LOOSE/v/',
        '/loose',
      ]) {
        const best = urlService.match({ path });
        trace.log(`match ${path}`, best?.rule.state?.name, best?.match);
      }

      trace.log('href shout', stateService.href('shout', { word: 'HEY' }));
      trace.log(
        'href loose',
        stateService.href('loose'),
        stateService.href('loose', { p: 'q' }),
      );

      const matcher = urlMatcherFactory.compile('/x/{id:int}?q', {
        params: { q: { value: 'z' } },
      });

      trace.log(
        'compiled',
        matcher.exec('/x/5', { q: 'a' }, 'h'),
        matcher.exec('/x/no'),
      );
      trace.log(
        'format',
        matcher.format({ id: 5 }),
        matcher.format({ id: 'no' }),
      );
      trace.log(
        'validates',
        matcher.validates({ id: 5 }),
        matcher.validates({ id: 'no' }),
        matcher.validates({}),
      );

      urlService.url('/shout/OK');
      urlService.sync();
      await settle();
      trace.where();
    },
    expected: [
      'type upper "upper"',
      'type int "int"',
      'type missing undefined',
      'replace date undefined',
      'type date "\\\\d+"',
      "replace date again threw Error A type named 'date' has already been defined.",
      "type upper again threw Error A type named 'upper' has already been defined.",
      'defaults true false false',
      'bad squash threw Error Invalid squash policy: 1. Valid policies: false, true, arbitrary-string',
      'set false true "~"',
      'href w "/w/abc"',
      'go w resolved "w"',
      'at w {"#":null,"x":"abc"} /w/abc',
      'match /shout/abc undefined undefined',
      'match /shout/ABC undefined undefined',
      'match /shout/ABC/ undefined undefined',
      'match /loose/~ "loose" {"p":"d"}',
      'match /LOOSE/v/ "loose" {"p":"v"}',
      'match /loose undefined undefined',
      'href shout null',
      'href loose "/Loose/~" "/Loose/q"',
      'compiled {"id":5,"q":"a","#":"h"} null',
      'format "/x/5" null',
      'validates true false true',
      'at w {"#":null,"x":"abc"} /shout/OK',
    ],
  },
  {
    label:
      "a state's url appends its own matcher to its parent's, as compiled when each registered",
    states: [
      { name: 'a', url: '/a/:x' },
      { name: 'a.b', url: '/b/:x' },
      { name: 'p', url: '/p/:o', params: { o: { value: 'd' } } },
      {
        name: 'sq',
        url: '/sq/:s',
        params: { s: { value: 'z', squash: true } },
      },
      { name: 'sq.k', url: '/k' },
      { name: 'sl', url: '/sl' },
      { name: 'sl.n', url: '?q' },
      { name: 'sl.m', url: '-:y' },
      { name: 'ci', url: '/CI' },
    ],
    run(router, trace) {
      const { stateRegistry, urlService } = router;
      const { config } = urlService;

      config.defaultSquashPolicy('~');
      config.caseInsensitive(true);
      config.strictMode(false);
      config.type('int', {
        pattern: /[0-9]+/,
        is: (value: unknown) => value instanceof Object,
        encode: (value: unknown) => JSON.stringify(value),
        decode: (value: string) => ({ n: value }),
        equals: (a: unknown, b: unknown) =>
          JSON.stringify(a) === JSON.stringify(b),
      });
      stateRegistry.register({ name: 'p.c', url: '/c/{m:int}?{k:int}' });

      const pce: CaseState = {
        name: 'p.c.e',
        url: '/e/:w',
        params: { w: { value: 'v' } },
      };

      stateRegistry.register(pce);
      stateRegistry.register({ name: 'ci.k', url: '/K' });

      for (const name of [
        'a.b',
        'p.c',
        'p.c.e',
        'sq.k',
        'sl.n',
        'sl.m',
        'ci.k',
      ]) {
        const url = stateRegistry.matcher.find(name)?.url;

        trace.log(
          `url ${name}`,
          url?.pattern,
          String(url),
          url?.parameters().map(({ id }) => id),
        );
      }

      for (const path of [
        '/a/1/b/2',
        '/p/1/c/2',
        '/p/d/c/2/e/v',
        '/p/d/c/2/e/~',
        '/P/d/C/2/',
        '/sq/k',
        '/sq/z/k',
        '/sq//k',
        '/sl',
        '/sl-7',
        '/ci/k',
        '/CI/K/',
      ]) {
        const match = urlService.match({ path, search: { k: '3', q: 'r' } });

        trace.log(`match ${path}`, match?.rule.state?.name, match?.match);
      }

      hrefs(router, trace, [
        ['a.b', { x: 1 }],
        ['p.c', { m: { n: '2' } }],
        ['p.c.e', { o: 'd', m: { n: '2' }, w: 'v' }],
        ['sq.k'],
        ['sq.k', { s: 'q' }],
        ['sl.n', { q: 'r' }],
        ['sl.m', { y: 7 }],
        ['ci.k'],
      ]);
    },
    expected: [
      'url a.b "/b/:x" "/b/:x" ["x","x"]',
      'url p.c "/c/{m:int}?{k:int}" "/c/{m:int}?{k:int}" ["o","m","k"]',
      'url p.c.e "/e/:w" "/e/:w" ["o","m","k","w"]',
      'url sq.k "/k" "/k" ["s"]',
      'url sl.n "?q" "?q" ["q"]',
      'url sl.m "-:y" "-:y" ["y"]',
      'url ci.k "/K" "/K" []',
      'match /a/1/b/2 "a.b" {"x":"2"}',
      'match /p/1/c/2 "p.c" {"o":"1","m":{"n":"2"},"k":{"n":"3"}}',
      'match /p/d/c/2/e/v "p.c.e" {"o":"d","m":{"n":"2"},"w":"v","k":{"n":"3"}}',
      'match /p/d/c/2/e/~ "p.c.e" {"o":"d","m":{"n":"2"},"w":"v","k":{"n":"3"}}',
      'match /P/d/C/2/ "p.c" {"o":"d","m":{"n":"2"},"k":{"n":"3"}}',
      'match /sq/k "sq" {"s":"k"}',
      'match /sq/z/k "sq.k" {"s":"z"}',
      'match /sq//k "sq.k" {"s":"z"}',
      'match /sl "sl.n" {"q":"r"}',
      'match /sl-7 "sl.m" {"y":"7"}',
      'match /ci/k "ci.k" {}',
      'match /CI/K/ "ci.k" {}',
      'href a.b {"x":1} undefined "/a/1/b/1"',
      'href p.c {"m":{"n":"2"}} undefined "/p/d/c/%7B%22n%22%3A%222%22%7D"',
      'href p.c.e {"o":"d","m":{"n":"2"},"w":"v"} undefined "/p/d/c/%7B%22n%22%3A%222%22%7D/e/~"',
      'href sq.k undefined undefined "/sq/k"',
      'href sq.k {"s":"q"} undefined "/sq/q/k"',
      'href sl.n {"q":"r"} undefined "/sl?q=r"',
      'href sl.m {"y":7} undefined "/sl-7"',
      'href ci.k undefined undefined "/CI/K"',
    ],
  },
  {
    label: 'a rule of a custom type weighs nothing in the sort',
    states: [{ name: 'home', url: '/home' }],
    run({ urlService }, trace) {
      const { rules } = urlService;

      const make = (path: string, type: string) => {
        const rule = rules.urlRuleFactory.create(
          (url: { path: string }) => url.path === path && { path },
          () => '/home',
        );

        // SAFETY: an untyped caller may set any type.
        Object.assign(rule, { type });
        rules.rule(rule);
      };

      make('/one', 'CUSTOM');
      make('/two', 'RAW');
      make('/three', 'MINE');
      rules.when(/^\/four$/, '/home');
      rules.sort();
      trace.log(
        'order',
        rules.rules().map(({ type }) => type),
      );

      for (const path of ['/one', '/two', '/three', '/four', '/home'])
        trace.log(`match ${path}`, urlService.match({ path })?.rule.type);
    },
    expected: [
      'order ["CUSTOM","MINE","RAW","REGEXP","STATE"]',
      'match /one "CUSTOM"',
      'match /two "RAW"',
      'match /three "MINE"',
      'match /four "REGEXP"',
      'match /home "STATE"',
    ],
  },
  {
    label: 'a state registered before a queued child throws keeps its url rule',
    states: [],
    run({ stateRegistry, urlService }, trace) {
      trace.attempt(
        'register p.bad',
        () => stateRegistry.register({ name: 'p.bad', url: '/:id/:id' }).name,
      );
      trace.attempt(
        'register p',
        () => stateRegistry.register({ name: 'p', url: '/p' }).name,
      );
      trace.log(
        'states',
        stateRegistry.get().map(({ name }) => name),
        urlService.rules.rules().map((rule) => rule.state?.name),
      );
      trace.log('match /p', urlService.match({ path: '/p' })?.rule.state?.name);
    },
    expected: [
      'register p.bad "p.bad"',
      "register p threw Error Duplicate parameter name 'id' in pattern '/:id/:id'",
      'states ["","p"] ["p"]',
      'match /p "p"',
    ],
  },
  {
    label: 'a listener that throws skips no url rule',
    states: [],
    run({ stateRegistry, urlService }, trace) {
      stateRegistry.onStatesChanged(() => {
        throw new Error('listener');
      });
      trace.attempt(
        'register a',
        () => stateRegistry.register({ name: 'a', url: '/a' }).name,
      );
      trace.log(
        'rules',
        urlService.rules.rules().map((rule) => rule.state?.name),
      );
      trace.attempt('deregister a', () =>
        stateRegistry.deregister('a').map(({ name }) => name),
      );
      trace.log(
        'rules',
        urlService.rules.rules().map((rule) => rule.state?.name),
      );
    },
    expected: [
      'register a threw Error listener',
      'rules ["a"]',
      'deregister a threw Error listener',
      'rules []',
    ],
  },
  {
    label: "queued siblings register in core's queue order",
    states: [],
    run({ stateRegistry, urlService }, trace) {
      for (const [name, url] of [
        ['p.a', '/:x'],
        ['p.b', '/:y'],
        ['p.c.d', '/d'],
        ['p.c', '/c'],
        ['p', '/p'],
      ])
        stateRegistry.register({ name, url });

      trace.log(
        'states',
        stateRegistry.get().map(({ name }) => name),
      );
      trace.log(
        'match /p/v',
        urlService.match({ path: '/p/v' })?.rule.state?.name,
      );
      trace.log(
        'deregister p',
        stateRegistry.deregister('p').map(({ name }) => name),
      );
    },
    expected: [
      'states ["","p","p.b","p.c","p.a","p.c.d"]',
      'match /p/v "p.b"',
      'deregister p ["p.c.d","p.a","p.c","p.b","p"]',
    ],
  },
  {
    label: 'deferIntercept() sets the flag listen() reads',
    states: [],
    run({ urlService }, trace) {
      trace.log('initial', urlService.interceptDeferred);
      urlService.deferIntercept();
      trace.log('deferred', urlService.interceptDeferred);
      urlService.deferIntercept(false);
      trace.log('undeferred', urlService.interceptDeferred);
    },
    expected: ['initial false', 'deferred true', 'undeferred false'],
  },
  {
    label: 'listen() returns one stop function until listen(false) clears it',
    async run(router, trace) {
      const { urlService } = router;
      const first = urlService.listen();
      trace.log('same', urlService.listen() === first);
      trace.log('same with true', urlService.listen(true) === first);
      urlService.url('/home');
      await settle();
      trace.where('listening');
      trace.log('listen(false)', urlService.listen(false));
      trace.log('listen(false) again', urlService.listen(false));
      urlService.url('/users');
      await settle();
      trace.where('stopped');
      trace.log('new after false', urlService.listen() !== first);
      urlService.url('/users/5');
      await settle();
      trace.where('listening again');
    },
    expected: [
      'same true',
      'same with true true',
      'listening home {"#":null} /home',
      'listen(false) undefined',
      'listen(false) again undefined',
      'stopped home {"#":null} /users',
      'new after false true',
      'listening again users.user {"#":null,"page":1,"id":5} /users/5',
    ],
  },
  {
    label:
      'the stop function stops listening, and listen() hands it back until listen(false)',
    async run(router, trace) {
      const { urlService } = router;
      const stop = urlService.listen();
      stop();
      urlService.url('/home');
      await settle();
      trace.where('stopped');
      trace.log('same', urlService.listen() === stop);
      urlService.url('/users');
      await settle();
      trace.where('still stopped');
      urlService.listen(false);
      urlService.listen();
      urlService.url('/users/5');
      await settle();
      trace.where('listening');
    },
    expected: [
      'stopped (root) {} /home',
      'same true',
      'still stopped (root) {} /users',
      'listening users.user {"#":null,"page":1,"id":5} /users/5',
    ],
  },
  {
    label: 'listen() syncs a url with no state rule through otherwise()',
    async run(router, trace) {
      const { urlService } = router;
      urlService.rules.otherwise('/home');
      urlService.listen();
      urlService.url('/nowhere');
      await settle();
      trace.where();
    },
    expected: ['at home {"#":null} /home'],
  },
  {
    label: 'plugin() installs by name, and dispose() disposes every plugin',
    states: [],
    run(router, trace) {
      function namedPlugin(owner: unknown, options: { tag?: string }) {
        trace.log('constructed', owner === router, options);

        return {
          name: `named${options.tag ?? ''}`,
          dispose: (disposer: unknown) =>
            trace.log('plugin disposed', disposer === router),
        };
      }

      const plugin = router.plugin(namedPlugin, { tag: '1' });
      trace.log('getPlugin', router.getPlugin('named1') === plugin);
      trace.log('getPlugin missing', router.getPlugin('none'));
      trace.log(
        'getPlugin all',
        router.getPlugin().some((each) => each === plugin),
      );

      trace.attempt('nameless', () => {
        router.plugin(function nameless() {
          return { name: '' };
        });
      });

      router.dispose({
        dispose: (disposer: unknown) =>
          trace.log('one disposed', disposer === router),
      });

      router.dispose();
      router.dispose();
    },
    expected: [
      'constructed true {"tag":"1"}',
      'getPlugin true',
      'getPlugin missing undefined',
      'getPlugin all true',
      'nameless threw Error Required property `name` missing on plugin: [object Object]',
      'one disposed true',
      'plugin disposed true',
    ],
  },
];

/** Runs a case on a fresh router and returns its trace. */
export const runCase = async (
  engine: RouterEngine,
  { html5 = true, states = STATES, run }: RouterCase,
): Promise<string[]> => {
  const router = engine.create(html5);

  for (const state of states) router.stateRegistry.register({ ...state });

  const trace = caseTrace(engine, router);
  await run(router, trace);
  await settle();

  return trace.lines;
};
