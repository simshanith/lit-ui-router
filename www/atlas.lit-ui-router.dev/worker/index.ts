interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
}

// The edge rewrites Accept-Encoding and keeps the client's own under cf.
type EdgeRequest = Request & { cf?: { clientAcceptEncoding?: string } };

// br before gzip, of the codings the header names without q=0.
function codingOf(accept: string | null): 'br' | 'gzip' | undefined {
  const named = new Set(
    (accept ?? '')
      .toLowerCase()
      .split(',')
      .filter((part) => !/;\s*q=0(\.0*)?\s*$/.test(part))
      .map((part) => part.split(';')[0]?.trim()),
  );

  return named.has('br') ? 'br' : named.has('gzip') ? 'gzip' : undefined;
}

// A whole, unencoded model: a range, a 304 and a HEAD pass as the assets answer them.
function isWholeModel(request: Request, response: Response): boolean {
  const encoded = response.headers.has('Content-Encoding');

  if (request.method !== 'GET' || request.headers.has('Range')) return false;

  if (response.status !== 200 || encoded) return false;

  return new URL(request.url).pathname.endsWith('.glb');
}

// Every page is a staged file: the Worker runs so the request has a trace.
export default {
  async fetch(request: EdgeRequest, env: Env): Promise<Response> {
    const response = await env.ASSETS.fetch(request);
    const own = request.cf?.clientAcceptEncoding;
    const coding = codingOf(own ?? request.headers.get('Accept-Encoding'));

    if (!coding || !isWholeModel(request, response)) return response;

    // model/gltf-binary is outside the edge's compressible types: a named coding has the runtime encode the body.
    const headers = new Headers(response.headers);

    headers.set('Content-Encoding', coding);
    headers.delete('Content-Length');
    headers.append('Vary', 'Accept-Encoding');

    return new Response(response.body, { status: response.status, headers });
  },
};
