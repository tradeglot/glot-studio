// Pass-through relay for AI providers that send no CORS headers to browsers. The Studio calls a
// provider directly first and uses this only when the browser blocks it. Only fixed hosts and
// paths are forwarded, only the Authorization and Content-Type headers go on, and nothing is
// stored or logged: the user's key passes through and is gone.
export const AI_ROUTES = {
  openai: { base: "https://api.openai.com/v1", paths: ["/responses", "/models"] },
  deepseek: { base: "https://api.deepseek.com", paths: ["/chat/completions", "/models"] },
};

const MAX_BODY = 2 * 1024 * 1024;

/** The upstream URL for `/api/ai/<provider><path>`, or null when it is not an allowed route. */
export function aiTarget(pathname) {
  const m = /^\/api\/ai\/([a-z]+)(\/[a-z/_]+)$/.exec(pathname);
  const route = m && AI_ROUTES[m[1]];
  if (!route || !route.paths.includes(m[2])) return null;
  return route.base + m[2];
}

export async function relayAi(request, target) {
  if (request.method !== "GET" && request.method !== "POST") {
    return new Response("method not allowed", { status: 405 });
  }
  const headers = new Headers();
  for (const name of ["authorization", "content-type"]) {
    const v = request.headers.get(name);
    if (v) headers.set(name, v);
  }
  let body;
  if (request.method === "POST") {
    body = await request.arrayBuffer();
    if (body.byteLength > MAX_BODY) return new Response("request too large", { status: 413 });
  }
  const upstream = await fetch(target, { method: request.method, headers, body });
  return new Response(upstream.body, {
    status: upstream.status,
    headers: {
      "content-type": upstream.headers.get("content-type") ?? "application/json",
      "cache-control": "no-store",
    },
  });
}
