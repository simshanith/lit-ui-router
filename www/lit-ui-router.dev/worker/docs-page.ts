// A docs page's two representations: the built HTML, or the Markdown copy the build writes beside it.
import { namesType, preferredType } from './accept.ts';

const HTML = 'text/html';

const MARKDOWN = 'text/markdown';

/** The one member of the assets binding the docs pages read. */
export interface Assets {
  fetch: (request: Request) => Promise<Response>;
}

/** The built Markdown copy of a page, or undefined for a path that names a file; the home page's is the site's index for agents. */
export const markdownPath = (pathname: string): string | undefined => {
  if (pathname === '/') return '/llms.txt';

  const page = pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;

  return page.slice(page.lastIndexOf('/')).includes('.')
    ? undefined
    : `${page}.md`;
};

/** Whether a request names Markdown and prefers it to HTML; a wildcard alone never asks for it. */
export const prefersMarkdown = (accept: string | null): boolean =>
  namesType(accept, MARKDOWN) &&
  preferredType(accept, [HTML, MARKDOWN]) === MARKDOWN;

/** An answer that carries or revalidates the asset, as against a redirect or a miss. */
const isPage = ({ ok, status }: Response): boolean => ok || status === 304;

const withHeaders = (
  response: Response,
  change: (headers: Headers) => void,
): Response => {
  // A binding's response has immutable headers.
  const headers = new Headers(response.headers);
  change(headers);

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
};

/** The Markdown copy, or null when the URL isn't a page's own (a moved URL, another spelling, a miss) or the page has none. */
const markdownOf = async (
  request: Request,
  assets: Assets,
  copy: string,
): Promise<Response | null> => {
  // Without the request's headers: a precondition is the copy's to answer.
  const page = await assets.fetch(
    new Request(request.url, { method: 'HEAD', redirect: 'manual' }),
  );

  if (!page.ok) return null;

  const markdown = await assets.fetch(
    new Request(new URL(copy, request.url), request),
  );

  return isPage(markdown)
    ? withHeaders(markdown, (headers) => {
        headers.set('Content-Type', `${MARKDOWN}; charset=utf-8`);
        headers.append('Vary', 'Accept');
      })
    : null;
};

/** The Markdown copy, or null when the binding fails on it: logged, and left to the HTML answer. */
const markdownOrHtml = async (
  request: Request,
  assets: Assets,
  copy: string,
): Promise<Response | null> => {
  try {
    return await markdownOf(request, assets, copy);
  } catch (error) {
    console.error(`no Markdown from ${copy}`, error);

    return null;
  }
};

/** Serves a docs page as the `Accept` header asks; anything but a page is the assets binding's own answer. */
export const serveDocsPage = async (
  request: Request,
  assets: Assets,
): Promise<Response> => {
  const copy = markdownPath(new URL(request.url).pathname);

  if (
    copy === undefined ||
    (request.method !== 'GET' && request.method !== 'HEAD')
  )
    return assets.fetch(request);

  const asked = prefersMarkdown(request.headers.get('Accept'));
  const markdown = asked ? await markdownOrHtml(request, assets, copy) : null;

  if (markdown) return markdown;

  const response = await assets.fetch(request);

  return isPage(response)
    ? withHeaders(response, (headers) => {
        headers.append('Vary', 'Accept');

        // A page that reached here with Markdown asked for has no copy it could serve.
        if (!asked)
          headers.append(
            'Link',
            `<${copy}>; rel="alternate"; type="${MARKDOWN}"`,
          );
      })
    : response;
};
