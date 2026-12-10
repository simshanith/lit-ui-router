/// <reference types="vitest/globals" />

import { BrowserLocationConfig as CoreConfig } from '@uirouter/core';
import { BrowserLocationConfig } from '../browser-location-config.js';

// The copy must answer as core 6.1.2's BrowserLocationConfig does; each case runs both.
const locations = [
  { port: '', protocol: 'https:', hostname: 'example.com', pathname: '/app/x' },
  { port: '', protocol: 'http:', hostname: 'example.com', pathname: '' },
  { port: '8080', protocol: 'http:', hostname: 'localhost', pathname: '/' },
];

const bases = [
  '',
  '<base href="/base/">',
  '<base href="http://localhost:8080/base/index.html">',
];

const cases = locations.flatMap((location) =>
  bases.flatMap((base) =>
    [false, true].map((html5) => ({ location, base, html5 })),
  ),
);

describe('BrowserLocationConfig', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    document.head.innerHTML = '';
  });

  it.each(cases)('answers as core does: %j', ({ location, base, html5 }) => {
    vi.stubGlobal('location', location);
    document.head.innerHTML = base;

    const configs = [
      new BrowserLocationConfig(undefined, html5),
      new CoreConfig(undefined, html5),
    ];

    const answers = configs.map((config) => [
      config.port(),
      config.protocol(),
      config.host(),
      config.html5Mode(),
      config.baseHref(),
      config.hashPrefix(),
      config.hashPrefix('!'),
      config.hashPrefix(),
      config.baseHref('/set/'),
      config.baseHref(),
      config.dispose(),
    ]);

    expect(answers[0]).toEqual(answers[1]);
  });

  it('defaults to hash mode, as core does', () => {
    vi.stubGlobal('location', locations[0]);

    expect(new BrowserLocationConfig().html5Mode()).toBe(
      new CoreConfig().html5Mode(),
    );
  });
});
