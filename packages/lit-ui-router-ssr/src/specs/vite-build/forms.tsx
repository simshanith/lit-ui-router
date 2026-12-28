/** @jsxImportSource hono/jsx */
// Every form a prerender hook may return its html in, each compiled as the hooks declare: a string or a promise of one.
import { css, Style } from 'hono/css';
import { html, raw } from 'hono/html';
import type { PropsWithChildren } from 'hono/jsx';
import { jsx as domJsx } from 'hono/jsx/dom/jsx-runtime';
import { renderToReadableStream, Suspense } from 'hono/jsx/streaming';
import type { HtmlEscapedString } from 'hono/utils/html';
import { html as litHtml } from 'lit';

const unsafe = 'a & <b>';

const Line = ({ children }: PropsWithChildren) => <p>{children}</p>;

const Late = async () => {
  await Promise.resolve();

  return <p>{unsafe}</p>;
};

const LateTitle = async () => {
  await Promise.resolve();

  return <title>{unsafe}</title>;
};

const Broken = async (): Promise<HtmlEscapedString> => {
  await Promise.resolve();
  throw new Error('no copy');
};

const suspense = () => (
  <Suspense fallback={<p>loading</p>}>
    <Late />
  </Suspense>
);

const red = () => css`
  color: red;
`;

/** A value the hooks' types refuse, or miss for a `hono/jsx/dom` element. */
// oxlint-disable-next-line anti-slop/no-unknown-parameters -- as an untyped script may return it
const untyped = (value: unknown): string =>
  // SAFETY: no string, which is the case the forms below test.
  value as string;

const domElement = () => untyped(domJsx('p', { children: unsafe }));

/** An object with an element's fields, whose `toString` escapes nothing. */
const lookalike = {
  tag: 'p',
  props: {},
  isEscaped: true,
  toString: () => `<p>${unsafe}</p>`,
};

export const forms = {
  'a primitive string': () => '<p>a &amp; &lt;b&gt;</p>',
  'an html result': () => html`<p>${unsafe}</p>`,
  'a promised html result': () => html`<p>${Promise.resolve(unsafe)}</p>`,
  'raw(…)': () => raw('<p>a &amp; &lt;b&gt;</p>'),
  'a JSX element': () => <p>{unsafe}</p>,
  'a promised JSX element': async () => {
    await Promise.resolve();

    return <p>{unsafe}</p>;
  },
  'a JSX fragment': () => (
    <>
      <p>{unsafe}</p>
    </>
  ),
  'a function component': () => <Line>{unsafe}</Line>,
  'an async function component': () => <Late />,
  'an element around an async component': () => (
    <div>
      <Late />
    </div>
  ),
  'an element around a promise': () => <p>{Promise.resolve(unsafe)}</p>,
  'html around an element': () => html`${<p>{unsafe}</p>}`,
  'a <title> element': () => <title>{unsafe}</title>,

  'html around a Suspense': () => html`<div>${suspense()}</div>`,
  'a Suspense': () => suspense(),
  'an element holding a Suspense': () => <div>{suspense()}</div>,
  'an element around an unresolved promise': () => (
    <div>{html`${suspense()}`}</div>
  ),
  'hono/css in html': async () => {
    const name = await red();

    return html`${<Style />}
      <p class="${name}">styled</p>`;
  },
  'hono/css in an element': () => (
    <div>
      <Style />
      <p class={red()}>styled</p>
    </div>
  ),
  'a <title> in an async component': () => <LateTitle />,

  'raw(…) around an unresolved result': async () =>
    raw(await html`${suspense()}`),
  'an element around an awaited unresolved result': async () => (
    <div>{await html`${suspense()}`}</div>
  ),

  'a hono/jsx/dom element': domElement,
  'a promised hono/jsx/dom element': async () => {
    await Promise.resolve();

    return domElement();
  },

  'a look-alike of an element': () => untyped(lookalike),
  'a spread copy of an element': () =>
    untyped(Object.assign({}, <p>{unsafe}</p>)),
  'an array of look-alikes': () => untyped([lookalike]),

  'an array of an element and a look-alike': () =>
    untyped([<p>{unsafe}</p>, [lookalike]]),
  'an array of an element and a hono/jsx/dom element': () =>
    untyped([<p>{unsafe}</p>, [domElement()]]),

  'an array of elements': () => untyped([<p>{unsafe}</p>, <i>x</i>]),
  'an array of html results': () => untyped([html`<p>${unsafe}</p>`, raw('')]),
  'an array of an element and a lit template': () =>
    untyped([<p>{unsafe}</p>, litHtml`<p>x</p>`]),
  'an array of hono/jsx/dom elements': () => untyped([domElement()]),
  'an element deep in an array': () => untyped(['x', [[<p>{unsafe}</p>]]]),
  'a promised array of elements': async () => {
    await Promise.resolve();

    return untyped([<p>{unsafe}</p>]);
  },
  'an array of promised elements': () =>
    untyped([Promise.resolve(<p>{unsafe}</p>)]),
  'an array of promised lit templates': () =>
    untyped([Promise.resolve(litHtml`<p>x</p>`)]),
  'an array of an element and a promise': () =>
    untyped([<p>{unsafe}</p>, [Promise.resolve('x')]]),
  'a stream': () => untyped(renderToReadableStream(<p>{unsafe}</p>)),

  'a component that throws': () => <Broken />,
} satisfies Record<string, () => string | Promise<string>>;
