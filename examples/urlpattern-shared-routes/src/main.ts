import './polyfill.ts';

import { css, html, LitElement } from 'lit';
import { customElement, state } from 'lit/decorators.js';
import { pushStateLocationPlugin, type RawParams } from '@uirouter/core';
import { UIRouterLit, type LitStateDeclaration } from 'lit-ui-router';
import { urlPatternPlugin } from 'ui-router-server/url-pattern/client';

import { otherwise, states } from './routes.ts';
import { createHandler } from './server.ts';

const PLANETS = [
  'Mercury',
  'Venus',
  'Earth',
  'Mars',
  'Jupiter',
  'Saturn',
  'Uranus',
  'Neptune',
];

/** The urls the page offers, as app paths; the form takes any other. */
const SAMPLES = [
  '/',
  '/planets/3',
  '/solar-system',
  '/planets/abc',
  '/planets/3/moons',
];

/** The path the app is served at, from the page's `<base href>`. */
const BASE = new URL(document.baseURI).pathname;

/** The app path of a url under the base, as the route table spells it. */
const appPath = (url: string | URL): string => {
  const { pathname, search } = new URL(url, document.baseURI);

  return `/${pathname.slice(BASE.length)}${search}`;
};

/** A link's href for an app path, relative to the base. */
const hrefOf = (path: string): string => path.slice(1) || './';

// The fetch handler a Worker would export, run here in the page: the browser is a URLPattern runtime too.
const handle = createHandler({
  base: BASE,
  // A host fetches its built index.html here; the page needs only the status.
  serveShell: () => new Response('<!doctype html>'),
});

/** One answer from the server's fetch handler. */
interface Answer {
  path: string;
  status: number;
  location?: string;
}

/** What the server answers for a url, followed through its redirects as a browser would. */
async function request(url: string): Promise<Answer[]> {
  const response = await handle(
    // The handler answers navigations, which ask for HTML.
    new Request(url, { headers: { accept: 'text/html' } }),
  );

  if (!response) return [];

  const to = response.headers.get('location');
  const answer = { path: appPath(url), status: response.status };

  return to
    ? [
        { ...answer, location: appPath(to) },
        ...(await request(new URL(to, url).href)),
      ]
    : [answer];
}

/** What the client router rendered for a url. */
interface Rendered {
  state: string;
  params: RawParams;
  path: string;
}

const [planets, planet, legacy, notFound] = states;

// The client states add what only the browser runs: a view for each.
const clientStates: LitStateDeclaration[] = [
  {
    ...planets,
    component: () =>
      html`<h3>Planets</h3>
        <ol class="planets">
          ${PLANETS.map(
            (name, index) =>
              html`<li>
                <a href=${hrefOf(`/planets/${index + 1}`)}>${name}</a>
              </li>`,
          )}
        </ol>`,
  },
  {
    ...planet,
    component: ({ transition }) => {
      // SAFETY: the `int` param type parses `position` before the state is entered
      const position = transition?.params().position as number;
      const name = PLANETS[position - 1];

      return html`<h3>${name ?? 'No such planet'}</h3>
        <p>
          ${
            name
              ? html`Planet ${position} from the Sun.`
              : html`The table types <code>position</code> as an
                  <code>int</code>, and ${position} is one. Which planets exist
                  is data the table doesn't hold.`
          }
        </p>
        <p><a href=${hrefOf('/')}>All planets</a></p>`;
    },
  },
  legacy,
  {
    ...notFound,
    // The unmatched url, so a second unmatched url is a new transition and not one the router ignores.
    params: { url: '' },
    component: () =>
      html`<h3>Not found</h3>
        <p>
          No state's url matches, so the client renders its
          <code>notFound</code> state at the url the server answers with a 404.
        </p>
        <p><a href=${hrefOf('/')}>All planets</a></p>`,
  },
];

@customElement('app-root')
export class AppRoot extends LitElement {
  static styles = css`
    :host {
      display: block;
    }
    h2 {
      margin: 0 0 4px;
      font-size: 1.17em;
    }
    h3 {
      margin: 0 0 4px;
      font-size: 1em;
    }
    p {
      margin: 0 0 12px;
    }
    code,
    input,
    .urls a {
      font-family: ui-monospace, monospace;
      font-size: 13px;
    }
    .urls {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-block: 16px 8px;
    }
    .urls a {
      padding: 6px 10px;
      border-radius: 4px;
      color: inherit;
      text-decoration: none;
      background: light-dark(#f0f0f0, #2c2c2c);
    }
    .urls a[aria-current='page'] {
      background: light-dark(#1f1f1f, #ededed);
      color: light-dark(#fff, #111);
    }
    form {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      margin-block-end: 16px;
    }
    input {
      flex: 1;
      min-width: 10em;
      padding: 4px 6px;
    }
    button {
      font: inherit;
    }
    dl {
      display: grid;
      grid-template-columns: max-content 1fr;
      gap: 8px 16px;
      margin: 0 0 16px;
      padding: 12px;
      border: 1px solid light-dark(#ccc, #444);
      border-radius: 4px;
    }
    dt {
      font-weight: 600;
    }
    dd {
      margin: 0;
      min-height: 3em;
    }
    dd ol {
      margin: 0;
      padding: 0;
      list-style: none;
    }
    ui-view {
      display: block;
      min-height: 15em;
    }
    .planets {
      margin: 0 0 12px;
      padding-inline-start: 2em;
      columns: 2;
    }
    ui-view a {
      display: inline-block;
      min-height: 24px;
      padding-block: 3px;
    }
  `;

  private readonly router = new UIRouterLit();

  @state() private answers: Answer[] = [];

  @state() private rendered?: Rendered;

  constructor() {
    super();

    // Before the first `urlPattern()` state registers, or core rejects its url.
    this.router.plugin(urlPatternPlugin);
    this.router.plugin(pushStateLocationPlugin);

    for (const clientState of clientStates)
      this.router.stateRegistry.register(clientState);
    this.router.urlService.rules.otherwise(() => ({
      ...otherwise,
      params: { url: this.router.urlService.url() },
    }));

    this.router.transitionService.onSuccess({}, (transition) => {
      this.rendered = {
        state: transition.to().name ?? '',
        params: Object.fromEntries(
          // `#` is the router's own hash param.
          Object.entries(transition.params()).filter(([key]) => key !== '#'),
        ),
        path: appPath(location.href),
      };
    });
  }

  connectedCallback(): void {
    super.connectedCallback();
    window.addEventListener('popstate', this.onPopState);
    void this.ask(location.href);
    this.router.start();
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    window.removeEventListener('popstate', this.onPopState);
  }

  // Back and forward: the router follows the url itself, so only the server is asked.
  private readonly onPopState = (): void => {
    void this.ask(location.href);
  };

  private async ask(url: string): Promise<void> {
    this.answers = await request(url);
  }

  /** Sends one url to both sides: the server's handler answers it and the client router matches it. */
  private visit(url: string): void {
    void this.ask(url);
    history.pushState(null, '', url);
    this.router.urlService.sync();
  }

  // Every link in the app is a plain href, so the same url reaches the server and the router.
  private readonly onClick = (event: MouseEvent): void => {
    const link = event
      .composedPath()
      .find((target) => target instanceof HTMLAnchorElement);

    if (!link || event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    this.visit(link.href);
  };

  private readonly onSubmit = (event: SubmitEvent): void => {
    event.preventDefault();

    const typed = this.renderRoot.querySelector('input')?.value ?? '';
    const path = typed.trim().replace(/^\/+/, '');

    // Joined as text, so whatever is typed stays a path under the base.
    this.visit(new URL(BASE + path, location.origin).href);
  };

  private renderAnswer({ path, status, location }: Answer) {
    return html`<li>
      <code>GET ${path}</code> → <strong>${status}</strong>
      ${location ? html`<code>Location: ${location}</code>` : ''}
    </li>`;
  }

  private renderClient({ state: name, params, path }: Rendered) {
    return html`state <strong>${name}</strong> at <code>${path}</code>, params
      <code>${JSON.stringify(params)}</code>`;
  }

  render() {
    const current = this.rendered?.path;

    return html`
      <ui-router .uiRouter=${this.router} @click=${this.onClick}>
        <h2>Route table shared across client and server</h2>
        <p>
          Each url goes to the server's fetch handler and to the client router.
          Both match it against the same <code>urlPattern()</code> states with
          the platform's <code>URLPattern</code>.
        </p>

        <nav class="urls" aria-label="Sample urls">
          ${SAMPLES.map(
            (path) =>
              html`<a
                href=${hrefOf(path)}
                aria-current=${path === current ? 'page' : 'false'}
                >${path}</a
              >`,
          )}
        </nav>

        <form @submit=${this.onSubmit}>
          <label for="path">Any other url</label>
          <input id="path" name="path" value="/planets/9" autocomplete="off" />
          <button>Request</button>
        </form>

        <dl>
          <dt>Server</dt>
          <dd>
            <ol aria-label="Server answers">
              ${this.answers.map((answer) => this.renderAnswer(answer))}
            </ol>
          </dd>
          <dt>Client</dt>
          <dd aria-live="polite">
            ${this.rendered ? this.renderClient(this.rendered) : ''}
          </dd>
        </dl>

        <ui-view></ui-view>
      </ui-router>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'app-root': AppRoot;
  }
}
